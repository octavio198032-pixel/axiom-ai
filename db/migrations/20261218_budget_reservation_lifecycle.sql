-- Ciclo de vida durable de reservas de presupuesto.
-- Esta migración es aditiva y conserva reserve_budget(...) BOOLEAN para compatibilidad.

ALTER TABLE budget_reservations
  ADD COLUMN IF NOT EXISTS actual_cost_usd NUMERIC(14,6),
  ADD COLUMN IF NOT EXISTS released_amount_usd NUMERIC(14,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reserved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS consumed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expired_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE budget_reservations
  DROP CONSTRAINT IF EXISTS budget_reservations_actual_cost_nonnegative,
  ADD CONSTRAINT budget_reservations_actual_cost_nonnegative CHECK (actual_cost_usd IS NULL OR actual_cost_usd >= 0),
  DROP CONSTRAINT IF EXISTS budget_reservations_released_amount_nonnegative,
  ADD CONSTRAINT budget_reservations_released_amount_nonnegative CHECK (released_amount_usd >= 0),
  DROP CONSTRAINT IF EXISTS budget_reservations_metadata_object,
  ADD CONSTRAINT budget_reservations_metadata_object CHECK (jsonb_typeof(metadata) = 'object');

ALTER TABLE credit_ledger
  ADD COLUMN IF NOT EXISTS reservation_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'credit_ledger_reservation_fk'
  ) THEN
    ALTER TABLE credit_ledger
      ADD CONSTRAINT credit_ledger_reservation_fk
      FOREIGN KEY (reservation_id) REFERENCES budget_reservations(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_ledger_reservation_once
  ON credit_ledger(reservation_id)
  WHERE reservation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_budget_reservations_reconciliation
  ON budget_reservations(status, expires_at, reserved_at)
  WHERE status = 'reserved';

CREATE OR REPLACE FUNCTION reserve_budget_lifecycle(
  p_org_id UUID,
  p_reservation_id UUID,
  p_operation_id UUID,
  p_amount NUMERIC,
  p_ttl_seconds INTEGER DEFAULT 900,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (reserved BOOLEAN, reservation_id UUID, operation_id UUID, amount_usd NUMERIC, expires_at TIMESTAMPTZ, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b budgets%ROWTYPE;
  daily_consumed NUMERIC := 0;
  monthly_consumed NUMERIC := 0;
  active_reserved NUMERIC := 0;
  existing budget_reservations%ROWTYPE;
  expiry TIMESTAMPTZ;
BEGIN
  IF p_org_id IS DISTINCT FROM auth_current_org_id() THEN
    RAISE EXCEPTION 'organization context mismatch' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'invalid_amount';
    RETURN;
  END IF;
  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 1 OR p_ttl_seconds > 3600 THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'invalid_ttl';
    RETURN;
  END IF;

  SELECT * INTO existing
    FROM budget_reservations r
   WHERE r.org_id = p_org_id AND r.operation_id = p_operation_id
   FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT existing.status = 'reserved', existing.id, existing.operation_id,
      existing.amount_usd, existing.expires_at, 'already_reserved';
    RETURN;
  END IF;

  SELECT * INTO b FROM budgets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'budget_not_found';
    RETURN;
  END IF;

  SELECT COALESCE(SUM(l.cost_usd), 0) INTO daily_consumed
    FROM credit_ledger l
   WHERE l.org_id = p_org_id
     AND l.created_at >= date_trunc('day', timezone('utc', now()))
     AND l.created_at < date_trunc('day', timezone('utc', now())) + interval '1 day';
  SELECT COALESCE(SUM(l.cost_usd), 0) INTO monthly_consumed
    FROM credit_ledger l
   WHERE l.org_id = p_org_id
     AND l.created_at >= date_trunc('month', timezone('utc', now()))
     AND l.created_at < date_trunc('month', timezone('utc', now())) + interval '1 month';
  SELECT COALESCE(SUM(r.amount_usd - r.released_amount_usd), 0) INTO active_reserved
    FROM budget_reservations r
   WHERE r.org_id = p_org_id AND r.status = 'reserved' AND r.expires_at > now();

  IF p_amount > b.max_operation_cost_usd THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'operation_limit';
    RETURN;
  ELSIF daily_consumed + active_reserved + p_amount > b.daily_budget_usd THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'daily_limit';
    RETURN;
  ELSIF monthly_consumed + active_reserved + p_amount > b.monthly_budget_usd THEN
    RETURN QUERY SELECT false, p_reservation_id, p_operation_id, p_amount, NULL::timestamptz, 'monthly_limit';
    RETURN;
  END IF;

  expiry := now() + make_interval(secs => p_ttl_seconds);
  INSERT INTO budget_reservations(id, org_id, operation_id, amount_usd, status, expires_at, reserved_at, metadata)
  VALUES (p_reservation_id, p_org_id, p_operation_id, p_amount, 'reserved', expiry, now(), COALESCE(p_metadata, '{}'::jsonb));
  RETURN QUERY SELECT true, p_reservation_id, p_operation_id, p_amount, expiry, 'reserved';
END;
$$;

CREATE OR REPLACE FUNCTION consume_budget_reservation(
  p_org_id UUID,
  p_reservation_id UUID,
  p_operation_id UUID,
  p_actual_cost_usd NUMERIC,
  p_tokens_used INTEGER DEFAULT 0,
  p_provider TEXT DEFAULT 'unknown',
  p_model TEXT DEFAULT 'unknown'
)
RETURNS TABLE (status TEXT, actual_cost_usd NUMERIC, released_amount_usd NUMERIC, ledger_id UUID, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r budget_reservations%ROWTYPE;
  op ai_operations%ROWTYPE;
  ledger UUID;
  released NUMERIC;
BEGIN
  IF p_org_id IS DISTINCT FROM auth_current_org_id() THEN
    RAISE EXCEPTION 'organization context mismatch' USING ERRCODE = '42501';
  END IF;
  IF p_actual_cost_usd IS NULL OR p_actual_cost_usd < 0 OR p_tokens_used < 0 THEN
    RAISE EXCEPTION 'invalid settlement values' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM budget_reservations
   WHERE id = p_reservation_id AND org_id = p_org_id AND operation_id = p_operation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'reservation not found' USING ERRCODE = 'P0002'; END IF;

  SELECT l.id INTO ledger FROM credit_ledger l WHERE l.reservation_id = r.id;
  IF FOUND THEN
    RETURN QUERY SELECT r.status, r.actual_cost_usd, r.released_amount_usd, ledger, 'already_settled';
    RETURN;
  END IF;
  IF r.status <> 'reserved' THEN
    RETURN QUERY SELECT r.status, r.actual_cost_usd, r.released_amount_usd, NULL::UUID, 'already_terminal';
    RETURN;
  END IF;
  IF r.expires_at <= now() THEN
    UPDATE budget_reservations SET status = 'expired', expired_at = COALESCE(expired_at, now()), last_error = 'expired_before_settlement' WHERE id = r.id;
    RETURN QUERY SELECT 'expired'::TEXT, NULL::NUMERIC, r.amount_usd - r.released_amount_usd, NULL::UUID, 'expired';
    RETURN;
  END IF;

  SELECT * INTO op FROM ai_operations WHERE operation_id = p_operation_id AND org_id = p_org_id;
  IF NOT FOUND OR op.project_id IS NULL THEN
    RAISE EXCEPTION 'operation project is required for ledger settlement' USING ERRCODE = '23514';
  END IF;
  released := GREATEST(r.amount_usd - p_actual_cost_usd, 0);
  INSERT INTO credit_ledger(org_id, project_id, feature_name, model_name, tokens_used, cost_usd, reservation_id)
  VALUES (p_org_id, op.project_id, COALESCE(op.action, op.task, 'ai_operation'), COALESCE(p_model, op.model, 'unknown'), p_tokens_used, p_actual_cost_usd, r.id)
  RETURNING id INTO ledger;
  UPDATE budget_reservations
     SET status = 'consumed', actual_cost_usd = p_actual_cost_usd, released_amount_usd = released,
         consumed_at = now(), last_error = CASE WHEN p_actual_cost_usd > r.amount_usd THEN 'over_reservation' ELSE NULL END
   WHERE id = r.id;
  INSERT INTO event_outbox(org_id, aggregate_type, aggregate_id, event_type, payload)
  VALUES (p_org_id, 'budget_reservation', r.id, 'budget.reservation.consumed',
          jsonb_build_object('reservationId', r.id, 'operationId', r.operation_id,
            'actualCostUsd', p_actual_cost_usd, 'releasedAmountUsd', released,
            'ledgerId', ledger, 'status', 'consumed'));
  RETURN QUERY SELECT 'consumed'::TEXT, p_actual_cost_usd, released, ledger, CASE WHEN p_actual_cost_usd > r.amount_usd THEN 'over_reservation' ELSE 'consumed' END;
END;
$$;

CREATE OR REPLACE FUNCTION release_budget_reservation(p_org_id UUID, p_reservation_id UUID, p_reason TEXT DEFAULT 'released')
RETURNS TABLE (status TEXT, released_amount_usd NUMERIC, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r budget_reservations%ROWTYPE;
BEGIN
  IF p_org_id IS DISTINCT FROM auth_current_org_id() THEN
    RAISE EXCEPTION 'organization context mismatch' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM budget_reservations WHERE id = p_reservation_id AND org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'reservation not found' USING ERRCODE = 'P0002'; END IF;
  IF r.status <> 'reserved' THEN
    RETURN QUERY SELECT r.status, r.released_amount_usd, 'already_terminal';
    RETURN;
  END IF;
  UPDATE budget_reservations SET status = 'released', released_amount_usd = amount_usd, released_at = now(), last_error = p_reason WHERE id = r.id;
  INSERT INTO event_outbox(org_id, aggregate_type, aggregate_id, event_type, payload)
  VALUES (p_org_id, 'budget_reservation', r.id, 'budget.reservation.released',
          jsonb_build_object('reservationId', r.id, 'operationId', r.operation_id,
            'releasedAmountUsd', r.amount_usd, 'reason', p_reason, 'status', 'released'));
  RETURN QUERY SELECT 'released'::TEXT, r.amount_usd, p_reason;
END;
$$;

CREATE OR REPLACE FUNCTION expire_budget_reservations(p_batch_size INTEGER DEFAULT 100)
RETURNS TABLE (expired_count INTEGER, reservation_ids UUID[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE ids UUID[];
BEGIN
  IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 1000 THEN
    RAISE EXCEPTION 'invalid batch size' USING ERRCODE = '22023';
  END IF;
  WITH candidates AS (
    SELECT id FROM budget_reservations
     WHERE status = 'reserved' AND expires_at <= now()
     ORDER BY expires_at
     LIMIT p_batch_size
     FOR UPDATE SKIP LOCKED
  ), changed AS (
    UPDATE budget_reservations r
       SET status = 'expired', expired_at = now(), released_amount_usd = amount_usd, last_error = 'ttl_expired'
      FROM candidates c WHERE r.id = c.id
    RETURNING r.id, r.org_id, r.operation_id, r.amount_usd
  ), events AS (
    INSERT INTO event_outbox(org_id, aggregate_type, aggregate_id, event_type, payload)
    SELECT org_id, 'budget_reservation', id, 'budget.reservation.expired',
      jsonb_build_object('reservationId', id, 'operationId', operation_id,
        'releasedAmountUsd', amount_usd, 'reason', 'ttl_expired', 'status', 'expired')
    FROM changed
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO ids FROM changed;
  RETURN QUERY SELECT COALESCE(cardinality(ids), 0), ids;
END;
$$;

CREATE OR REPLACE FUNCTION reconcile_orphaned_ai_operations(
  p_stale_seconds INTEGER DEFAULT 1800,
  p_batch_size INTEGER DEFAULT 100
)
RETURNS TABLE (reconciled_count INTEGER, operation_ids UUID[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE ids UUID[];
BEGIN
  IF p_stale_seconds < 1 OR p_stale_seconds > 86400 OR p_batch_size < 1 OR p_batch_size > 1000 THEN
    RAISE EXCEPTION 'invalid reconciliation parameters' USING ERRCODE = '22023';
  END IF;
  WITH candidates AS (
    SELECT o.operation_id, o.org_id
      FROM ai_operations o
     WHERE o.status = 'running'
       AND o.created_at <= now() - make_interval(secs => p_stale_seconds)
       AND NOT EXISTS (
         SELECT 1 FROM budget_reservations r
          WHERE r.org_id = o.org_id AND r.operation_id = o.operation_id
            AND r.status = 'reserved' AND r.expires_at > now()
       )
     ORDER BY o.created_at
     LIMIT p_batch_size
     FOR UPDATE SKIP LOCKED
  ), changed AS (
    UPDATE ai_operations o
       SET status = 'failed', error_code = 'BUDGET_RESERVATION_ORPHANED', completed_at = now()
      FROM candidates c
     WHERE o.operation_id = c.operation_id AND o.org_id = c.org_id
    RETURNING o.operation_id, o.org_id
  ), events AS (
    INSERT INTO event_outbox(org_id, aggregate_type, aggregate_id, event_type, payload)
    SELECT org_id, 'ai_operation', operation_id, 'ai.operation.reconciled',
      jsonb_build_object('operationId', operation_id, 'reason', 'budget_reservation_orphaned', 'status', 'failed')
    FROM changed
    RETURNING aggregate_id
  )
  SELECT COALESCE(array_agg(operation_id), ARRAY[]::UUID[]) INTO ids FROM changed;
  RETURN QUERY SELECT COALESCE(cardinality(ids), 0), ids;
END;
$$;

COMMENT ON FUNCTION reserve_budget_lifecycle(UUID, UUID, UUID, NUMERIC, INTEGER, JSONB) IS 'Reserva presupuesto con límites diario/mensual y serialización por organización.';
COMMENT ON FUNCTION consume_budget_reservation(UUID, UUID, UUID, NUMERIC, INTEGER, TEXT, TEXT) IS 'Liquida una reserva e inserta exactamente un ledger ligado a ella.';
COMMENT ON FUNCTION release_budget_reservation(UUID, UUID, TEXT) IS 'Libera una reserva de forma idempotente.';
COMMENT ON FUNCTION expire_budget_reservations(INTEGER) IS 'Expira reservas vencidas por lotes usando SKIP LOCKED.';
COMMENT ON FUNCTION reconcile_orphaned_ai_operations(INTEGER, INTEGER) IS 'Marca operaciones running sin reserva activa como fallidas y emite outbox.';
