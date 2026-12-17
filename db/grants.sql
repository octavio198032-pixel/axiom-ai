-- Privilegios mínimos del rol de aplicación (ejecutar como axiom_owner tras db:migrate).
--   psql -d "$DB" -v ON_ERROR_STOP=1 -f db/grants.sql
GRANT USAGE ON SCHEMA public TO axiom_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO axiom_app;
DO $$ DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND pg_get_userbyid(p.proowner) = 'axiom_owner' LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO axiom_app', f);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO axiom_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO axiom_app;
