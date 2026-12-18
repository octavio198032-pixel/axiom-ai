# Integración de AXIOM AI con Supabase (proyecto de desarrollo)

Este documento registra cómo se adaptó el esquema PostgreSQL de AXIOM a Supabase, qué se verificó y qué queda pendiente para completar la cadena de desarrollo y CI. No contiene contraseñas, URLs con credenciales ni claves de API.

## 0. Distribución de responsabilidades y datos

| Plataforma o ubicación | Debe contener | No debe contener | Estado |
|---|---|---|---|
| Repositorio GitHub (`feat/supabase-dev-integration`) | Código, migraciones, tests, workflow y documentación | Contraseñas, tokens, URLs con credenciales o claves privadas | Sin cambios pendientes; `main` no se modifica |
| Supabase `axiom-ai-dev` | Esquema de desarrollo, roles, permisos y datos temporales de pruebas | Credenciales copiadas a commits o datos de producción | Migrado, verificado y disponible |
| Supabase `axiom-ai-prod` | Esquema y roles de producción, sin datos de aplicación iniciales | Fixtures de pruebas o contraseña compartida con desarrollo | Migrado, verificado y limpio |
| Secretos del repositorio GitHub Actions | `SUPABASE_DEV_DATABASE_URL` y `SUPABASE_DEV_CA_CERT` | Valores visibles en variables públicas, logs o archivos versionados | Pendiente de permisos de escritura |
| Vercel | Hosting opcional del frontend o runtime, si se confirma compatibilidad | Crear proyectos o copiar secretos de producción sin una decisión de arquitectura | Equipo Hobby verificado; AXIOM aún no tiene proyecto ni despliegues vinculados |
| Entorno protegido del operador/runtime | Credenciales independientes por entorno y la CA PEM | Subir credenciales al repositorio | Protegido fuera del repositorio |

Las credenciales de desarrollo y producción se mantienen fuera del repositorio. La contraseña de producción no debe copiarse a desarrollo, GitHub Actions ni a otro entorno.

## 1. Proyecto y entorno

| Elemento | Valor |
|---|---|
| Organización Supabase | `octavio198032-pixel's Org` (`rfpxlvzfzwktiyyhuiig`) |
| Proyecto | `axiom-ai-dev` (`jfyzpikqirbkxqzevsla`) |
| Región | `sa-east-1` |
| Motor | PostgreSQL 17.12, plan gratuito |
| Extensiones preinstaladas | `plpgsql`, `pgcrypto` y `uuid-ossp` en el esquema `extensions`, `pg_stat_statements` |
| Esquema de aplicación | `public` |

El esquema de AXIOM usa `gen_random_uuid()`, que en PostgreSQL 13+ forma parte del núcleo y no depende de `pgcrypto`. Por eso no fue necesario habilitar extensiones adicionales ni modificar `search_path` para acceder al esquema `extensions`.

## 2. Inspección inicial (estado antes de migrar)

Antes de aplicar nada se comprobaron los privilegios por defecto de Supabase, que difieren del despliegue autoalojado de AXIOM:

- `postgres`, que es el rol con el que se ejecutan las migraciones, no es superusuario real. Tiene `BYPASSRLS` y `CREATEROLE`, y es miembro de `anon`, `authenticated`, `service_role`, `pg_read_all_data`, entre otros.
- Cada tabla nueva en `public` recibe automáticamente `ALL` para `anon`, `authenticated` y `service_role`. Las funciones nuevas reciben `EXECUTE` para `PUBLIC`.
- `public` concede `USAGE` a `PUBLIC` y a los roles del Data API.

AXIOM no usa el Data API de Supabase. Su backend Node.js conecta directamente con un rol de aplicación y confía en RLS forzada por `app.current_org_id`. Por eso se aplicó una migración de hardening en lugar de exponer las tablas a PostgREST.

## 3. Migraciones aplicadas

Las migraciones están en `supabase/migrations/` y se aplicaron en orden con el MCP de Supabase.

