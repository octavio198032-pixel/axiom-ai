# Auditoría técnica de AXIOM AI (rama `development`)

Fecha: 2026-12-17. Repositorio auditado: `octavio198032-pixel/axiom-ai`, rama `main` en el commit `33f9181` ("feat: add controlled validation and replay cycle"). Este documento recoge el estado **real** del sistema medido con pruebas ejecutadas, y las correcciones aplicadas en la rama `development` (sin merge a `main`, sin despliegue).

## 1. Método y evidencias

No se auditó a partir de la documentación. Todo se midió sobre el código de GitHub y ejecuciones reales:

| Entorno | Detalle |
|---|---|
| Node.js | 22.23.4 (CI declarado: 20) |
| PostgreSQL | 16 local, con tres roles distintos: `postgres` (superusuario), `axiom_owner` (dueño del esquema) y `axiom_app` (rol de aplicación, sin privilegios especiales) |
| Sin Docker | No fue posible levantar el runner de sandbox real; se probó el adaptador y su configuración cerrada por defecto |
| Sin claves LLM | Las pruebas usan `fetch` simulado; además se verificó que la suite no toca proveedores reales |

Evidencias crudas (salidas completas) en `docs/auditoria/`:

- `evidencia-main-http.txt`: 24 pruebas HTTP reales contra `main` + PostgreSQL 16.
- `evidencia-development-http.txt`: las mismas 24 pruebas contra esta rama.
- `evidencia-rls.txt`: RLS con el rol `axiom_app` (lectura/escritura cruzada, contexto de conexión, auditoría inmutable).
- `evidencia-modulos.txt`: pruebas directas de módulos (SAST, ModelRouter, LLMGateway, GenerationPipeline, PolicyEngine, SandboxAdapter, orchestrator, validator, Engine).

### 1.1 Resultados de la suite de tests

| Escenario | `main` | `development` |
|---|---|---|
| Sin base de datos | 79/79 | 94 pasan + 4 omitidos (RLS requiere DB) = 98 |
| PostgreSQL, rol superusuario (como el CI actual de `main`) | 79/79 | 98/98 |
| PostgreSQL, rol `axiom_app` no privilegiado | 78/79 (el login falla: RLS oculta `org_members`) | 98/98 |

La diferencia entre la segunda y la tercera fila es la causa raíz de un defecto grave: el CI de `main` usa el usuario `postgres`, que es superusuario y por tanto **no aplica RLS**. Con ese rol todo parece verde; con un rol de aplicación real el login falla. La rama `development` añade un job de CI que crea `axiom_owner`/`axiom_app` y ejecuta la suite con el rol no privilegiado.

### 1.2 Resultados de las 24 pruebas HTTP (PostgreSQL real, rol `axiom_app`)

| Resultado | `main` | `development` |
|---|---|---|
| OK | 9 | 19 |
| FALLA | 10 | 4 |
| PARCIAL | 1 | 0 |
| RIESGO | 3 | 0 |
| INFO | 1 | 1 |
| SIMULADO | 2 | 2 |

Las 4 fallas restantes de `development` son las brechas estructurales descritas en la sección 7 (no se corrigen sin tu revisión): persistencia de tareas del Engine, Outbox/lease/DLQ, supervivencia de propuestas/snapshots tras reinicio y ejecución simulada de agentes.

## 2. Qué funciona realmente

