# Fase 6 — Ciclo de validación y reparación controlada

## Qué incorpora

- `POST /api/engine/tasks/:id/cycle`: ejecuta el preflight estático y, únicamente si pasa y existe un runner habilitado, solicita ejecución aislada. Devuelve estados explícitos `blocked_preflight`, `awaiting_runner`, `passed` o `execution_failed`.
- `POST /api/engine/tasks/:id/repair-ai`: crea una propuesta LLM de reparación, guarda la propuesta en memoria del proceso y calcula hashes base de todos los artefactos.
- `POST /api/engine/tasks/:id/repair-approval`: aplica parches solo con `confirm: true`, `proposalId` válido, autorización del usuario y coincidencia exacta de hashes base. La aplicación queda registrada en los eventos de la tarea.
- Las reparaciones solo pueden modificar archivos existentes bajo `src/`, según el contrato del generador de Fase 5.
- Después de aplicar una reparación, la tarea vuelve a `generated` y debe pasar por `/verify` o `/cycle` nuevamente.

## Ejemplo de aprobación

```json
{
  "confirm": true,
  "proposalId": "UUID-devuelto-por-repair-ai"
}
```

## Límites y seguridad

- Las propuestas y tareas continúan almacenadas en memoria: se pierden al reiniciar el servidor. La persistencia duradera y multi-instancia queda pendiente.
- El ciclo automatizado actual tiene una iteración por llamada; no existe un bucle ilimitado ni autocorrección sin control.
- Si Docker/runner no está configurado, el ciclo se detiene en `awaiting_runner`. El preflight estático no se presenta como build ni como test real.
- El endpoint de reparación requiere proveedor LLM configurado; nunca afirma que un parche fue probado.
- No hay despliegue automático. La aprobación de parches no equivale a aprobar producción.

## Cierre de seguridad de esta iteración

`POST /api/verification/evaluate` no consume `executionEvidence` ni `runnerEvidence` del cuerpo HTTP. En ausencia de evidencia interna verificada del runner (`source: axiom-sandbox-runner`, `verified: true` y `runId`), una evaluación estáticamente correcta devuelve `passed: false` y `decision: INCONCLUSIVE`; nunca `PASSED` ni `approved`. La evidencia futura deberá ser inyectada por el adaptador del runner, no por el cliente.

El esquema PostgreSQL incorpora RLS para `users` y `organizations`, una reserva atómica de presupuesto con bloqueo de la fila `budgets`, un `event_outbox` durable y leases en `workflow_locks`. Estas primitivas quedan disponibles para el worker; la ejecución y el despliegue siguen deshabilitados hasta probar el runner aislado en un entorno real.
