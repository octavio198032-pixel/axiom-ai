# Arquitectura híbrida de AXIOM

## Responsabilidades

| Sector | Tecnología | Estado en esta rama |
|---|---|---|
| Interfaz, editor, vistas y experiencia de usuario | React; entrada y cliente REST tipados en TypeScript | La entrada `src/main.tsx` usa TypeScript; los componentes existentes migran gradualmente desde JSX. |
| Control plane y API HTTP | Node.js / JavaScript (ESM) | Se conserva como API actual para reducir riesgo de una reescritura. |
| Planificación de workflows multiagente | Python + FastAPI | Servicio de planificación acotada, expuesto en `services/python_orchestrator`; se puede integrar con el control plane. |
| Análisis estático de archivos | Rust | Crate `engine/axiom-engine`; valida rutas/tamaños y busca algunos indicadores de secretos. Solo inspecciona texto. |
| Persistencia, RLS y auditoría | PostgreSQL / SQL | Esquema de dominio existente y almacenamiento de workflows; acceso por organización transaccional. |
| Transporte y eventos | REST/JSON inicialmente | WebSockets aún no se activan; se añadirán cuando haya un caso de sincronización en tiempo real que lo requiera. |
| Ejecución de código generado | Contenedor o microVM aislada | No implementado. El motor Rust actual NO ejecuta código. La política de herramientas no sustituye un sandbox de procesos. |

## Contratos locales

- Frontend: `src/platform/api-client.ts`; usa `requestJson<T>` para convertir errores HTTP en errores tipados.
- Planificador: `POST /v1/workflows/plan` en Python; acepta objetivo, modo, ID de workflow y límite de tareas. Si se conecta al control plane, este debe validar de nuevo las skills, los agentes y las políticas antes de aceptar el plan.
- Motor: JSON por stdin/stdout para el binario Rust; el adaptador Node usa `spawn` sin shell, controla tiempo y tamaño y solo se habilita con `RUST_ENGINE_BIN`.
- Persistencia: `PostgresPlatformStore.save()` serializa guardados por workflow para impedir que snapshots concurrentes terminen fuera de orden. Las lecturas de workflow requieren `organizationId` para conservar el ámbito RLS.

## Ejecución de desarrollo

```bash
# API y web existentes
npm ci
npm run dev

# Planificador Python
python -m pip install -e services/python_orchestrator
uvicorn services.python_orchestrator.app:app --host 127.0.0.1 --port 8010

# Motor de análisis Rust
cargo test --manifest-path engine/axiom-engine/Cargo.toml
cargo build --release --manifest-path engine/axiom-engine/Cargo.toml
RUST_ENGINE_BIN="$PWD/engine/axiom-engine/target/release/axiom-engine" npm start

# Validaciones cruzadas
npm run typecheck
python -m unittest discover -s services/python_orchestrator/tests -v
cargo test --manifest-path engine/axiom-engine/Cargo.toml
```

Para utilizar el planificador desde Node, definir `AXIOM_PYTHON_ORCHESTRATOR_URL=http://127.0.0.1:8010`; sin esa variable se conserva el planificador local actual. El servicio Python solo planifica, no llama modelos ni ejecuta agentes. Para habilitar análisis Rust, definir `RUST_ENGINE_BIN` a un binario compilado. Si el motor se configura y falla, el análisis debe fallar cerrado; no se debe ejecutar código de usuario como fallback.

## Secuencia sugerida

1. Validar persistencia/RLS con PostgreSQL real en integración.
2. Migrar gradualmente componentes React a TypeScript; no convertir todo el UI de una vez.
3. Operar el planificador Python tras el API gateway, con autenticación de servicio si se expone fuera de localhost.
4. Expandir el analizador Rust solo con reglas probadas y reportes compatibles.
5. Diseñar y validar un runner aislado real (CPU, memoria, disco, tiempo y red) antes de ejecutar cualquier código generado.
6. Añadir WebSockets, integración Git y despliegue de proyectos solo cuando sus contratos y límites estén definidos.


## Contraste con `AXIOM_AI_engine_phase1.zip`

La entrega Phase 1 sirve como referencia para el flujo de constructor, pero no reemplaza el orquestador y el gateway AI que ya usa esta rama. El ZIP declara nueve pruebas aprobadas. Sus documentos también indican que la generación con LLM, el sandbox ejecutable y la previsualización todavía estaban pendientes.

