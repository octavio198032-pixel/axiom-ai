# Estado de arquitectura

| Área | Implementación observada | Estado |
|---|---|---|
| API y servidor | `server.mjs`, autenticación, RBAC, rutas REST, CORS, errores y contexto central de solicitud | Implementado parcial |
| Identidad y tenancy | AuthTeamService, claims de sesión, aislamiento por organización, RLS opcional | Implementado parcial |
| AI orchestration | providers OpenAI/Anthropic/Google, catálogo, políticas y administrador | Implementado parcial |
| Gateway LLM | ModelRouter, LLMGateway, generación y reparación con allowlist | Implementado parcial |
| Agentes y habilidades | Agent/Skill registries, TaskGraph, policy, orchestrator | Implementado parcial |
| Project Intelligence | AST graph, SAST, impact, memory y technical intelligence | Implementado parcial |
| Execution Engine | TaskEngine, scaffold, snapshots, sandbox adapter | Implementado parcial |
| Verification | preflight, verification engine, pruebas de evidencia y ciclo Fase 6 | Implementado parcial |
| Persistencia | PostgreSQL repositories, migrations y stores inyectables | Implementado parcial |
| Frontend | React/Vite y pantallas existentes | Implementado parcial |
| Delivery | workflows CI, Security, CD Staging y gated production | Bloqueado en Staging |
| Observabilidad | logs estructurados inyectables, auditoría, `X-Request-Id`, `X-API-Version` y healthcheck | Implementado parcial |

La arquitectura debe conservar separación entre habilidad, agente, modelo, herramienta y validador. No se debe presentar un fallback determinista como ejecución real de código.

## Incremento de Etapa 1 — contratos transversales

`src/app/core-contracts.mjs` define contratos reutilizables para `RequestContext`, `AuditEvent` y `StructuredLogger`, además de la versión API `v1`. `server.mjs` los conecta sin sustituir el enrutamiento existente: todas las respuestas JSON incluyen `X-API-Version` y un `X-Request-Id`, y los errores reutilizan el mismo identificador en el log y en la respuesta.

La prueba HTTP de `/health` y las pruebas unitarias del contrato verifican la integración. Esto no cierra la Etapa 1: los managers de proyecto, organización, workspace y estado todavía no están completamente desacoplados de la composición de `server.mjs`, y la persistencia durable continúa siendo parcial según la ruta.
