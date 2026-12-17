import crypto from 'node:crypto';

const ROLE_MAP = {
  'web-react': { role: 'frontend-engineer', objective: 'Implementar interfaz y componentes' },
  'api-node': { role: 'backend-engineer', objective: 'Implementar API y lógica' },
  'database-postgres': { role: 'database-engineer', objective: 'Diseñar esquema y consultas' },
  'auth-security': { role: 'security-engineer', objective: 'Revisar identidad, permisos y secretos' },
  payments: { role: 'payments-specialist', objective: 'Diseñar integración de pagos bajo aprobación' },
  'qa-playwright': { role: 'independent-tester', objective: 'Validar con pruebas independientes' },
  'devops-deploy': { role: 'release-engineer', objective: 'Preparar entrega bajo aprobación' },
};

export class DynamicAgentFactory {
  createTeam({ orgId, taskId, skills = [], approvalsRequired = [] } = {}) {
    if (!orgId || !taskId) throw new Error('Contexto de equipo incompleto');
    const agents = [];
    const seen = new Set();
    for (const skill of skills) {
      const definition = ROLE_MAP[skill.id];
      if (!definition || seen.has(definition.role)) continue;
      seen.add(definition.role);
      const sensitive = skill.risk === 'high' || approvalsRequired.includes(skill.id);
      agents.push({ id: `${taskId}:${definition.role}`, role: definition.role, skillId: skill.id, objective: definition.objective, permissions: { tools: sensitive ? ['read_workspace', 'run_static_checks', 'request_approval'] : ['read_workspace', 'write_workspace', 'run_static_checks'], network: 'disabled', production: false }, approvalRequired: sensitive, status: 'planned' });
    }
    if (!seen.has('independent-tester')) agents.push({ id: `${taskId}:independent-tester`, role: 'independent-tester', skillId: 'qa-playwright', objective: ROLE_MAP['qa-playwright'].objective, permissions: { tools: ['read_workspace', 'run_static_checks'], network: 'disabled', production: false }, approvalRequired: false, status: 'planned' });
    return { id: crypto.randomUUID(), orgId, taskId, agents, conflictPolicy: 'coordinator_required', execution: 'not_started', createdAt: new Date().toISOString() };
  }
}
