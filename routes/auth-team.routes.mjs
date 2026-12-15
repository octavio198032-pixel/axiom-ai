// routes/auth-team.routes.mjs
import { resolveLanguage } from '../services/i18n/bilingual-copy.mjs';

export function createAuthTeamRouter({ authTeamService, defaultOrgId }) {
  return {
    async register(req, res) {
      const lang = resolveLanguage({ lang: req.body?.lang, headers: req.headers });
      try {
        const result = await authTeamService.registerUser({
          email: req.body?.email,
          password: req.body?.password,
          displayName: req.body?.displayName,
          orgId: req.body?.orgId ?? defaultOrgId,
          preferredLang: lang,
          lang,
        });
        return res.status(201).json(result);
      } catch (err) {
        return res.status(err.statusCode ?? 400).json({ error: err.message });
      }
    },

    async login(req, res) {
      const lang = resolveLanguage({ lang: req.body?.lang, headers: req.headers });
      try {
        const session = await authTeamService.login({
          email: req.body?.email,
          password: req.body?.password,
          orgId: req.body?.orgId ?? req.headers['x-org-id'] ?? null,
          lang,
        });
        return res.status(200).json(session);
      } catch (err) {
        return res.status(err.statusCode ?? 401).json({ error: err.message });
      }
    },

    async listParticipants(req, res) {
      const { orgId } = req.auth;
      const { projectId } = req.params;
      const participants = await authTeamService.listProjectParticipants({ orgId, projectId });
      return res.status(200).json({ projectId, participants });
    },

    async addParticipant(req, res) {
      const { orgId, userId, orgRole, lang } = req.auth;
      const { projectId } = req.params;
      try {
        const result = await authTeamService.addProjectParticipant({
          orgId,
          projectId,
          actorUserId: userId,
          actorRole: orgRole ?? 'developer',
          participantEmail: req.body?.email,
          participantName: req.body?.displayName,
          participantRole: req.body?.role ?? 'developer',
          lang: req.body?.lang ?? lang,
        });
        return res.status(201).json(result);
      } catch (err) {
        return res.status(err.statusCode ?? 400).json({ error: err.message });
      }
    },
  };
}
