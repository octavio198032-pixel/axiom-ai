const SKILLS = [
  { id: 'architecture-design', version: '1.0.0', riskLevel: 'medium', canParallelize: false, validator: 'architecture-validator', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'database-design', version: '1.0.0', riskLevel: 'high', canParallelize: true, validator: 'database-validator', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'backend-development', version: '1.0.0', riskLevel: 'medium', canParallelize: true, validator: 'backend-validator', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'frontend-development', version: '1.0.0', riskLevel: 'low', canParallelize: true, validator: 'frontend-validator', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'security-analysis', version: '1.0.0', riskLevel: 'high', canParallelize: false, validator: 'security-validator', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'testing', version: '1.0.0', riskLevel: 'medium', canParallelize: false, validator: 'independent-tester', allowedModes: ['automatic', 'supervised', 'manual'] },
  { id: 'security-remediation', version: '1.0.0', riskLevel: 'high', canParallelize: false, validator: 'security-validator', allowedModes: ['supervised', 'manual'] },
];

export class SkillRegistry {
  constructor(skills = SKILLS) {
    this.skills = new Map(skills.map((skill) => [skill.id, Object.freeze({ ...skill })]));
  }

  get(skillId) { return this.skills.get(skillId) ?? null; }
  has(skillId) { return this.skills.has(skillId); }
  list() { return [...this.skills.values()]; }

  assertAllowed(skillId, mode) {
    const skill = this.get(skillId);
    if (!skill) throw new Error(`Habilidad no registrada: ${skillId}`);
    if (!skill.allowedModes.includes(mode)) throw new Error(`La habilidad ${skillId} no está permitida en modo ${mode}.`);
    return skill;
  }
}

export const DEFAULT_SKILLS = Object.freeze(SKILLS);
