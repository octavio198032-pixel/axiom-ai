# AXIOM AI — Plataforma de ingeniería asistida por IA

Prototipo funcional de una plataforma de ingeniería asistida por IA. Incluye API HTTP en Node.js, autenticación por tokens HMAC, análisis heurístico AST/SAST, gestión de participantes, snapshots en memoria y registro de consumo en memoria.

> **Estado:** prototipo técnico reforzado; no es todavía un SaaS listo para producción. Las pruebas AST/SAST son heurísticas, los snapshots y créditos actuales se almacenan en memoria, y no existe un despliegue real a GitHub/producción.

## Correcciones de hardening incluidas

- El login en modo memoria ignora un `orgId` enviado por el cliente y conserva la organización registrada.
- El registro público genera una organización nueva y no acepta un `orgId` arbitrario.
- El SAST detecta secretos Stripe, AWS, GitHub y genéricos, además de traversal con separadores Windows.
- La aprobación no permite overrides desde el cuerpo de la solicitud y exige rol `owner` o `admin`.
- La aprobación queda bloqueada hasta que SAST, RLS y smoke tests estén verificados.
- Un rollback con snapshot inexistente responde `404` y no registra crédito.

Las verificaciones RLS y smoke todavía no tienen implementación real en este prototipo. Por eso una propuesta nueva queda bloqueada hasta completar esas integraciones.

## Funcionalidades presentes

- Registro e inicio de sesión con hash de contraseña `scrypt`.
- Tokens de sesión HMAC-SHA256 con expiración.
- Protección de rutas privadas y controles RBAC básicos.
- Análisis de archivos y grafo de dependencias aproximado (no parser AST completo).
- Escaneo SAST heurístico de secretos, rutas inseguras y límites de entrada.
- Propuestas con aprobación explícita y creación de snapshots simulados.
- Gestión de participantes por proyecto.
- Libro de créditos en memoria.
- Esquema PostgreSQL con políticas RLS para las tablas organizacionales indicadas.
- Interfaz React en `src/components/`.

## Estructura real

- `server.mjs`: servidor HTTP y API.
- `services/auth/auth-team-service.mjs`: registro, login, hash de contraseñas, tokens y roles.
- `services/ast/ast-graph-builder.mjs`: grafo heurístico de imports y funciones.
- `services/security/sast-scanner.mjs`: escáner heurístico de seguridad.
- `services/sandbox/snapshot-branch-service.mjs`: snapshots y rollback en memoria.
- `services/governance/credit-ledger-service.mjs`: libro de créditos en memoria.
- `services/i18n/bilingual-copy.mjs`: textos ES/EN.
- `routes/auth-team.routes.mjs`: controladores auxiliares de autenticación/equipo.
- `db/schema.sql`: esquema PostgreSQL y políticas RLS.
- `src/components/`: componentes React disponibles.
- `test/platform-e2e.test.mjs`: pruebas de integración y seguridad.
- `docs/ARQUITECTURA_Y_PANTALLAS.md`: arquitectura y límites actuales.

## Requisitos

- Node.js 20 o superior.
- npm.
- PostgreSQL solo si se conecta el servicio de persistencia (la configuración actual todavía requiere completar integración y validación de RLS).

## Instalación y pruebas

```bash
npm install
npm test
npm run check
npm start
```

Las pruebas se pueden ejecutar por categoría, igual que en CI:

```bash
npm run test:unit
npm run test:integration
npm run test:contract
npm run test:e2e
```

GitHub Actions inicia PostgreSQL 16, aplica `npm run db:migrate`, ejecuta todas las categorías y finalmente construye el frontend.

En otra terminal puedes iniciar el frontend:

```bash
VITE_API_BASE_URL=http://localhost:3000 npm run dev
```

Para generar el paquete de producción:

```bash
npm run build
```

API por defecto: `http://localhost:3000`

## Variables de entorno

Copia `.env.example` a `.env` y configura los valores en tu entorno. No subas secretos al repositorio.

- `PORT`: puerto HTTP (por defecto 3000).
- `SESSION_SECRET`: secreto HMAC. En producción es obligatorio y debe tener al menos 32 caracteres aleatorios.
- `ALLOWED_ORIGINS`: lista separada por comas de orígenes web autorizados, por ejemplo `https://app.example.com`.

## Endpoints principales