| Versión | Nombre | Origen | Contenido |
|---|---|---|---|
| 20261218144116 | `axiom_core_schema` | copia exacta de `db/schema.sql` | 21 tablas, RLS activada y forzada, políticas de aislamiento, triggers, funciones de autenticación y `reserve_budget` |
| 20261218144137 | `axiom_budget_reservation_lifecycle` | copia exacta de `db/migrations/20261218_budget_reservation_lifecycle.sql` | Columnas de ciclo de vida, constraint de ledger único por reserva y funciones `reserve_budget_lifecycle`, `consume_budget_reservation`, `release_budget_reservation`, `expire_budget_reservations` y `reconcile_orphaned_ai_operations` |
| `axiom_supabase_grants_hardening` | `003_axiom_supabase_grants_hardening.sql` | adaptación de `db/roles.sql` + `db/grants.sql` | Crea `axiom_app` (NOLOGIN, NOINHERIT, sin SUPERUSER ni BYPASSRLS), revoca todo acceso del Data API, fija grants mínimos y añade `SET search_path` a las funciones auxiliares |
| `axiom_supabase_data_api_closure` | `004_axiom_supabase_data_api_closure.sql` | nuevo | Re-concede `axiom_app` a `postgres` para que el migrador y el harness puedan hacer `SET LOCAL ROLE`, y retira `USAGE` sobre `public` a `anon`, `authenticated` y `service_role` |
| `axiom_budget_security_definer_org_context` | `005_budget_security_definer_org_context.sql` | nuevo | Rechaza discrepancias cross-tenant entre `p_org_id` y `auth_current_org_id()` en las operaciones de reservas |
| `axiom_rls_initplan_identity_policies` | `006_rls_initplan_identity_policies.sql` | nuevo | Evalúa una vez por consulta el contexto de identidad en las políticas de `organizations` y `users`; aplicada y validada en dev, pendiente de promoción a prod |

### Diferencias deliberadas respecto al despliegue autoalojado

> **Nota sobre el historial de migraciones.** Las migraciones se aplicaron con el MCP de Supabase, por lo que `supabase_migrations.schema_migrations` registra versiones con marca de tiempo (`20261218144116`, etc.) que no coinciden con los nombres de archivo del repositorio. En `axiom-ai-dev` no debe ejecutarse `supabase db push` (detectaría un historial divergente). Para nuevos entornos, aplicar las migraciones de `supabase/migrations/` en orden desde un proyecto limpio con la CLI, y entonces sí usar `supabase db push`.

1. **No existe `axiom_owner`.** En el despliegue propio es el dueño de las tablas y el rol `BYPASSRLS` que respalda las funciones `SECURITY DEFINER`. En Supabase, el migrador `postgres` ya tiene `BYPASSRLS` y es el dueño de los objetos, así que las funciones `SECURITY DEFINER` funcionan igual sin crear un rol adicional.
2. **`axiom_app` es `NOLOGIN` en desarrollo.** Las pruebas de aislamiento simulan la sesión del backend con `SET LOCAL ROLE axiom_app`. Para conectar el backend hace falta un rol con `LOGIN` (ver sección 6).
3. **`ALTER ROLE ... NOSUPERUSER NOBYPASSRLS` se omitió.** El migrador no es superusuario y PostgreSQL devuelve `42501`. Ambos atributos ya son el valor por defecto de `CREATE ROLE`, y se comprobó que `axiom_app` no los tiene.

## 4. Verificación del esquema

| Comprobación | Resultado |
|---|---|
| Tablas en `public` | 21 |
| Tablas con RLS activada y forzada | 21 de 21 |
| Políticas RLS | 22 (dos en `org_members`: aislamiento por organización y autolectura para el login) |
| Privilegios de tabla de `anon`, `authenticated`, `service_role` | 0 |
| Privilegios de tabla de `axiom_app` | 21 tablas con `SELECT`/`INSERT`, 19 con `UPDATE` y 18 con `DELETE`; `org_members` solo `SELECT`/`INSERT`; `revoked_sessions` sin `UPDATE` |
| Privilegios `EXECUTE` de funciones | Solo `axiom_app`; `PUBLIC`, `anon`, `authenticated` y `service_role` sin `EXECUTE` |
| Atributos de `axiom_app` | `rolsuper=false`, `rolbypassrls=false`, `rolcreaterole=false`, `rolcanlogin=false`, `rolinherit=false` |
| Advisors de seguridad | 0 hallazgos |
| Advisors de rendimiento | `auth_rls_initplan` corregido en dev; permanecen avisos sobre políticas múltiples y cobertura de FKs/índices (ver sección 7) |

