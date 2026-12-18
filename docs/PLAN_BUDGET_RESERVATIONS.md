# Plan de reserva y control durable de presupuesto

## Decisión de alcance

La siguiente funcionalidad convertirá el presupuesto de la organización en un control transaccional que reserve fondos antes de una operación AI y los liquide después con el costo real.

La reserva será obligatoria para toda operación que pueda consumir presupuesto. El flujo no dependerá del store en memoria cuando PostgreSQL esté configurado.

El control debe impedir sobregiros bajo concurrencia, mantener aislamiento por organización, tolerar reintentos y dejar un historial auditable.

## Estado actual del repositorio

El repositorio ya tiene varias primitivas útiles:

- `budgets` guarda límites diarios, mensuales, por operación y umbral de aprobación.
- `ai_operations` guarda el estado y el costo estimado de cada operación.
- `credit_ledger` registra consumo, tokens y costo.
- `budget_reservations` tiene estados `reserved`, `consumed`, `released` y `expired`.
- `reserve_budget(...)` bloquea la fila de `budgets` y suma reservas activas.
- `PostgresPlatformStore.reserveBudget(...)` ya invoca esa función.
- RLS está habilitado para presupuestos, ledger y reservas.
- El servidor todavía valida principalmente el máximo por operación y conserva un fallback en memoria.

La implementación actual no cubre todavía todo el ciclo. La función SQL solo compara contra el límite diario, no liquida reservas, no enlaza el ledger con una reserva y no expira reservas vencidas mediante un proceso durable.

## Resultado esperado

Una operación AI seguirá este flujo:

```text
request
  -> autenticar usuario y organización
  -> validar política de proveedor/modelo
  -> estimar costo
  -> reservar presupuesto en PostgreSQL
  -> crear ai_operation en estado running
  -> llamar al proveedor
  -> calcular costo real
  -> liquidar reserva y registrar ledger en una transacción
  -> actualizar ai_operation
  -> emitir evento/outbox y alertas
```

Si la reserva falla, el proveedor no se llama. Si la operación falla después de reservar, la reserva se libera o se liquida con costo cero según la causa. Si el proceso se reinicia, un job de reconciliación recupera reservas vencidas y operaciones huérfanas.

## Reglas de negocio

### Límites

- `max_operation_cost_usd` limita la reserva inicial y no solo el costo final.
- `daily_budget_usd` cuenta el costo liquidado del día más las reservas activas del día.
- `monthly_budget_usd` cuenta el costo liquidado del mes más las reservas activas del mes.
- La reserva debe tener un monto positivo y un TTL acotado.
- El TTL por defecto será de 15 minutos. El servidor rechazará TTLs fuera de un rango seguro.
- El costo se transportará como `NUMERIC`/string en la frontera de persistencia. No se usarán floats para decisiones SQL.
- Una operación idempotente no podrá crear dos reservas para el mismo `operation_id` dentro de una organización.

### Ciclo de vida

```text
reserved -> consumed
reserved -> released
reserved -> expired
```

- `reserved -> consumed`: la operación termina con costo real registrado.
- `reserved -> released`: no se ejecutó consumo o el fallo permite liberar el monto completo.
- `reserved -> expired`: el TTL terminó y ningún worker la liquidó.
- Un estado terminal no se puede cambiar de nuevo.
- Las transiciones serán atómicas y devolverán la fila actualizada.

### Liquidación

- El costo real nunca puede ser negativo.
- Si el costo real es menor que la reserva, la diferencia queda liberada.
- Si el costo real es igual a la reserva, se consume toda la reserva.
- Si el costo real supera la reserva, la operación se marca según la política definida. La primera versión no hará un cargo silencioso fuera del límite; registrará `over_reservation` y dejará el exceso en estado de revisión.
- La inserción del ledger y el cambio de estado de la reserva ocurrirán en la misma transacción.
- Un reintento de liquidación devolverá el resultado previo y no duplicará el ledger.

### Aprobación

El umbral `require_approval_above_usd` se evalúa antes de reservar. Una operación que requiere aprobación no llamará al proveedor hasta que exista una aprobación válida.

