import { SkillRegistry } from '../engine/skill-registry.mjs';

const TOOL_POLICIES = {
  low: ['read_workspace', 'write_workspace'],
  medium: ['read_workspace', 'write_workspace', 'run_static_checks'],
  high: ['read_workspace', 'write_workspace', 'run_static_checks', 'request_approval'],
};

export class CapabilityManager {
  constructor({ registry = new SkillRegistry() } = {}) { this.registry = registry; this.proposals = new Map(); }
  analyze({ prompt = '', target = 'web', files = [] } = {}) {
    const resolved = this.registry.resolve({ prompt, target });
    const extensions = new Set(files.map((file) => String(file?.path ?? '').split('.').pop()?.toLowerCase()).filter(Boolean));
    const inferred = new Map(resolved.skills.map((skill) => [skill.id, skill]));
    if (['tsx', 'jsx', 'css', 'html'].some((extension) => extensions.has(extension))) inferred.set('web-react', this.registry.list().find((skill) => skill.id === 'web-react'));
    if (['sql', 'prisma'].some((extension) => extensions.has(extension))) inferred.set('database-postgres', this.registry.list().find((skill) => skill.id === 'database-postgres'));
    if ([...extensions].some((extension) => extension.includes('test') || extension === 'spec')) inferred.set('qa-playwright', this.registry.list().find((skill) => skill.id === 'qa-playwright'));
    const capabilities = [...inferred.values()].filter(Boolean).map((skill) => ({ id: skill.id, name: skill.name, risk: skill.risk, permissionsProposed: ['read_workspace', ...(skill.risk === 'low' ? ['write_workspace'] : ['run_static_checks']), ...(skill.approval ? ['request_approval'] : [])], activation: skill.approval ? 'approval_required' : 'policy_checked', executionGranted: false, reason: 'Detectada por la instrucción o el inventario del workspace.' }));
    return { domain: resolved.domain, capabilities, approvalsRequired: capabilities.filter((capability) => capability.activation === 'approval_required').map((capability) => capability.id), policy: { leastPrivilege: true, autoGrantExecution: false, networkAccess: 'denied_by_default', productionAccess: 'approval_required' }, fileInventory: { count: files.length, extensions: [...extensions].sort() } };
  }
  propose({ orgId, projectId = 'default-project', prompt = '', intelligence = null } = {}) {
    if (!orgId) throw new Error('Contexto autenticado requerido');
    const resolved = this.registry.resolve({ prompt, target: intelligence?.summary?.technologies?.includes('react') ? 'web' : 'web' });
    const discovered = resolved.skills.map((skill) => ({
      id: skill.id,
      name: skill.name,
      risk: skill.risk,
      status: 'proposed',
      approvalRequired: skill.approvalRequired || skill.risk === 'high',
      tools: TOOL_POLICIES[skill.risk] ?? TOOL_POLICIES.medium,
      evidence: { detectedTechnologies: intelligence?.summary?.technologies ?? [], detectedFrom: prompt ? 'prompt_and_project' : 'project' },
    }));
    const proposal = { id: crypto.randomUUID(), orgId, projectId, status: 'pending_review', createdAt: new Date().toISOString(), capabilities: discovered };
    this.proposals.set(`${orgId}:${proposal.id}`, proposal);
    return structuredClone(proposal);
  }
  approve({ orgId, proposalId, actorRole } = {}) {
    if (!['owner', 'admin'].includes(actorRole)) throw new Error('Solo owner o admin puede aprobar capacidades');
    const proposal = this.proposals.get(`${orgId}:${proposalId}`);
    if (!proposal) throw new Error('Propuesta de capacidades no encontrada');
    proposal.status = 'approved'; proposal.approvedAt = new Date().toISOString();
    proposal.capabilities = proposal.capabilities.map((item) => ({ ...item, status: item.approvalRequired ? 'approved_pending_activation' : 'approved' }));
    return structuredClone(proposal);
  }
  get({ orgId, proposalId } = {}) { return structuredClone(this.proposals.get(`${orgId}:${proposalId}`) ?? null); }
}