## 5. Pruebas de aislamiento (`supabase/tests/rls_isolation.sql`)

El script se ejecuta como `postgres` en una única transacción que termina con `ROLLBACK`, por lo que no deja datos de prueba. Simula el backend con `SET LOCAL ROLE axiom_app` y fija `app.current_org_id` y `app.current_user_id`. Resultado verificado en `axiom-ai-dev` tras las migraciones 005 y 006: **31 de 31 aserciones PASS**.

| # | Prueba | Resultado |
|---|---|---|
| 1 | `organizations` solo muestra el tenant propio | PASS |
| 2 | `projects` solo muestra proyectos propios | PASS |
| 3 | No se ven proyectos del tenant B | PASS |
| 4 | `INSERT` de proyecto en otro tenant rechazado por `WITH CHECK` | PASS |
| 5 | `INSERT` en el tenant propio permitido | PASS |
| 6 | `UPDATE` sobre datos de otro tenant afecta 0 filas | PASS |
| 7 | `org_members` limitado al tenant | PASS |
| 8 | `users` limitado a miembros de la organización | PASS |
| 9 | `auth_lookup_user_by_email` disponible para el backend | PASS |
| 10 | Sin `app.current_org_id` no se ve ninguna fila (fail-closed) | PASS |
| 11-12 | `immutable_audit_logs`: `UPDATE` y `DELETE` bloqueados por trigger | PASS |
| 13 | Reserva de 0,25 USD | PASS |
| 14 | Reserva idempotente por `operation_id` (`already_reserved`) | PASS |
| 15 | Límite diario respetado (`daily_limit`) | PASS |
| 16 | Límite por operación respetado (`operation_limit`) | PASS |
| 17 | Liquidación devuelve el excedente de 0,15 USD | PASS |
| 18 | Exactamente un asiento de ledger por reserva | PASS |
| 19 | Liquidación repetida (`already_settled`) sin duplicar ledger | PASS |
| 20 | Liberación de reserva terminal (`already_terminal`) | PASS |
| 21 | Expiración de TTL vencido | PASS |
| 22 | Eventos emitidos en `event_outbox` | PASS |
| 23-28 | `anon`, `authenticated` y `service_role`: `SELECT` y `EXECUTE` denegados (códigos 42501/42P01/42883) | PASS |

Ejecución con credenciales del operador:

```bash
psql "postgresql://postgres:<password>@<host>:5432/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolation.sql
```

## 6. Conexión del backend

### 6.1 Rol de conexión `axiom_backend`

Creado en `axiom-ai-dev` y en `axiom-ai-prod` con contraseñas independientes, aleatorias y fuera del repositorio. La credencial de desarrollo fue rotada después de quedar expuesta durante la operación. La plantilla reutilizable es `supabase/scripts/create_connection_roles.sql`, que recibe la contraseña por variable de `psql`.

```sql
CREATE ROLE axiom_backend LOGIN PASSWORD :'backend_password'
  NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE INHERIT IN ROLE axiom_app;
GRANT axiom_app TO axiom_backend WITH INHERIT TRUE, SET TRUE;
```

**Error encontrado y corregido.** El rol se creó inicialmente con `NOINHERIT`. En PostgreSQL 16 la membresía hereda el `INHERIT` del rol en el momento de la concesión, así que la membresía quedó con `inherit_option = false` y `axiom_backend` no veía ninguna tabla (`relation "organizations" does not exist`). Se corrigió con `ALTER ROLE ... INHERIT` y una nueva concesión con `WITH INHERIT TRUE, SET TRUE`. Verificado: `has_table_privilege('axiom_backend','projects','SELECT') = true`, `rolbypassrls = false`.

