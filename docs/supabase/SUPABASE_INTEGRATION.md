# Integración de AXIOM AI con Supabase (proyecto de desarrollo)

Este documento registra cómo se adaptó el esquema PostgreSQL de AXIOM al proyecto Supabase de desarrollo `axiom-ai-dev`, qué se verificó y qué queda pendiente antes de promover a producción.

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
| Advisors de rendimiento | Solo informativos (ver sección 7) |

## 5. Pruebas de aislamiento (`supabase/tests/rls_isolation.sql`)

El script se ejecuta como `postgres` en una única transacción que termina con `ROLLBACK`, por lo que no deja datos de prueba. Simula el backend con `SET LOCAL ROLE axiom_app` y fija `app.current_org_id` y `app.current_user_id`. Resultado en `axiom-ai-dev`: **28 de 28 aserciones PASS**.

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

## 6. Pendiente para conectar el backend (requiere credenciales)

1. **Rol con `LOGIN`.** Crear un rol de conexión que herede de `axiom_app`, nunca desde el repositorio, con una contraseña generada por el operador:
   ```sql
   CREATE ROLE axiom_backend LOGIN PASSWORD '<generado>' IN ROLE axiom_app;
   ```
2. **Cadena de conexión.** El plan gratuito expone la conexión directa (`db.<ref>.supabase.co:5432`) solo por IPv6. En entornos IPv4 hay que usar el *Session pooler* (`aws-0-sa-east-1.pooler.supabase.com:5432`) con usuario `axiom_backend.<ref>`. El *Transaction pooler* (puerto 6543) no sirve para AXIOM porque las transacciones de RLS dependen de `SET LOCAL app.current_org_id` y de `FOR UPDATE`, que exigen estado de sesión.
   ```
   DATABASE_URL=postgresql://axiom_backend.<ref>:<password>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require
   ```
3. **Ejecutar la batería de integración del repositorio** contra Supabase: `DATABASE_URL=<cadena del pooler> npm test`. Los 14 tests de integración (`test/db/rls-isolation.test.mjs`, `test/integration/budget-reservations.test.mjs`, etc.) hoy se saltan por falta de `DATABASE_URL`. Ojo: `migrateDatabase` se ejecuta con el rol de `DATABASE_URL`; para eso hace falta una URL adicional con `postgres` o la CLI de Supabase (`supabase db push`).
4. **CI.** Añadir un workflow que ejecute `supabase db push` y `supabase/tests/rls_isolation.sql` contra una rama o proyecto efímero de Supabase antes de fusionar cambios de esquema.

## 7. Hallazgos residuales (no corregidos por ser decisiones de diseño existentes)

| Hallazgo | Severidad | Notas |
|---|---|---|
| Las funciones `SECURITY DEFINER` reciben `p_org_id` como parámetro y se ejecutan como `postgres` (BYPASSRLS) sin comprobar que coincida con `app.current_org_id` | Media | Es el mismo comportamiento que en el despliegue autoalojado: el backend es el único llamador y pasa su propia organización. Si se quiere endurecer, añadir `AND p_org_id = auth_current_org_id()` dentro de las funciones. No se hizo para no cambiar funcionalidad. |
| `expire_budget_reservations` y `reconcile_orphaned_ai_operations` operan sobre todas las organizaciones | Baja | Son tareas globales de mantenimiento invocadas por el backend o un job. |
| RLS reevalúa `current_setting()` por fila en `organizations` y `users` (`auth_rls_initplan`) | Baja | Solo rendimiento a escala. Se resuelve envolviendo la llamada en `(select ...)`. |
| 32 claves foráneas sin índice y 17 índices sin uso | Informativo | La BD está vacía, por lo que los índices "sin uso" son esperables. Revisar tras carga real. |
| `postgres` y `service_role` tienen `BYPASSRLS` | Informativo | Roles administrados por Supabase; `axiom_app` no lo tiene y es el único rol que usa el backend. |

## 8. Promoción posterior

Para promover a producción se recomienda crear un proyecto Supabase separado (`axiom-ai-prod`), aplicar las cuatro migraciones en orden (`supabase db push`), ejecutar `rls_isolation.sql`, crear el rol `axiom_backend` con `LOGIN` en ese proyecto y volver a correr los tests de integración. No se debe copiar la contraseña entre entornos.
