-- 004_axiom_supabase_data_api_closure.sql
-- Ajustes posteriores a 003 detectados al verificar permisos en axiom-ai-dev.
--
-- 1. Supabase crea axiom_app con membresía hacia postgres concedida por supabase_admin,
--    que en PostgreSQL 16+ no permite a postgres hacer SET ROLE (ERROR 42501 al ejecutar
--    supabase/tests/rls_isolation.sql). Se re-concede con postgres como grantor. Esto no
--    otorga privilegios nuevos: solo permite que el harness de pruebas y el migrador
--    simulen la sesión del backend con SET LOCAL ROLE axiom_app.
--
-- 2. Se retira USAGE sobre el esquema public a los roles del Data API. Sin privilegios de
--    tabla (003) ya no pueden leer datos, pero esto elimina también la introspección
--    PostgREST de las tablas de AXIOM. Si en el futuro un módulo adopta el Data API,
--    revertir con: GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
--    y conceder privilegios explícitos tabla por tabla.

GRANT axiom_app TO postgres;
REVOKE USAGE ON SCHEMA public FROM anon, authenticated, service_role;