### 6.2 Cadena de conexión

La conexión directa (`db.<ref>.supabase.co`) solo resuelve por IPv6 en el plan gratuito. En desarrollo funcionó el *Session pooler* `aws-1-sa-east-1.pooler.supabase.com:5432`; en producción el endpoint correcto es `aws-0-sa-east-1.pooler.supabase.com:5432`. El identificador del usuario siempre es `axiom_backend.<ref>`. El *Transaction pooler* (puerto 6543) no sirve porque AXIOM depende de `SET LOCAL app.current_org_id` y de `FOR UPDATE`.

```bash
DATABASE_URL="postgresql://axiom_backend.<ref>:<password>@<session-pooler-host>:5432/postgres?sslmode=verify-full"
DB_SSL=true
DB_SSL_ROOT_CERT=/ruta/a/supabase-root-2021-ca.crt
```

**Error encontrado y corregido.** Con `pg` 8, `sslmode=require` equivale a `verify-full` y el CA de Supabase no está en el almacén del sistema (`SELF_SIGNED_CERT_IN_CHAIN`). La CA se extrajo del propio pooler (`openssl s_client -starttls postgres`) y es `Supabase Root 2021 CA` (válida hasta 2031). Para el código se añadió el soporte opcional `DB_SSL_ROOT_CERT` en `databaseOptions` (carga un PEM en `ssl.ca` y falla con un mensaje claro si la ruta no existe). Es retrocompatible: sin la variable no cambia nada. Cubierto por 3 tests unitarios.

### 6.3 Resultados contra Supabase real

Ejecutados con `axiom_backend` (sin `BYPASSRLS`, por lo que RLS se aplica de verdad) sobre `axiom-ai-dev`:

| Suite | Resultado |
|---|---|
| `test:unit` | 51 / 51 (antes de los nuevos tests: 48) |
| `test:integration` | 8 / 8 (1 saltado: Docker) |
| `test:contract` | 18 / 18 |
| `test:e2e` | 8 / 8 |
| `test:db` (PostgreSQL 16 local, rol migrador) | 8 / 8 |
| `test:integration` con `axiom_app` en PostgreSQL 16 local | 8 / 8 |

Los tests dejan fixtures en el proyecto de desarrollo (en CI usan bases efímeras y no limpian). Se vació la base con `supabase/scripts/cleanup_test_data.sql`, que desactiva el trigger de auditoría solo dentro de una transacción.

`test:db` no se ejecuta contra Supabase porque necesita un rol migrador (dueño de las tablas); el rol `postgres` no tiene contraseña conocida y no se reutiliza.

### 6.4 Producción (`axiom-ai-prod`)

Se creó el proyecto Supabase de producción en la organización `rfpxlvzfzwktiyyhuiig`, región `sa-east-1`, con coste cotizado de **0 USD/mes**. Su ref es `lonkrgyhhcpbabkybpxf` y quedó `ACTIVE_HEALTHY`.

Las cuatro migraciones se aplicaron en orden y se verificó que existen 21 tablas, todas con RLS activada y forzada. Se creó un `axiom_backend` independiente, con `LOGIN`, `INHERIT`, sin superusuario y sin `BYPASSRLS`. Las 28 pruebas de aislamiento pasaron (`28/28 PASS`). Después se ejecutaron los tests de aplicación contra producción: integración `8/8` (1 saltado por Docker), contratos `18/18` y E2E `8/8`.

Los fixtures se eliminaron tras la prueba; la verificación final fue `orgs=0`, `users=0` y el trigger de auditoría activo (`O`). La producción queda con el esquema y los roles preparados, pero sin datos de aplicación ni conexión del runtime desplegado.

### 6.5 CI (`.github/workflows/supabase-rls.yml`)

Ejecuta `test:unit`, `test:integration`, `test:contract` y `test:e2e` con el rol de aplicación en PRs que tocan `db/`, `supabase/`, `services/`, `server.mjs` o `src/app/database.mjs`, y en ejecución manual. Antes verifica que el rol no es superusuario ni `BYPASSRLS`. No se ejecuta en PRs de forks (sin acceso a secretos).