- `GET /health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/workspace/analyze` (autenticado)
- `POST /api/proposals/:id/approve` (autenticado y rol permitido)
- `POST /api/projects/:id/rollback` (autenticado y rol permitido)
- `GET|POST /api/projects/:id/members`
- `GET /api/credits` (autenticado)
- `POST /api/ai/operations` (autenticado y rol permitido)
- `GET /api/ai/operations/:id` (autenticado y aislado por organización)
- `GET /api/ai/usage` (consumo agregado por organización: tokens, costo, proveedores y fallbacks)
- `GET /api/ai/admin/models` (inventario AI para owner/admin; admite `?probe=true` para health checks explícitos)
- `GET|POST /api/ai/admin/discovery` (inventario y descubrimiento controlado de modelos/skills)
- `POST /api/ai/admin/discovery/:id/approve` y `POST /api/ai/admin/discovery/:id/activate` (revisión y activación administrativa)
- `GET|PUT /api/ai/budget` (presupuesto, límites, proveedores permitidos y umbral de aprobación)
- `GET|POST /api/projects` (proyectos organizacionales con riesgo, hallazgos y pipeline)
- `GET /api/notifications` y `POST /api/notifications/read-all` (alertas operativas)
- `GET /api/audit-log` (auditoría para owner/admin)
- `GET /api/onboarding` (progreso del onboarding organizacional)

### Descubrimiento controlado de modelos y habilidades

Los endpoints de descubrimiento requieren una sesión válida mediante `Authorization: Bearer <token>` y están restringidos a usuarios con rol `owner` o `admin` dentro de su organización. Los usuarios `developer` y `viewer` reciben `403`; las solicitudes sin sesión válida reciben `401`.

El ciclo de una capacidad nueva es:

```text
discover → validate manifest → pending_review → approve → activate
```

#### Consultar el inventario descubierto

```http
GET /api/ai/admin/discovery
Authorization: Bearer <token>
```

Devuelve únicamente las capacidades asociadas al `organizationId` de la sesión. No permite consultar registros de otra organización.

#### Descubrir modelos o habilidades

```http
POST /api/ai/admin/discovery
Authorization: Bearer <token>
Content-Type: application/json
```

Ejemplo de solicitud:

```json
{
  "models": [
    {
      "provider": "openai",
      "model": "future-model",
      "capabilities": ["reasoning", "generation"],
      "quality": 90
    }
  ],
  "skills": [
    {
      "id": "observability-analysis",
      "version": "1.0.0",
      "validator": "observability-validator",
      "allowedModes": ["supervised", "manual"]
    }
  ]
}
```

Las capacidades válidas quedan en `pending_review`; los manifiestos incompletos quedan `rejected` con sus errores. Descubrir una capacidad no la activa ni le concede permisos.

#### Aprobar y activar

```http
POST /api/ai/admin/discovery/:id/approve
Authorization: Bearer <token>

POST /api/ai/admin/discovery/:id/activate
Authorization: Bearer <token>
```

La aprobación registra el usuario administrador y el motivo. La activación solo es posible después de aprobar. Para modelos, AXIOM comprueba además que exista un adaptador activo para el proveedor; por ejemplo, descubrir `perplexity` no activa llamadas si todavía no existe su conector. La activación de una skill tampoco habilita automáticamente acceso a archivos, red, terminal o producción: esos permisos siguen sujetos a Policy Engine, sandbox, RBAC y validación independiente.

Estas rutas registran auditoría, aplican aislamiento por organización y no aceptan credenciales en los manifiestos. En CI se utilizan adaptadores mockeados y nunca se ejecuta código ni se hacen llamadas reales a proveedores descubiertos.

El frontend incluye el panel **Consumo AI en tiempo real**, que consulta este agregado cada 10 segundos y muestra operaciones recientes, tokens de entrada/salida, costo estimado y distribución por proveedor. El agregado actual usa el registro de operaciones en memoria; para producción debe persistirse en PostgreSQL o en un almacén de métricas.

El dashboard también incluye vistas de proyectos, alertas, onboarding y presupuesto. Los controles de costo rechazan operaciones que superen el máximo configurado y generan eventos de auditoría/notificaciones para fallos, hallazgos de seguridad y operaciones de alto costo.

## Estructura modular