- **Registro, login y sesión**: hash scrypt, token HMAC firmado, expiración de 8 h. En `development` el registro crea siempre una organización nueva con rol `owner`, el login lee las membresías respetando RLS y existe `POST /api/auth/logout` con denegación por `jti` persistida (`revoked_sessions`).
- **Multi-tenant y RLS**: con el rol de aplicación, la lectura/escritura/borrado cruzados entre organizaciones se rechazan (error `42501` en INSERT, 0 filas en UPDATE/DELETE). El contexto tenant se fija con `set_config(..., true)` (local a la transacción) y no queda pegado a la conexión del pool. Las tablas críticas tienen `FORCE ROW LEVEL SECURITY`.
- **SAST**: detecta secretos, `eval`, `child_process`, `innerHTML` y SQL construido por concatenación. Se corrigió un error que hacía que **no detectara nada** (ver sección 6).
- **Compuerta de aprobación**: un `developer` no aprueba, no se permite autoaprobar una reparación propia y `overrideSecurity` ya no salta la compuerta SAST (en `main` sí lo hacía).
- **Persistencia de workflows y operaciones AI** en PostgreSQL; workflows aislados por organización y rehidratados tras reinicio.
- **Auditoría**: persistida en `immutable_audit_logs` con hash SHA-256 del evento; tabla append-only (triggers bloquean UPDATE, DELETE y TRUNCATE).
- **Presupuesto máximo por operación**: devuelve HTTP 402 cuando se supera.
- **Límites de workflow**: acotados por el servidor (en `main` el cliente podía pedir 999 agentes).
- **Model Router**: selecciona modelo por rol y riesgo/complejidad (crítico → premium); `status()` no expone secretos.
- **Policy Engine**: correcto en las pruebas.
- **Sandbox Adapter**: cerrado por defecto; sin runner configurado el sistema responde `awaiting_runner` en lugar de simular ejecución.
- **Rate limiting** (nuevo): `/api/auth/*` y, en `development`, todas las rutas autenticadas (240 req/min por usuario; 30 req/min para endpoints de IA; configurable por `AXIOM_API_RATE_LIMIT_PER_MIN`).
- **Migraciones**: `npm run db:migrate` aplica `db/schema.sql` correctamente con el rol owner.
- `npm audit`: 0 vulnerabilidades. Historial git: sin secretos reales. Dockerfile: usuario `node` no root; `.dockerignore` correcto.

## 3. Qué está parcialmente implementado

- **Model Router**: la selección de modelo funciona, pero no hay fallback ni retry reales, ni límite de concurrencia.
- **LLM Gateway**: llama al proveedor, pero no reintenta, no hace fallback a otro modelo, acepta HTML como respuesta válida y tiene timeout fijo de 60 s.
- **Budget**: se valida el máximo por operación, pero **no** el gasto acumulado mensual/diario antes de llamar al LLM.
- **RLS**: aplica a las tablas de negocio; `users` y `organizations` no tienen RLS (informativo: se protegen por código).
- **Autonomous Repair Loop**: el ciclo validación → reparación → reaprobación funciona (probado con inyección), pero el validador por defecto devuelve `PASSED` con `checks: []`.
- **Generation Pipeline**: rechaza rutas fuera de `src/`, pero acepta `package.json` con scripts maliciosos (`"build": "curl ... | sh"`). En `development` se rechazan.
- **Configuración**: `SESSION_SECRET` tenía un valor por defecto. En `development` es obligatorio en producción.
- **OpenAPI** (`spec/openapi.yaml`): describe 15 rutas; el servidor expone 29 prefijos `/api/...`. Está desactualizado.

## 4. Qué está simulado

- **Ejecución de agentes sin LLM**: devuelve `"Resultado determinista de prueba para <agente>: <tarea>"` con `selectionMode: 'deterministic-test-fallback'`. En `main` no está aislado del entorno de producción: cualquier despliegue sin `AXIOM_LLM_API_KEY` genera "resultados" ficticios que un usuario puede tomar como reales.
- **Validator por defecto**: `PASSED` con `checks: []` (sin evidencia). El loop de reparación nunca se activa en la práctica.
- **Runner de sandbox**: no existe ejecutor real verificado (no hay Docker en el entorno de auditoría y el runner es inyectable).

## 5. Qué está desconectado

- **Engine (plan → generate → cycle → repair)**: las tablas `engine_tasks`, `engine_task_events` y `generated_artifacts` existen pero quedan **vacías**: el código usa `Map` en memoria. Las tareas no sobreviven un reinicio (HTTP 404 tras reinicio).
- **Propuestas, snapshots y participantes de proyecto** no persisten tras reinicio.
- **Event Engine / workers**: el backlog de Fase 8 describe Outbox, `PostgresEventStore`, `renewLease`, DLQ y `PROJECT_COMPLETED`. **No existen en ninguna rama remota** (`main`, `feat/axiom-hardening`, `feat/postgres-core-persistence`): búsqueda textual en las tres ramas = 0 resultados.
- **UI**: el frontend no consume los endpoints del Engine.
- **CD staging**: se dispara en cada push a `main`; los runs fallan por falta de secretos. Además no hay gates de aprobación.

## 6. Errores encontrados y corregidos en `development`