**Pendiente (requiere un token de GitHub con permiso de escritura de secretos de Actions):** el token disponible permite operar con el repositorio, pero devuelve `403 Resource not accessible by integration` incluso al consultar los secretos. No se ha reintentado con el mismo token para evitar ciclos inútiles. Hay que crear dos secretos del repositorio:

| Secreto | Valor |
|---|---|
| `SUPABASE_DEV_DATABASE_URL` | `postgresql://axiom_backend.<ref>:<password>@aws-1-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full` |
| `SUPABASE_DEV_CA_CERT` | Contenido PEM de `Supabase Root 2021 CA` |

Con `gh` autenticado con un token fine-grained limitado a este repositorio y con permiso de escritura de secretos de Actions: `gh secret set SUPABASE_DEV_DATABASE_URL` y `gh secret set SUPABASE_DEV_CA_CERT < supabase-root-2021-ca.crt`. El token es temporal, no se guarda en archivos del proyecto y debe revocarse después de la operación.

## 7. Hallazgos residuales

| Hallazgo | Severidad | Notas |
|---|---|---|
| Las funciones `SECURITY DEFINER` reciben `p_org_id` como parámetro y se ejecutan con privilegios del propietario | Resuelto | La migración `005_budget_security_definer_org_context.sql` rechaza con `42501` cualquier discrepancia entre `p_org_id` y `auth_current_org_id()`. Validado en `axiom-ai-dev`: reserva válida y rechazo de `reserve`, `consume` y `release` cross-tenant. |
| `expire_budget_reservations` y `reconcile_orphaned_ai_operations` operan sobre todas las organizaciones | Baja | Son tareas globales de mantenimiento invocadas por el backend o un job. |
| RLS reevalúa `current_setting()` por fila en `organizations` y `users` (`auth_rls_initplan`) | Resuelto | La migración `006_rls_initplan_identity_policies.sql` envuelve `auth_current_org_id()` y `current_setting()` en subconsultas. El advisor desapareció en `axiom-ai-dev`; las políticas conservan aislamiento y bootstrap. |
| 32 claves foráneas sin índice | Informativo | No se añaden índices masivamente mientras la base esté vacía. Se priorizarán según consultas reales, cardinalidad y planes de ejecución. |
| 11 índices sin uso | Informativo | No se eliminan: el proyecto aún no tiene carga representativa y el contador de `idx_scan` no demuestra que sean innecesarios. |
| Políticas permisivas múltiples en `org_members` | Baja | `p_org_members_isolation` y `p_org_members_self_login` representan dos caminos deliberados de lectura. Fusionarlas requiere una prueba específica del login y del aislamiento; no se modifica en esta fase. |
| `postgres` y `service_role` tienen `BYPASSRLS` | Informativo | Roles administrados por Supabase; `axiom_app` no lo tiene y es el único rol que usa el backend. |

## 8. Revisión controlada de promoción a producción

La migración 006 se aplicó a `axiom-ai-prod` el 2026-12-18, pero la promoción queda **bloqueada y no aprobada** hasta completar la validación de seguridad de las migraciones anteriores. La revisión deja estas evidencias:

| Control | Desarrollo (`axiom-ai-dev`) | Producción (`axiom-ai-prod`) | Evaluación |
|---|---|---|---|
| Estado del proyecto | `ACTIVE_HEALTHY` | `ACTIVE_HEALTHY` | PASS |
| Motor PostgreSQL | 17.12 | 17.12 | Compatible |
| Tablas públicas | 21, todas con RLS | 21, todas con RLS | Sin cambio de esquema |
| Políticas objetivo | `organizations` y `users` usan subconsultas `SELECT` | Usan subconsultas `SELECT` | PASS |
| `auth_rls_initplan` | 0 | 0 avisos | PASS; permanecen solo avisos ya documentados |
| Historial de migraciones | Incluye 005 y 006 | Incluye 001–004 y 006; falta 005 | BLOQUEADO |
| Aislamiento RLS | 31/31 PASS, con `ROLLBACK` | La suite se detuvo en cross-tenant de `consume_budget_reservation` | No aprobado |
| Fixtures | 0 persistentes | 0 persistentes tras el fallo | PASS |