La reserva podrá crearse en una fase futura separada para operaciones aprobadas. En esta primera entrega, el servidor reservará únicamente cuando la operación ya esté autorizada para ejecutarse.

## Estructura propuesta

```text
db/
  migrations/
    20261218_budget_reservation_lifecycle.sql
  functions/
    budget_reservations.sql
  grants.sql
  schema.sql

services/
  budget/
    budget-errors.mjs
    budget-policy-service.mjs
    budget-reservation-service.mjs
    budget-reconciliation-service.mjs
  persistence/
    postgres-budget-repository.mjs
    postgres-platform-store.mjs
  governance/
    credit-ledger-service.mjs

src/modules/budget/
  domain/
    money.mjs
    budget-policy.mjs
    reservation-state.mjs
  application/
    reserve-operation.mjs
    settle-operation.mjs
    release-operation.mjs
  index.mjs

test/
  unit/budget-policy.test.mjs
  unit/money.test.mjs
  integration/budget-reservations.test.mjs
  integration/budget-reconciliation.test.mjs
  contract/budget-api.test.mjs
  db/budget-concurrency.test.mjs

docs/
  PLAN_BUDGET_RESERVATIONS.md
  BUDGET_RESERVATIONS_OPERATIONS.md
```

La implementación puede conservar `PostgresPlatformStore` como fachada pública, pero las consultas de ciclo de vida deben quedar en un repositorio con métodos explícitos. El servicio de aplicación no debe construir SQL ni conocer nombres de columnas.

## Modelo de datos

### Cambios en `budget_reservations`

Añadir mediante migración idempotente:

- `estimated_cost_usd NUMERIC(14,6)` o reutilizar `amount_usd` como monto reservado y documentar su semántica.
- `actual_cost_usd NUMERIC(14,6)` nullable.
- `released_amount_usd NUMERIC(14,6) NOT NULL DEFAULT 0`.
- `reserved_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- `consumed_at TIMESTAMPTZ`.
- `released_at TIMESTAMPTZ`.
- `expired_at TIMESTAMPTZ`.
- `last_error TEXT`.
- `metadata JSONB NOT NULL DEFAULT '{}'::jsonb`.

Mantener `UNIQUE (org_id, operation_id)` y añadir índices para:

- reservas activas por organización y vencimiento;
- reservas por estado y `available_at` si se usa outbox;
- operaciones con reserva pendiente de reconciliación.

### Enlace con `credit_ledger`

Añadir `reservation_id UUID REFERENCES budget_reservations(id)` y un índice único parcial para impedir más de una liquidación por reserva:

```sql
CREATE UNIQUE INDEX ...
ON credit_ledger(reservation_id)
WHERE reservation_id IS NOT NULL;
```

El ledger conservará el costo real. La reserva conservará el monto comprometido y el resultado de su liquidación.

### Integridad y RLS

- Mantener `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`.
- Mantener la política por `auth_current_org_id()`.
- Asegurar que las funciones `SECURITY DEFINER` fijen `search_path = public`.
- Las funciones de worker recibirán `org_id` y no confiarán en un valor enviado por el cliente.
- Añadir grants mínimos para `axiom_app` y para el rol worker si se introduce uno separado.
- No conceder `BYPASSRLS` a `axiom_app`.

## Contratos de persistencia

La fachada PostgreSQL expondrá métodos equivalentes a estos:

```js
reserveBudget(orgId, {
  reservationId,
  operationId,
  amountUsd,
  ttlSeconds,
  metadata,
})
// { reserved, reservationId, operationId, amountUsd, expiresAt, reason }

consumeReservation(orgId, {
  reservationId,
  operationId,
  actualCostUsd,
  tokensUsed,
  provider,
  model,
})
// { status: 'consumed', actualCostUsd, releasedAmountUsd, ledgerId }

releaseReservation(orgId, {
  reservationId,
  reason,
})
// { status: 'released', releasedAmountUsd }

expireReservations(orgId, { limit })
// { expiredCount, reservationIds }