| # | Error | Evidencia en `main` | Corrección |
|---|---|---|---|
| E1 | SAST no detectaba nada: `\\b`/`\\s` en un literal de regex (doble escape) | `evidencia-modulos.txt`: 0/6 patrones | Regex corregido; test de regresión con 6 patrones |
| E2 | CI con superusuario oculta fallos de RLS | 79/79 con `postgres`, 78/79 con rol app | Job `postgres-rls` con `axiom_owner`/`axiom_app`, `db/roles.sql`, `db/grants.sql` |
| E3 | Registro con `body.orgId` permitía unirse a una organización existente | T1/T1b FALLA en `main` | El servidor ignora `orgId`; crea org y rol owner |
| E4 | Login falla con RLS activo | 78/79 | Política `p_org_members_self_login` (por `app.current_user_id` local a la transacción, tras verificar contraseña) |
| E5 | Agregar participante por email creaba membresía de organización para un usuario de otra org (secuestro de cuenta) | Confirmado en DB | Ahora queda `pending_invite` sin membresía cross-org |
| E6 | Auditoría editable | UPDATE/DELETE en `immutable_audit_logs` = 1/1 | Triggers append-only |
| E7 | Sin logout / revocación | T3 FALLA | `POST /api/auth/logout` + tabla `revoked_sessions` |
| E8 | Snapshots globales por `projectId` (org B operaba snapshots de A) | T6 FALLA | Servicio reescrito con `orgId`; 404 si no existe |
| E9 | Listar miembros de proyecto ajeno devolvía 200 | T7 RIESGO | 404 si el proyecto no pertenece a la org |
| E10 | `overrideSecurity` saltaba la compuerta SAST | T5 FALLA | Eliminado |
| E11 | Generar en tarea Engine ajena | T12 RIESGO | 404 si el actor no es el dueño |
| E12 | Límites de workflow sin validar | T18 RIESGO | `sanitizeWorkflowLimits` |
| E13 | Auditoría solo en memoria | T19 FALLA | Persistida en PostgreSQL |
| E14 | Sin rate limit fuera de `/api/auth` | T20 FALLA | Limitadores general y de IA |
| E15 | `package.json` generado sin validar scripts | Módulos | `assertSafePackageJson` |
| E16 | `SESSION_SECRET` por defecto | Revisión de código | Obligatorio en producción |
| E17 | Migración sin permisos con mensaje confuso | `axiom_app` no puede `CREATE EXTENSION` | Mensaje claro + scripts de roles/grants |
| E18 | Tests no idempotentes (emails fijos) fallaban con DB persistente | Segunda ejecución con DB | Emails únicos; helper `ensureOrg`/`ensureUsers` |

### Código eliminado (código muerto)

- `routes/auth-team.routes.mjs` (65 líneas, nunca importado; duplicaba lógica de `server.mjs`).
- `src/shared/http/json-response.mjs` (nunca importado).
- `OpenAICompatibleProvider` en `services/agents/model-router.mjs` (nunca usado; el LLM Gateway hace la llamada directamente).
- `statusFromError` en `src/shared/errors/http-error.mjs` (nunca usado).
- Entrada del README que mencionaba `routes/auth-team.routes.mjs`.

## 7. Prioridades

### P0 — Bloqueantes (requieren tu revisión antes de implementar)

1. **Outbox / lease / DLQ / Event Engine**: el backlog los da por hechos; no existen. Propuesta: tablas `event_outbox`, `event_deliveries` (con `lease_until`, `attempts`), `dead_letter_events`; worker con `SELECT ... FOR UPDATE SKIP LOCKED`, `renewLease` y reintentos exponenciales; evento `PROJECT_COMPLETED`.
2. **Persistencia del Engine**: mover `engine_tasks`, `engine_task_events`, `generated_artifacts` de `Map` a PostgreSQL (la rama `feat/postgres-core-persistence` tiene un avance pero rompe login/401 con RLS).
3. **Ejecución simulada de agentes y validator vacío**: separar el fallback determinista a `NODE_ENV=test`, exigir provider real en producción y hacer que el validator por defecto devuelva `INCONCLUSIVE` si no hay checks.
4. **Runner de sandbox real** (Docker/Firecracker): diseñar contrato, límites de CPU/RAM/red y verificar con una imagen controlada.
5. **Presupuesto acumulado mensual/diario** chequeado antes de cada llamada LLM.

