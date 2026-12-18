-- Roles de PostgreSQL para AXIOM (ejecutar como superusuario UNA vez por clúster).
-- Uso:
--   psql -v ON_ERROR_STOP=1 -d "$DB" -v owner_password="$OWNER_PW" -v app_password="$APP_PW" -f db/roles.sql
-- axiom_owner: dueño del esquema y rol confiable para funciones SECURITY DEFINER de autenticación.
--              No es superusuario; BYPASSRLS se limita a este rol de migración, nunca a axiom_app.
-- axiom_app:   rol de la aplicación, solo DML. NO es dueño de tablas ni superusuario,
--              por lo que RLS se aplica realmente (lo que no ocurre con el usuario postgres).
SELECT format('CREATE ROLE axiom_owner LOGIN PASSWORD %L', :'owner_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiom_owner') \gexec
SELECT format('CREATE ROLE axiom_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiom_app') \gexec
ALTER ROLE axiom_owner NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE;
ALTER ROLE axiom_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO axiom_app;