getBudgetUsage(orgId, { from, to })
// { reservedUsd, consumedUsd, releasedUsd, remainingDailyUsd, remainingMonthlyUsd }
```

Todos los métodos deben ser idempotentes cuando reciben el mismo `operationId` o `reservationId`. Un conflicto de organización debe producir un resultado indistinguible de `not_found` para el consumidor HTTP.

## Funciones SQL y transacciones

### `reserve_budget`

Reemplazar la función booleana actual por una función que devuelva una fila estructurada o una función privada acompañada de una consulta de lectura.

La transacción debe:

1. Bloquear `budgets` con `FOR UPDATE`.
2. Validar el máximo por operación.
3. Calcular consumo liquidado diario y mensual desde `credit_ledger`.
4. Calcular reservas activas no vencidas.
5. Rechazar si cualquiera de los límites queda excedido.
6. Insertar la reserva con `ON CONFLICT` idempotente.
7. Devolver el motivo exacto: `reserved`, `already_reserved`, `daily_limit`, `monthly_limit`, `operation_limit` o `invalid_amount`.

El bloqueo de `budgets` serializa reservas de una organización. Los índices de fecha deben acompañar las consultas de acumulado.

### `consume_budget_reservation`

La función debe:

1. Bloquear la reserva con `FOR UPDATE`.
2. Comprobar organización, operación y estado.
3. Rechazar una reserva vencida salvo que exista una política explícita de reconciliación.
4. Insertar un único registro en `credit_ledger`.
5. Actualizar costo real, monto liberado y estado.
6. Actualizar `ai_operations` de forma consistente.
7. Insertar el evento de outbox en la misma transacción.

### `release_budget_reservation`

La función debe ser segura ante repetición. Si la reserva ya está liberada, devolverá el resultado terminal existente. Si está consumida, rechazará la liberación.

### `expire_budget_reservations`

Debe seleccionar reservas vencidas con bloqueo por lotes y `SKIP LOCKED`. Cada lote debe ser pequeño para evitar bloquear operaciones nuevas.

La expiración no borrará datos. Cambiará el estado y dejará timestamp, motivo y evento auditable.

## Servicios de aplicación

### `BudgetPolicyService`

Responsabilidades:

- Normalizar límites y montos.
- Validar proveedores y modelos permitidos.
- Determinar si requiere aprobación.
- Convertir errores de dominio en códigos estables.
- No realizar consultas ni llamadas al proveedor.

### `BudgetReservationService`

Responsabilidades:

- Crear la reserva antes de la ejecución.
- Asociar reserva y `operation_id`.
- Traducir resultado SQL a estados de dominio.
- Exponer consume, release y expire.
- Aplicar idempotencia.

### `AI operation orchestrator`

El flujo de cada llamada debe quedar así:

```js
const estimate = await router.estimateCost(request);
const policy = await budgetPolicy.evaluate({ orgId, estimate, provider, model });
if (!policy.allowed) throw new BudgetDeniedError(policy.reason);

const reservation = await budgetReservation.reserve({
  orgId,
  operationId,
  amountUsd: estimate.estimatedCostUsd,
});
if (!reservation.reserved) throw new BudgetDeniedError(reservation.reason);

