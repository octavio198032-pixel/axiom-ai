const AGENTS = [
  { id: 'solution-architect', role: 'architect', skills: ['architecture-design'], canModifyFiles: false, riskLevel: 'medium' },
  { id: 'database-specialist', role: 'specialist', skills: ['database-design'], canModifyFiles: true, riskLevel: 'high' },
  { id: 'backend-engineer', role: 'builder', skills: ['backend-development'], canModifyFiles: true, riskLevel: 'medium' },
  { id: 'frontend-engineer', role: 'builder', skills: ['frontend-development'], canModifyFiles: true, riskLevel: 'low' },
  { id: 'independent-tester', role: 'validator', skills: ['testing'], canModifyFiles: false, riskLevel: 'medium' },
  { id: 'security-validator', role: 'validator', skills: ['security-analysis'], canModifyFiles: false, riskLevel: 'high' },
  { id: 'security-remediator', role: 'corrector', skills: ['security-remediation'], canModifyFiles: true, riskLevel: 'high' },
];

export class AgentRegistry {
  constructor(agents = AGENTS) {
    this.agents = new Map(agents.map((agent) => [agent.id, Object.freeze({ ...agent, skills: Object.freeze([...agent.skills]) })]));
  }

  get(agentId) { return this.agents.get(agentId) ?? null; }
  list() { return [...this.agents.values()]; }

  findBySkill(skillId, { role, exclude = [] } = {}) {
    return this.list().find((agent) => agent.skills.includes(skillId) && (!role || agent.role === role) && !exclude.includes(agent.id)) ?? null;
  }

  assertCanRun(agentId, skillId) {
    const agent = this.get(agentId);
    if (!agent) throw new Error(`Agente no registrado: ${agentId}`);
    if (!agent.skills.includes(skillId)) throw new Error(`El agente ${agentId} no tiene la habilidad ${skillId}.`);
    return agent;
  }
}

export const DEFAULT_AGENTS = Object.freeze(AGENTS);