- `src/app/`: configuración y composición de la aplicación.
- `src/modules/identity/`: identidad, autenticación y roles.
- `src/modules/workspace-analysis/`: análisis del workspace y grafo de dependencias.
- `src/modules/security-gates/`: escaneo SAST y reglas de aprobación.
- `src/modules/sandbox/`: snapshots y rollback.
- `src/modules/governance/`: créditos y controles de gobernanza.
- `src/modules/ai-orchestration/`: catálogo, complejidad, routing y adaptadores Claude/GPT/Gemini.
- `src/shared/`: errores HTTP, validación y políticas de seguridad reutilizables.
- `test/unit/`, `test/integration/`, `test/contract/`: pruebas separadas por responsabilidad.
- `spec/openapi.yaml`: contrato HTTP mínimo.
- `.github/workflows/ci.yml`: instalación, pruebas y validación automática en GitHub Actions.
- `.github/workflows/cd-staging.yml`: build de imagen y despliegue continuo a staging.
- `Dockerfile`: imagen multi-stage con frontend React y backend Node.js.
- `.dockerignore`: evita enviar secretos, dependencias y builds previos al builder.
- `index.html`, `src/main.jsx` y `vite.config.js`: entrada y pipeline de build del frontend React.
- `docs/AI_MODEL_GATEWAY.md`: arquitectura para seleccionar Claude, GPT, Gemini y futuros proveedores automáticamente.
- `src/modules/ai-orchestration/domain/gateway-role-profiles.mjs`: perfil inicial por roles, fallbacks y conectores planificados del Gateway.
- `src/modules/ai-orchestration/application/ai-administrator.mjs`: administrador automático de salud, latencia, costo, métricas y selección de modelos.

## Persistencia PostgreSQL

La aplicación puede usar PostgreSQL cuando se define `DATABASE_URL`. El esquema inicial es idempotente y habilita RLS para los recursos organizacionales. Para aplicarlo:

```bash
DATABASE_URL=postgres://usuario:password@localhost:5432/axiom npm run db:migrate
```

La ausencia de `DATABASE_URL` mantiene el modo de prototipo en memoria; no se intenta abrir una conexión accidentalmente.

El despliegue continuo a staging requiere configurar el Environment `staging` y sus secretos SSH/GHCR; consulta [`docs/CD_STAGING.md`](docs/CD_STAGING.md).

El Gateway también incluye un perfil inicial por roles: cerebro principal, programador, arquitectura, segundo razonador, análisis visual, investigación web, extracción web, imágenes y enrutamiento. Solo se activan modelos presentes en el catálogo; Perplexity, Firecrawl, GPT Image y OpenRouter permanecen planificados hasta contar con adaptadores, health checks, secretos y pruebas mockeadas. Claude Opus, GPT-6 Astra y otras etiquetas futuras se representan como intención de producto con un fallback explícito, no como modelos disponibles sin verificación.

Para verificar que una instancia ya iniciada responde correctamente:

```bash
HEALTHCHECK_URL=http://127.0.0.1:3000 npm run healthcheck
```

## Límites y próximos pasos obligatorios

1. Persistir usuarios, organizaciones, proyectos, propuestas, snapshots y créditos en PostgreSQL.
2. Aplicar y probar RLS con usuarios reales de base de datos; el campo `rlsVerified` permanece `false` hasta completar esa verificación.
3. Reemplazar el análisis AST basado en expresiones regulares por un parser real por lenguaje.
4. Añadir ejecución de tests en contenedores aislados, con límites de CPU, memoria, tiempo y red.
5. Implementar almacenamiento real de snapshots y rollback verificable.
6. Integrar GitHub App/OAuth, creación real de ramas y Pull Requests.
7. Implementar rate limiting, recuperación de contraseña, MFA, revocación de sesiones y auditoría verificable.
8. Aplicar pruebas de autorización por organización y proyecto a cada endpoint.
9. Implementar un frontend compilable y servido mediante un pipeline de build (este ZIP contiene componentes React, no una aplicación frontend empaquetada).
10. Configurar CI/CD, observabilidad, backups y revisión de seguridad antes de producción.

## Seguridad

No uses credenciales reales en pruebas. No despliegues con el secreto de desarrollo. No expongas el servidor directamente a Internet hasta completar los controles pendientes.


### Asistencia AI contextual del workspace

El workspace expone `POST /api/workspace/assist` para conectar el archivo activo con el AI Model Gateway. Las acciones disponibles son `explain_code`, `review_security`, `suggest_fix`, `summarize_risk` y `ask_file`. La solicitud puede incluir `projectId`, `ast`, `sast`, `proposal` y `question`; el backend agrega ese contexto al prompt, aplica RBAC y presupuesto, y registra auditoría, costo, tokens, proveedor, modelo y fallback. El frontend muestra el resultado junto con el routing elegido sin exponer claves de proveedores.


### Motor multiagente inicial

