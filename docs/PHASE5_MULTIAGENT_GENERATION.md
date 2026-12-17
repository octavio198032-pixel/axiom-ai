# Fase 5 — Generación multiagente conectada a LLM

## Implementado
- Gateway LLM OpenAI-compatible con timeout, manejo de errores y secreto solo en backend.
- Selección de ruta coder mediante `ModelRouter` y modelo por rol.
- Pipeline de generación que entrega archivos completos en JSON estructurado.
- Validación estricta del manifiesto: allowlist de rutas, límites por archivo/total, duplicados, `package.json` y hashes SHA-256.
- Propuestas de reparación sobre archivos existentes bajo `src/`; nunca se aplican automáticamente.
- Nuevas rutas autenticadas:
  - `POST /api/engine/tasks/:id/generate-ai`
  - `POST /api/engine/tasks/:id/repair-ai`

## Configuración
Definir en el entorno del servidor:
- `AXIOM_LLM_BASE_URL` (ej. `https://api.openai.com/v1`)
- `AXIOM_LLM_API_KEY`
- `AXIOM_MODEL_CODER` o `AXIOM_LLM_MODEL`
- Opcional: `AXIOM_MODEL_PREMIUM`, `AXIOM_MODEL_PLANNER`, `AXIOM_MODEL_REVIEWER`

La API key no debe guardarse en Git ni enviarse al navegador. Reiniciar el servidor tras configurar variables.

## Flujo
1. Crear tarea con `POST /api/engine/plan`.
2. Generar código con `POST /api/engine/tasks/:id/generate-ai`.
3. Revisar manifiesto y verificar con `POST /api/engine/tasks/:id/verify`.
4. Si hay hallazgos, solicitar `POST /api/engine/tasks/:id/repair-ai` con `findings`.
5. La respuesta es una propuesta de parches; no altera archivos hasta llamar `POST /api/engine/tasks/:id/repair-approval` con `confirm: true` y el `proposalId` recibido.
6. Ejecutar solo con runner aislado configurado y validación previa.

## Límites honestos
- El pipeline invoca un modelo real solo si se configura un endpoint compatible y credenciales válidas.
- Los agentes se representan como roles y objetivos en el work plan; no son procesos autónomos paralelos ni conversaciones independientes persistentes.
- No se ejecuta código del modelo durante generación.
- No se aplican automáticamente parches; requiere una compuerta humana posterior.
- El modelo puede producir código defectuoso. La respuesta del LLM no equivale a build, tests ni revisión de seguridad aprobados.
- No hay despliegue automático. Las tareas y artefactos se persisten cuando PostgreSQL está configurado; las propuestas pendientes de reparación permanecen en memoria.
