-- supabase/scripts/create_connection_roles.sql
-- Crea el rol de conexión del backend en un proyecto Supabase ya migrado (003/004).
-- Las contraseñas se pasan como variables de psql: NUNCA se escriben en el repositorio.
--
-- Uso (ejecutar con el rol migrador postgres, p. ej. desde el SQL editor de Supabase o
-- con una URL de conexión directa que el operador guarde solo en su gestor de secretos):
--   psql "$SUPABASE_MIGRATOR_URL" -v ON_ERROR_STOP=1 \
--        -v backend_password="$(openssl rand -hex 16)" \
--        -f supabase/scripts/create_connection_roles.sql
--
-- axiom_backend: LOGIN, miembro de axiom_app con INHERIT. Hereda exactamente los privilegios
-- de axiom_app (DML limitado + EXECUTE de funciones de negocio) y sigue sujeto a RLS forzada.
-- No es superusuario, no tiene BYPASSRLS ni CREATEROLE.
--
-- Ojo: crear el rol con NOINHERIT (o con el valor por defecto heredado de una sesión
-- NOINHERIT) deja la membresía con inherit_option=false y el backend no verá ninguna tabla.

SELECT format('CREATE ROLE axiom_backend LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE INHERIT', :'backend_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiom_backend')
\gexec

ALTER ROLE axiom_backend INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT axiom_app TO axiom_backend WITH INHERIT TRUE, SET TRUE;

-- Verificación: las tres columnas deben devolver true/false/false.
SELECT has_table_privilege('axiom_backend', 'projects', 'SELECT') AS can_select_projects,
       has_table_privilege('axiom_backend', 'pg_catalog.pg_authid', 'SELECT') AS can_read_roles,
       (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'axiom_backend') AS bypassrls;