AXIOM incluye una primera capa de `AgentOrchestrator` con registro de habilidades, registro de agentes especializados, grafo de tareas con dependencias, estados de workflow y ciclo de validación/reparación. El backend expone `POST /api/agent-workflows`, `GET /api/agent-workflows/:id` y `POST /api/agent-workflows/:id/run`. Los workflows se ejecutan con los modos `automatic`, `supervised` y `manual`; la ejecución usa adaptadores inyectables para mantener las pruebas sin llamadas reales a proveedores.

### Acciones del frontend

El panel **Workspace / Audit** incluye acciones para trabajar con el archivo activo desde la interfaz:

- **Subir código**: abre el selector de archivos y carga el contenido de un archivo de texto en el editor. Se admiten `.js`, `.jsx`, `.mjs`, `.ts`, `.tsx`, `.json`, `.css`, `.html`, `.md` y `.txt`. La carga reemplaza el contenido actual, actualiza el nombre mostrado y limpia el análisis anterior para evitar mezclar resultados de versiones distintas.
- **Descargar código**: descarga el contenido actual del editor usando el nombre del archivo cargado o `service.mjs` como nombre predeterminado.
- **Descargar reporte**: exporta un archivo `axiom-workspace-report.json` con el nombre del archivo, la fecha de análisis y los resultados AST/SAST disponibles. El botón permanece deshabilitado hasta ejecutar **Analizar código**.
- **Restaurar ejemplo**: recupera el archivo de demostración inicial y elimina los resultados de análisis y asistencia anteriores.
- **Analizar código**: envía el archivo activo a `POST /api/workspace/analyze` para obtener el grafo AST aproximado, hallazgos SAST y la información de dependencias disponible.

Las descargas se generan localmente en el navegador; no suben archivos a un almacenamiento externo. El contenido se envía al backend únicamente al usar **Analizar código** o una acción del **AI Workspace Copilot**.

El panel **Agentes / Agent Control** incluye acciones operativas adicionales:

- **Iniciar ejecución**: ejecuta el workflow actual respetando el modo seleccionado y la confirmación requerida por el modo `manual`.
- **Actualizar**: solicita el estado actual mediante `GET /api/agent-workflows/:id`, útil para sincronizar manualmente el progreso.
- **Exportar**: descarga el estado visible del workflow como `axiom-workflow-<id>.json`, incluyendo tareas, estados, auditoría, validaciones, reparaciones, artefactos y costo registrado.

Estas acciones no permiten saltar las políticas del backend: autenticación, RBAC, límites de costo, validación independiente y controles de aprobación continúan aplicándose en los endpoints protegidos.

## Arquitectura híbrida (desarrollo incremental)

La interfaz conserva React y ahora usa una entrada y un cliente REST tipados en TypeScript. El control plane HTTP sigue siendo Node.js; la planificación de workflows puede delegarse al servicio Python/FastAPI y el análisis estático puede complementarse con el motor Rust. PostgreSQL continúa siendo el almacén persistente configurado por organización. El mapa de contratos, configuración y límites está en [`docs/ARQUITECTURA_HIBRIDA.md`](docs/ARQUITECTURA_HIBRIDA.md).

Para ejecutar y probar cada capa localmente:

```bash
npm ci
npm run test:all
python -m pip install -e services/python_orchestrator
uvicorn services.python_orchestrator.app:app --host 127.0.0.1 --port 8010
cargo test --manifest-path engine/axiom-engine/Cargo.toml
cargo build --release --manifest-path engine/axiom-engine/Cargo.toml
AXIOM_PYTHON_ORCHESTRATOR_URL=http://127.0.0.1:8010 \
RUST_ENGINE_BIN="$PWD/engine/axiom-engine/target/release/axiom-engine" npm start
```

Para levantar API, PostgreSQL y planificador en Docker Compose, define `POSTGRES_PASSWORD` y un secreto de sesión seguro en `.env`; después ejecuta `docker compose up --build`. La contraseña de PostgreSQL debe estar codificada para URL si contiene caracteres reservados porque se construye `DATABASE_URL` desde Compose.

La integración con Rust y Python es opcional fuera de Compose. El plan Python pasa por validación de skills y agentes en el control plane; si no está disponible, se usa el plan local y se registra el fallback. Si Rust está configurado pero falla, el análisis responde con error y no degrada silenciosamente el control. **Rust analiza texto: todavía no ejecuta código de usuarios.** No están completados el aislamiento real por contenedor/microVM, la verificación RLS con roles de producción ni la conversión completa de componentes JSX a TypeScript.
