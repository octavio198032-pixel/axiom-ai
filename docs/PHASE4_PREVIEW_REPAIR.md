# AXIOM AI — Fase 4: Preview seguro y planificación de reparación

## Implementado

- `PreviewRenderer` crea una representación HTML estática desde los artefactos del scaffold.
- Escapa título y descripción para evitar inyección de HTML.
- Añade CSP restrictiva (`script-src 'none'`, `connect-src 'none'`) y no ejecuta JavaScript del proyecto.
- Endpoint autenticado `GET /api/engine/tasks/:id/preview`; valida organización y propiedad/rol de tarea.
- `RepairAdvisor` transforma hallazgos de preflight y fallos de ejecución en acciones sugeridas, con severidad y revisión requerida.
- Endpoint autenticado `POST /api/engine/tasks/:id/repair-plan`.
- La planificación de reparación no modifica archivos ni cambia el estado de la tarea.

## Contrato de honestidad

- Preview: `static-safe-preview`, `interactive=false`, `hmr=false`.
- No es un servidor Vite ni ejecuta el proyecto original. Es una representación segura del scaffold para inspección visual inicial.
- Reparación: reglas deterministas; `codeModified=false`, `llmRepairConnected=false`.
- No hay corrección automática de código ni re-ejecución automática en esta fase.

## API

- `GET /api/engine/tasks/:id/preview`
- `POST /api/engine/tasks/:id/repair-plan`

Ambas rutas requieren Bearer token y aislamiento por organización. El HTML de preview debe mostrarse en un iframe con `sandbox` sin permisos, nunca con `allow-scripts`.

## Pendiente para preview/HMR y reparación completa

- Runner de desarrollo aislado de larga duración con proxy de preview autenticado y origen efímero.
- Vite HMR dentro del contenedor, WebSocket proxy y cierre por inactividad.
- Conector LLM real para proponer diffs estructurados (unified diff), revisión humana y aplicación en workspace temporal.
- Ejecutar preflight, build y tests después de cada diff; revertir si falla.
- Límites de iteraciones, tokens, coste, tiempo y tamaño de diff; aprobación humana para permisos o cambios sensibles.