### P1 — Importantes

6. **Persistencia de propuestas, snapshots y participantes** (hoy en memoria).
7. **LLM Gateway**: retry con backoff, fallback entre modelos, rechazo de HTML, timeout configurable.
8. **RLS en `users` y `organizations`**, y contexto de sesión obligatorio `is_local=true` en todos los caminos (riesgo detectado con scope de sesión).
9. **Tests Postgres/RLS en CI** (hecho en `development`); falta el runner Docker en CI.
10. **Validación UUID de `projectId`** en workflows.
11. **Lock de concurrencia**: dos `run` simultáneos del mismo workflow proceden sin bloqueo.
12. **OpenAPI sincronizado** con las rutas reales.
13. **CD staging**: quitar despliegue automático en cada push a `main`; exigir aprobación y secrets.
14. **Docs desactualizados**: `docs/INFORME_MEJORAS.md` y `IMPLEMENTATION_STATUS.md` afirman correcciones que no están en `main`; README dice "68 tests" (hoy 98).

### P2 — Mejoras

15. Costo de workflow: el límite se evalúa antes del paso, no durante.
16. Transiciones de estado del Engine: ya impiden saltos, falta máquina de estados formal documentada.
17. UI conectada al Engine.
18. Suite determinista: inyectar providers vacíos en tests (hoy dependen de variables de entorno; si existe `OPENAI_API_KEY` los tests hacen llamadas reales y tardan 58 s).
19. Revisar el PR #1 (`feat/axiom-hardening`): basado en un commit antiguo, su merge eliminaría las fases 1–6; contiene buenas correcciones ya incorporadas aquí.

## 8. Archivos y módulos a modificar

| Módulo | Archivos |
|---|---|
| PostgreSQL / RLS | `db/schema.sql`, `db/roles.sql`, `db/grants.sql`, `scripts/migrate.mjs`, `src/app/database.mjs` |
| Persistencia | `services/persistence/postgres-platform-store.mjs` (nuevo `postgres-engine-store.mjs` propuesto) |
| Auth / equipo | `services/auth/auth-team-service.mjs`, `server.mjs` |
| Sandbox / snapshots | `services/sandbox/snapshot-branch-service.mjs`, adaptador del runner |
| Seguridad | `services/security/sast-scanner.mjs`, `src/shared/security/rate-limiter.mjs`, `src/app/config.mjs` |
| Generación | `services/generation/generation-pipeline.mjs` |
| Event Engine / workers | *no existen*: crear `services/events/*` |
| Orquestador / validator | `services/agents/*`, validator por defecto en `server.mjs` |
| CI/CD | `.github/workflows/ci.yml`, `.github/workflows/cd-staging.yml` |
| Docs | `README.md`, `spec/openapi.yaml`, `docs/INFORME_MEJORAS.md`, `docs/IMPLEMENTATION_STATUS.md` |

## 9. Plan de implementación propuesto

| Fase | Alcance | Criterio de aceptación |
|---|---|---|
| F1 (P0) | Outbox + worker con lease/DLQ; evento `PROJECT_COMPLETED` | Tests de integración con PostgreSQL real: entrega al menos una vez, lease renovado, reintento y paso a DLQ; CI verde con rol `axiom_app` |
| F2 (P0) | Persistencia del Engine | Reinicio del servidor: tareas, eventos y artefactos siguen accesibles (T13/T23 pasan) |
| F3 (P0) | Quitar simulación en producción; validator real | Arranque sin provider en producción falla; validator devuelve `INCONCLUSIVE` sin checks |
| F4 (P0) | Runner real + presupuesto acumulado | Ejecución aislada verificada; llamada LLM bloqueada al superar límite mensual |
| F5 (P1) | Propuestas/snapshots/participantes persistentes; gateway con retry/fallback; RLS en users/orgs | Tests E2E pasan tras reinicio |
| F6 (P1/P2) | Lock de workflows, OpenAPI, CD manual, docs, UI Engine | OpenAPI == rutas; CD con aprobación |

## 10. Lo que NO se hizo

- No se modificó `main` ni se desplegó nada. Todos los cambios están en la rama `development` y en un Pull Request sin merge.
- No se implementaron los P0 estructurales (Outbox, runner, persistencia del Engine, simulaciones) por indicación expresa de esperar tu revisión.
