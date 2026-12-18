# Arquitectura y flujo de datos: reserva durable de presupuesto

Complementa [PLAN_BUDGET_RESERVATIONS.md](PLAN_BUDGET_RESERVATIONS.md). Los diagramas están en `docs/diagrams/` como Mermaid (`.mmd`) y PNG. La fuente `.mmd` es la versión editable; el PNG es para revisión rápida.

## 1. Arquitectura por capas

![Arquitectura del módulo](diagrams/01-arquitectura.png)

El cliente solo habla HTTP con `server.mjs`. La sesión JWT y la organización se validan en el borde y ninguna ruta acepta `orgId` desde el body. Debajo, tres servicios de aplicación (`BudgetPolicyService`, `BudgetReservationService`, `BudgetReconciliationService`) dependen solo del dominio puro (`money`, `budget-policy`, `reservation-state`) y de un repositorio.

`PostgresBudgetRepository` se extrae de `PostgresPlatformStore` y es el único lugar con SQL del módulo. Usa `withOrganization`, que abre una transacción y fija `app.current_org_id` con `set_config` local, de modo que RLS se aplica a cada consulta. Las funciones `SECURITY DEFINER` con `search_path` fijo ejecutan la lógica atómica en PostgreSQL.

El proveedor LLM solo se llama desde las rutas de operaciones AI y solo después de una reserva `reserved`. Las claves viven en el backend.

Dos procesos externes completan el sistema: el scheduler (cron o el futuro Event Engine) que dispara la reconciliación y el publicador de outbox. Ambos usan `FOR UPDATE SKIP LOCKED`, por lo que varios workers no procesan la misma fila.

## 2. Flujo de datos de una operación exitosa

![Flujo de datos de una operación AI](diagrams/02-flujo-datos.png)

El orden importa: primero se evalúa la política, luego se reserva y solo después se llama al proveedor. Si la política o la reserva fallan, el proveedor no recibe la solicitud.

La reserva corre dentro de una transacción que bloquea la fila de `budgets` (`FOR UPDATE`) de la organización. Ese bloqueo serializa reservas de la misma organización, de modo que dos solicitudes simultáneas no pueden sumar el mismo saldo. La suma de reservas activas más el consumo liquidado se compara contra los límites antes del `INSERT`.

Al terminar, `consume` bloquea la reserva, inserta una sola fila en `credit_ledger` con `reservation_id` y pasa la reserva a `consumed`, todo en una transacción. Un índice único parcial sobre `reservation_id` impide una segunda liquidación.

## 3. Decisión de reserva

![Decisión de reserva atómica](diagrams/03-decision-reserva.png)

Las comprobaciones se hacen en este orden: monto y TTL válidos, presupuesto existente, máximo por operación, límite diario, límite mensual e idempotencia por `(org_id, operation_id)`. Cada rechazo devuelve un código estable: `invalid_amount`, `invalid_ttl`, `budget_missing`, `operation_limit`, `daily_limit`, `monthly_limit` o `already_reserved`.

`ON CONFLICT (org_id, operation_id) DO NOTHING` hace que un reintento del cliente con el mismo `operation_id` no cree una segunda reserva. Si el conflicto ocurre, se devuelve `409` con la reserva existente.

## 4. Máquina de estados

![Estados de una reserva](diagrams/04-estados-reserva.png)

`reserved` cuenta como saldo comprometido en el día y en el mes. Desde ahí solo hay tres salidas terminales: `consumed` (costo real en ledger), `released` (el proveedor nunca inició) y `expired` (TTL vencido). Repetir `consume` o `release` devuelve el mismo resultado sin cambiar el estado.

Un reintento contra una reserva `expired` no la reactiva. Pasa a revisión porque no se puede demostrar que el proveedor no consumió recursos.

## 5. Reconciliación tras fallos y reinicios

![Reconciliación](diagrams/05-reconciliacion.png)

El scheduler dispara tres tareas independientes. La primera expira reservas vencidas. La segunda busca `ai_operations` en `running` sin actualización más allá del timeout. La tercera detecta costo real mayor que la reserva (`over_reservation`).

La decisión clave está en el nodo central: solo se libera la reserva si el proveedor nunca arrancó. Si hay duda, la reserva queda en revisión para que un humano decida. Toda tarea escribe un evento de outbox y termina con métricas y logs sin prompts ni secretos.

## 6. Modelo de datos

![Modelo de datos](diagrams/06-modelo-datos.png)

`budgets` tiene una fila por organización. `budget_reservations` referencia a la organización, guarda `operation_id` único por organización y añade costo real, monto liberado, timestamps y metadata. `ai_operations` y `credit_ledger` conservan su estructura actual y `credit_ledger` gana `reservation_id`.

Las cuatro tablas tienen RLS forzada por `auth_current_org_id()`. Ninguna relación permite leer filas de otra organización.

## Supuestos de diseño

- Zona horaria: los cálculos diario y mensual se hacen en UTC.
- Montos: se guardan como `NUMERIC(14,6)` y se manejan como string en la frontera de persistencia.
- Costo real mayor que la reserva: la primera versión lo marca para revisión y no cobra silenciosamente.
- Alcance: un presupuesto por organización. Presupuestos por proyecto o proveedor quedan fuera de esta entrega.
