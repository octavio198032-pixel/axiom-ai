# Arquitectura híbrida de AXIOM

## Responsabilidades y estado

| Sector | Tecnología | Estado actual |
|---|---|---|
| Interfaz y experiencia | React, TypeScript y Vite | La entrada usa TypeScript; parte de los componentes sigue en JSX. La preview del Engine es HTML estático, sin HMR. |
| API y control plane | Node.js, JavaScript ESM | Conserva la API, autenticación, RBAC, workflows y el ciclo de tareas Engine. |
| Planificación multiagente | Python/FastAPI y servicios Node | El planificador Python entrega planes acotados. No está conectado directamente al ciclo de generación del Engine. Los roles del plan LLM no son procesos autónomos paralelos. |
| Análisis estático | Rust | El motor Rust valida e inspecciona texto. No ejecuta código generado. |
| Persistencia | PostgreSQL | Con `DATABASE_URL`, el store guarda workflows, operaciones y tareas Engine. Las tablas Engine usan RLS; las nuevas relaciones compuestas limitan los vínculos al mismo tenant. |
| Generación de aplicaciones | Gateway LLM compatible con Chat Completions | `generate-ai` utiliza el gateway y el router cuando hay credenciales. La salida se valida como manifiesto de archivos y requiere revisión posterior. |
| Ejecución | Docker opcional | Deshabilitado por defecto. Si se configura, ejecuta en contenedor sin red, con root filesystem de solo lectura, usuario no root y límites. Docker no se probó en este entorno. |

## Flujo del constructor

1. `POST /api/engine/plan` valida sesión y rol, propone habilidades y crea una tarea.
2. `POST /api/engine/tasks/:id/generate-ai` llama al gateway LLM configurado. La ruta `generate` conserva el scaffold estático.
3. `POST /api/engine/tasks/:id/verify` ejecuta el preflight determinista. No equivale a build o pruebas reales.
4. `POST /api/engine/tasks/:id/cycle` bloquea si falla el preflight; si pasa, requiere un runner habilitado.
5. `repair-ai` devuelve una propuesta. `repair-approval` verifica hashes, permisos y confirmación antes de aplicar cambios.
6. Tareas, eventos y artefactos se escriben en PostgreSQL cuando hay store configurado. Las propuestas pendientes de reparación siguen en memoria.

La ejecución del runner está aislada por límites técnicos, pero no debe considerarse probada hasta validar Docker en un host real. No existe despliegue automático.

## Contratos locales

- El cliente React usa `src/platform/api-client.ts` y errores HTTP tipados.
- `services/python_orchestrator` expone un planificador acotado. Si se conecta tras el gateway, el control plane debe volver a validar skills, agentes y permisos.
- El adaptador Rust se habilita con `RUST_ENGINE_BIN`; utiliza `spawn` sin shell y limita tiempo y tamaño.
- `PostgresPlatformStore` aplica contexto de organización por transacción. Las consultas de Engine filtran por organización y las rutas aplican ownership/RBAC.
- El `LLMGateway` mantiene la API key solo en el backend. La generación todavía no pasa por el ledger de costos/presupuestos de operaciones AI.

## Comparación con `AXIOM_AI_engine_phase1.zip`

El ZIP aportó un primer flujo de tareas, catálogo heurístico, estados y scaffold. Sus propios documentos dejaban pendientes la generación LLM conectada, la persistencia efectiva, el runner ejecutable y la preview en vivo. `main` avanzó después con generación LLM, preflight, propuestas de reparación y runner Docker opcional. Esta rama conserva esas fases y suma endurecimiento de sesión, persistencia Engine y pruebas de ownership.

| Área | Integración actual |
|---|---|
| Autenticación | Se mantienen las sesiones y el aislamiento multi-tenant. Se exige secreto de sesión fuerte y se validan los claims requeridos. |
| Skills y modelos | El catálogo es heurístico. El router selecciona ruta/modelo si está configurado; no convierte cada rol en un agente independiente. |
| Generación | Scaffold web estático disponible sin LLM. La generación LLM es opcional y requiere credenciales del backend. |
| Artefactos | Se validan rutas, duplicados, límites y hashes. La salida del LLM no se considera segura ni aprobada por haber sido generada. |
| Persistencia | Tareas, eventos, estados, verificación, ejecución y contenido de artefactos se guardan cuando PostgreSQL está configurado. RLS y claves compuestas limitan tenant/proyecto. |
| Runner | Cerrado por defecto. La ruta Docker no recibió una prueba real de build en este entorno. |
| Aprobaciones | Los parches requieren confirmación y hashes base vigentes. Eso no autoriza despliegue ni producción. |

## Siguiente trabajo

- Ejecutar migraciones y pruebas de persistencia en PostgreSQL CI con `DATABASE_URL`.
- Probar Docker en un host aislado y reforzar su configuración antes de habilitarlo fuera de desarrollo.
- Conectar generación y reparación al ledger de costos, límites y auditoría de operaciones.
- Integrar explícitamente `TaskEngine` con el orquestador Python/Node sin fingir paralelismo autónomo.
- Añadir preview HMR y generadores nativos después de validar el ciclo web.