try {
  const result = await provider.complete(request);
  await budgetReservation.consume({
    orgId,
    operationId,
    reservationId: reservation.reservationId,
    actualCostUsd: result.usage.estimatedCostUsd,
    tokensUsed: result.usage.totalTokens,
    provider: result.provider,
    model: result.model,
  });
  return result;
} catch (error) {
  await budgetReservation.release({
    orgId,
    reservationId: reservation.reservationId,
    reason: 'provider_failed',
  });
  throw error;
}
```

El `catch` debe distinguir un proveedor que no inició ejecución de uno que pudo consumir recursos. En el segundo caso, la operación debe quedar para reconciliación y no liberar automáticamente sin evidencia.

## Cambios en HTTP

### Respuestas de denegación

Los endpoints de IA conservarán sus rutas actuales. Se normalizará el error de presupuesto:

- `402 PAYMENT_REQUIRED`: límite diario, mensual o por operación excedido.
- `409 CONFLICT`: operación ya reservada o estado no liquidable.
- `422 UNPROCESSABLE_ENTITY`: monto, TTL o política inválida.
- `503 SERVICE_UNAVAILABLE`: no se puede confirmar el estado durable del presupuesto.

La respuesta incluirá un código estable y datos no sensibles:

```json
{
  "error": "budget_denied",
  "code": "daily_limit",
  "operationId": "...",
  "budget": {
    "dailyLimitUsd": 15,
    "reservedUsd": 3.2,
    "consumedUsd": 10.4,
    "remainingUsd": 1.4
  }
}
```

Nunca se aceptará desde el cliente un costo real, una reserva ya aprobada o evidencia de consumo. El backend calcula y persiste esos valores.

### Endpoint de uso

Completar o versionar el uso actual de `/api/ai/usage` para que sus acumulados provengan de PostgreSQL:

- consumo diario y mensual;
- reservas activas;
- operaciones en ejecución;
- operaciones liquidadas;
- operaciones pendientes de reconciliación;
- alertas de umbral.

El frontend mostrará el estado reservado como compromiso y el costo liquidado como consumo real. No sumará ambos como si fueran gasto final.

## Worker de reconciliación

Añadir un worker ejecutable de forma segura por cron o por el futuro Event Engine.

Funciones del worker:

1. Expirar reservas vencidas.
2. Buscar `ai_operations` en `running` sin actualización durante el timeout.
3. Liberar reservas de operaciones que nunca iniciaron.
4. Marcar para revisión las operaciones que podrían haber consumido presupuesto.
5. Publicar eventos pendientes con idempotencia.
6. Registrar métricas y errores sin incluir prompts ni secretos.

El worker debe usar `FOR UPDATE SKIP LOCKED`, lotes limitados, backoff y un identificador de ejecución. Dos workers concurrentes no deben procesar la misma reserva.

## Observabilidad

Registrar métricas agregadas:

- reservas solicitadas, aprobadas y denegadas por motivo;
- monto reservado, consumido, liberado y expirado;
- latencia de reserva y liquidación;
- operaciones con exceso sobre reserva;
- reservas vencidas;
- errores de reconciliación;
- duplicados idempotentes.

Los logs incluirán `orgId` anonimizado o interno, `operationId`, `reservationId` y código de resultado. No incluirán prompts, tokens de acceso ni respuestas completas del proveedor.

## Tareas de implementación

### Fase A — Contrato y dominio

- [ ] Definir códigos de resultado de presupuesto.
- [ ] Implementar `money.mjs` con validación decimal no negativa.
- [ ] Implementar estados y transiciones de reserva.
- [ ] Definir errores `BudgetDeniedError`, `ReservationConflictError` y `BudgetPersistenceError`.
- [ ] Añadir pruebas unitarias de límites, redondeo e idempotencia.

### Fase B — Migración PostgreSQL

- [ ] Crear migración idempotente del ciclo de vida.
- [ ] Añadir costo real, timestamps, metadata y error de reserva.
- [ ] Enlazar `credit_ledger.reservation_id`.
- [ ] Crear índice único parcial de liquidación.
- [ ] Implementar funciones SQL de reservar, consumir, liberar y expirar.
- [ ] Validar RLS, grants y `search_path`.
- [ ] Añadir consulta eficiente de uso diario y mensual.

### Fase C — Repositorio y servicio durable

- [ ] Extraer `PostgresBudgetRepository` de la fachada general.
- [ ] Implementar métodos transaccionales e idempotentes.
- [ ] Mapear `NUMERIC` sin pérdida de precisión.
- [ ] Eliminar escrituras en memoria cuando `DATABASE_URL` está configurado.
- [ ] Mantener el fallback en memoria solo para desarrollo explícito y marcarlo en logs.
- [ ] Añadir pruebas de reinicio del pool y repetición de liquidación.

### Fase D — Integración con operaciones AI

- [ ] Reservar antes de cada llamada que consuma presupuesto.
- [ ] Impedir llamadas al proveedor cuando la reserva falla.
- [ ] Crear `ai_operation` asociado a la reserva.
- [ ] Liquidar en éxito con costo real y tokens.
- [ ] Liberar o reconciliar en fallo.
- [ ] Normalizar respuestas HTTP y códigos de error.
- [ ] Actualizar `/api/ai/usage` para diferenciar reservado de consumido.

### Fase E — Reconciliación y outbox

- [ ] Implementar worker de expiración por lotes.
- [ ] Recuperar operaciones huérfanas tras reinicio.
- [ ] Publicar eventos transaccionales desde `event_outbox`.
- [ ] Añadir backoff, `SKIP LOCKED` e idempotencia.
- [ ] Añadir métricas y logs estructurados.

### Fase F — Pruebas y CI

- [ ] Añadir pruebas unitarias de dominio.
- [ ] Añadir pruebas PostgreSQL reales con dos organizaciones.
- [ ] Añadir prueba de concurrencia con reservas simultáneas.
- [ ] Añadir prueba de límites diarios y mensuales.
- [ ] Añadir prueba de liquidación repetida sin doble ledger.
- [ ] Añadir prueba de expiración y recuperación tras reinicio.
- [ ] Añadir contrato HTTP para `402`, `409`, `422` y `503`.
- [ ] Ejecutar en CI junto con `quality` y `postgres-rls`.

## Orden de commits recomendado

1. `feat: add durable budget reservation domain contracts`
2. `db: add budget reservation lifecycle migration`
3. `feat: add postgres budget reservation repository`
4. `feat: enforce budget reservation around AI operations`
5. `feat: add budget reconciliation worker`
6. `test: cover budget concurrency and settlement`
7. `docs: document durable budget operations`

Cada commit debe mantener `npm run check`, las pruebas unitarias y las migraciones reproducibles.

## Criterios de aceptación

La funcionalidad se considerará terminada cuando se cumplan todos estos puntos:

- Dos reservas concurrentes no pueden superar el límite diario o mensual.
- Una reserva rechazada no llama al proveedor.
- Una operación exitosa produce exactamente una liquidación y un registro de ledger.
- Reintentar la liquidación no duplica costo ni ledger.
- Un fallo antes del consumo libera la reserva.
- Una reserva vencida se marca `expired` y no se cuenta como activa.
- El reinicio del pool no pierde reservas ni permite doble consumo.
- Dos organizaciones nunca pueden leer ni modificar reservas ajenas.
- El uso distingue `reservedUsd`, `consumedUsd` y `releasedUsd`.
- Los límites por operación, diarios y mensuales se aplican desde PostgreSQL.
- El fallback en memoria no se utiliza cuando PostgreSQL está activo.
- CI ejecuta pruebas contra PostgreSQL 16 real y reporta la concurrencia.
- No se habilita ninguna llamada real a proveedores LLM durante CI.

## Riesgos y decisiones pendientes

- El costo final puede superar la reserva estimada. La primera versión debe marcar ese caso para reconciliación y no cobrarlo silenciosamente.
- El cálculo mensual necesita una definición única de zona horaria. Se recomienda UTC para persistencia y una zona configurable solo para presentación.
- La expiración automática necesita un scheduler. Hasta disponer de uno durable, CI y una tarea operativa podrán ejecutar el worker manualmente.
- El modelo actual permite un solo presupuesto por organización. Los presupuestos por proyecto o proveedor quedan fuera de esta entrega.
- La liquidación de operaciones cuyo proveedor no confirma consumo requiere un estado de revisión separado antes de permitir una liberación automática.

## Definición de terminado de la rama

La rama `feat/next-functionality` debe terminar con una PR hacia `main` que incluya la migración, el servicio durable, la integración HTTP, el worker, las pruebas PostgreSQL reales, documentación operativa y checks CI verdes. No se debe presentar la reserva atómica actual como funcionalidad completa hasta que exista la liquidación y se haya probado la concurrencia.