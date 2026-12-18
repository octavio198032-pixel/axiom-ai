-- Optimiza las políticas de identidad para evaluar el contexto una vez por consulta.

DROP POLICY IF EXISTS p_organizations_isolation ON organizations;
CREATE POLICY p_organizations_isolation ON organizations
  USING (id = (SELECT auth_current_org_id()) OR (SELECT current_setting('app.bootstrap', true)) = 'true')
  WITH CHECK (id = (SELECT auth_current_org_id()) OR (SELECT current_setting('app.bootstrap', true)) = 'true');

DROP POLICY IF EXISTS p_users_isolation ON users;
CREATE POLICY p_users_isolation ON users
  USING ((SELECT current_setting('app.bootstrap', true)) = 'true' OR EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = (SELECT auth_current_org_id()) AND m.user_id = users.id
  ))
  WITH CHECK ((SELECT current_setting('app.bootstrap', true)) = 'true' OR EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = (SELECT auth_current_org_id()) AND m.user_id = users.id
  ));
