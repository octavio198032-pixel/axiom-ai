import crypto from 'node:crypto';

const VALID_STATUSES = new Set(['pending_review', 'approved', 'active', 'rejected']);

function validateModel(manifest) {
  const errors = [];
  if (!manifest?.provider || !manifest?.model) errors.push('Un modelo requiere provider y model.');
  if (!Array.isArray(manifest?.capabilities) || manifest.capabilities.length === 0) errors.push('Un modelo requiere capabilities.');
  if (manifest?.quality != null && (manifest.quality < 0 || manifest.quality > 100)) errors.push('quality debe estar entre 0 y 100.');
  return errors;
}

function validateSkill(manifest) {
  const errors = [];
  if (!manifest?.id || !manifest?.version) errors.push('Una skill requiere id y version.');
  if (!manifest?.validator) errors.push('Una skill requiere validator independiente.');
  if (!Array.isArray(manifest?.allowedModes) || manifest.allowedModes.length === 0) errors.push('Una skill requiere allowedModes.');
  return errors;
}

export class CapabilityDiscoveryManager {
  constructor({ clock = () => Date.now(), providerResolver = () => false } = {}) {
    this.clock = clock;
    this.providerResolver = providerResolver;
    this.records = new Map();
  }

  discover({ models = [], skills = [], discoveredBy = 'system', organizationId = 'global' } = {}) {
    const discovered = [];
    for (const [type, entries, validate] of [['model', models, validateModel], ['skill', skills, validateSkill]]) {
      for (const manifest of entries) {
        const errors = validate(manifest);
        const id = manifest.id ?? `${manifest.provider}:${manifest.model}`;
        const record = {
          id: `${type}:${id}`, type, manifest: structuredClone(manifest), status: errors.length ? 'rejected' : 'pending_review',
          errors, discoveredBy, organizationId, discoveredAt: new Date(this.clock()).toISOString(), approvedBy: null, activatedAt: null,
        };
        this.records.set(record.id, record); discovered.push(record);
      }
    }
    return discovered;
  }

  list({ status, organizationId = 'global' } = {}) {
    return [...this.records.values()].filter((record) => record.organizationId === organizationId && (!status || record.status === status));
  }

  get(id, { organizationId = 'global' } = {}) {
    const record = this.records.get(id) ?? null;
    return record?.organizationId === organizationId ? record : null;
  }

  approve(id, { approvedBy, reason = 'Aprobación administrativa', organizationId = 'global' } = {}) {
    const record = this.require(id, { organizationId });
    if (record.status !== 'pending_review') throw new Error(`La capacidad ${id} no está pendiente de revisión.`);
    record.status = 'approved'; record.approvedBy = approvedBy ?? null; record.approvalReason = reason; record.approvedAt = new Date(this.clock()).toISOString();
    return record;
  }

  activate(id, { providerAvailable = this.providerResolver, organizationId = 'global' } = {}) {
    const record = this.require(id, { organizationId });
    if (record.status !== 'approved') throw new Error(`La capacidad ${id} debe estar aprobada antes de activarse.`);
    if (record.type === 'model' && !providerAvailable(record.manifest.provider)) throw new Error(`No existe adaptador activo para ${record.manifest.provider}.`);
    record.status = 'active'; record.activatedAt = new Date(this.clock()).toISOString();
    return record;
  }

  reject(id, { reason = 'Rechazada por política', organizationId = 'global' } = {}) {
    const record = this.require(id, { organizationId });
    if (!VALID_STATUSES.has(record.status)) throw new Error(`Estado inválido: ${record.status}.`);
    record.status = 'rejected'; record.rejectionReason = reason; record.rejectedAt = new Date(this.clock()).toISOString();
    return record;
  }

  require(id, { organizationId = 'global' } = {}) {
    const record = this.get(id, { organizationId });
    if (!record) throw new Error(`Capacidad no encontrada: ${id}.`);
    return record;
  }
}

export function createCapabilityManifestId(type, value) { return `${type}:${value}:${crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12)}`; }