La causa del bloqueo es que `axiom-ai-prod` no contiene `005_budget_security_definer_org_context.sql`. La función `consume_budget_reservation` todavía devuelve `P0002 reservation not found` para un `p_org_id` de otro tenant, en vez de rechazar la discrepancia con `42501`. No se aplicó 005 automáticamente porque la autorización recibida cubría únicamente la migración 006.

### 8.1 Alcance y riesgo

La migración 006 solo hace `DROP POLICY`/`CREATE POLICY` sobre `p_organizations_isolation` y `p_users_isolation`, sustituyendo llamadas directas a `auth_current_org_id()` y `current_setting()` por subconsultas `SELECT`. No modifica columnas, tablas, funciones, roles, grants, triggers, `WITH CHECK` ni la lógica de aislamiento. El riesgo funcional esperado es bajo, pero se mantiene la compuerta de seguridad porque cualquier cambio de política RLS debe validarse contra producción antes de declarar la promoción exitosa.

### 8.2 Procedimiento aprobado para ejecutar posteriormente

1. Obtener autorización separada para promover `005_budget_security_definer_org_context.sql`; no modificar 005 ni aplicar otra DDL sin esa autorización.
2. Crear un backup/punto de restauración verificable de `axiom-ai-prod` y registrar el identificador antes de cualquier DDL.
3. Ejecutar 005 mediante un canal administrativo autorizado para Supabase gestionado. **No usar `scripts/migrate.mjs` con `axiom_backend`**, porque ese rol no es propietario de los objetos y el CD de producción sigue bloqueado por esa incompatibilidad.
4. Verificar la función `consume_budget_reservation` y las otras dos funciones de reservas, comprobando el rechazo cross-tenant con `42501`.
5. Repetir advisors, la suite RLS completa `31/31 PASS`, integración `8/8`, contratos `18/18` y E2E `8/8`; el único salto permitido sigue siendo el caso que depende de Docker.
6. Confirmar que no quedan fixtures (`organizations`, `users` y tablas de prueba en cero), que el trigger de auditoría sigue activo y que el rol runtime conserva `rolsuper=false` y `rolbypassrls=false`.
7. Solo después de esos controles considerar aprobada la promoción de 005+006. La aplicación/runtime y CD Production permanecen separados de esta revisión.

### 8.3 Rollback preparado

Si cualquier verificación falla, detener la promoción y no cambiar el runtime. El rollback de la migración 006 consiste en restaurar las dos políticas a las definiciones previas de producción: quitar las subconsultas `SELECT` únicamente de `p_organizations_isolation` y `p_users_isolation`, manteniendo idénticos nombres, `USING`, `WITH CHECK` y el resto del esquema. Después se repiten los controles de políticas, advisors y aislamiento. Si el fallo implica más objetos o datos, restaurar el punto de backup y abrir una incidencia; no ejecutar un rollback improvisado ni modificar `005`.

La creación y validación inicial de `axiom-ai-prod` ya está completada. Para el despliegue de la aplicación faltan únicamente los secretos del runtime y del workflow de GitHub; no se debe copiar la contraseña entre entornos.

Vercel no forma parte todavía de la cadena de despliegue de AXIOM. El equipo `octavio198032-pixel's projects` está disponible en plan Hobby, pero no existe un proyecto Vercel vinculado al repositorio. Antes de crear uno hay que decidir si Vercel alojará el frontend, el backend o ambos, y validar la compatibilidad del modelo de ejecución Node.js con las conexiones, sesiones y trabajos de AXIOM. El detalle se mantiene en `docs/platforms/PLATFORM_INTEGRATION.md`.

Antes de promover conviene revisar los avisos informativos de índices con carga representativa y completar la validación operativa del runtime; las optimizaciones de `p_org_id` y `auth_rls_initplan` ya están corregidas y probadas en desarrollo.