| Área | Ya existía en AXIOM | Aporte del ZIP | Integración en esta rama |
|---|---|---|---|
| API y sesiones | API Node, autenticación multi-tenant, roles y políticas por organización | Rutas y cambios propios de un constructor separado | Se conservan las sesiones actuales. Se exige secreto de 32 caracteres y se validan los claims de identidad y rol. |
| Agentes y modelos | Orquestador de workflows, planificación Python, gateway con adaptadores multi-LLM, discovery y presupuesto | Orquestador inicial y router declarados por el ZIP | Se conserva el gateway existente. El clasificador de habilidades agregado es heurístico y solo recomienda; aún no enruta agentes ni modelos. |
| Tareas de aplicación | Persistencia de operaciones y workflows | Máquina de estados y catálogo de habilidades | Se agregaron `TaskEngine`, `SkillRegistry`, endpoints de planificación/consulta y tablas aditivas de tareas, eventos y artefactos. |
| Generación | No había endpoint de scaffold de app | Scaffold React/Vite fijo | El endpoint genera un scaffold web estático. La instrucción se guarda como dato de texto, no como código JSX ejecutable. No usa LLM para generar o modificar archivos. |
| Seguridad de archivos | Validación de archivos existentes y políticas de workflow | Implementación de sandbox sin ejecución activa | El scaffold limita cantidad, tamaño, rutas y hash de archivos. El adaptador declara `executionEnabled: false`; no ejecuta código. |
| Datos y esquema | Tablas, workflows y controles RLS ya utilizados por la rama | SQL propio para el motor | Las nuevas tablas son aditivas y conservan el esquema existente. `engine_tasks`, eventos y artefactos quedan limitados por organización con RLS. |
| Aprobaciones | Políticas de aprobación de acciones en workflows | Aprobaciones declaradas para algunas habilidades | El catálogo marca aprobaciones requeridas como recomendación. No es una compuerta de aprobación para un despliegue real. |

No se copiaron del ZIP la sustitución completa del esquema, el debilitamiento de la contraseña mínima ni la interpolación directa del prompt en JSX. Tampoco se presenta su provider LLM desconectado por defecto como una integración efectiva.

## Estado actual del constructor

`POST /api/engine/plan` crea una tarea autenticada y devuelve las capacidades disponibles. `GET /api/engine/tasks/:id` consulta la tarea solo dentro del tenant y aplica control de ownership. `POST /api/engine/tasks/:id/generate` genera únicamente el scaffold web fijo. Los targets `api`, `mobile` y `desktop` se pueden planificar, pero su generación devuelve `501`.

La persistencia del motor usa `engine_tasks`, `engine_task_events` y `generated_artifacts`, cuando el servidor está conectado a `PostgresPlatformStore`. El esquema añade una clave única compuesta en proyectos para respaldar la clave foránea de tenant y proyecto. El adaptador sandbox solo informa que la ejecución está deshabilitada y prepara metadatos de workspace; no crea contenedores ni microVM.

El cerebro multiagente y el constructor aún no están conectados para producir código autónomo. El orquestador actual puede ejecutar workflows mediante el gateway configurado, pero no recibe una tarea del constructor para generar, compilar, probar o reparar una aplicación. La siguiente fase debe conectar explícitamente esos contratos, sin permitir ejecución de código antes de disponer de un runner aislado real.

## Límites que siguen pendientes

- Generación y edición real de código mediante el gateway AI existente, con presupuestos y límites por tenant.
- Enlace entre la planificación de tareas y el grafo multiagente, con validación del plan antes de ejecutar agentes.
- Runner aislado con límites de CPU, memoria, disco, tiempo y red. El motor Rust actual analiza texto; no es un runner.
- Instalación de dependencias, compilación, pruebas, autocorrección y previsualización en vivo.
- Generadores funcionales para API, Android/iOS y Windows; despliegue web; agente local Windows.
- Validación de migraciones y RLS contra una instancia PostgreSQL real en CI o integración. La ejecución local de este trabajo no dispone de PostgreSQL ni Docker.

## Orden de la próxima fase

1. Conectar `TaskEngine` y el planificador Python con workflows multiagente y el gateway AI existente. Registrar cada operación y aplicar presupuesto, RBAC y aprobación antes de cambios sensibles.
2. Diseñar el runner aislado como componente separado y validar sus controles antes de aceptar código generado como ejecutable.
3. Añadir build/test/repair y previsualización solo dentro de ese entorno, con límites y registros verificables.
4. Extender los targets y despliegue después de que el ciclo web tenga pruebas de integración repetibles.
