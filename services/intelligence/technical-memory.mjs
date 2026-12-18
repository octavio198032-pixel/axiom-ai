import crypto from 'node:crypto';

export class TechnicalMemoryService {
  constructor({ now = () => new Date() } = {}) { this.now = now; this.entries = new Map(); }
  add({ orgId, projectId = 'default-project', type = 'decision', title, content, tags = [], source = 'user' } = {}) {
    if (!orgId || !title || !content) throw new Error('orgId, title y content son obligatorios');
    const entry = { id: crypto.randomUUID(), orgId, projectId, type, title: String(title).slice(0, 300), content: String(content).slice(0, 12000), tags: [...new Set(tags.map(String))].slice(0, 20), source, createdAt: this.now().toISOString(), updatedAt: this.now().toISOString() };
    const key = `${orgId}:${projectId}`;
    this.entries.set(key, [entry, ...(this.entries.get(key) ?? [])].slice(0, 500));
    return structuredClone(entry);
  }
  search({ orgId, projectId = 'default-project', query = '', type = null, limit = 20 } = {}) {
    const terms = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    return (this.entries.get(`${orgId}:${projectId}`) ?? []).filter((entry) => (!type || entry.type === type) && terms.every((term) => `${entry.title} ${entry.content} ${entry.tags.join(' ')}`.toLowerCase().includes(term))).slice(0, Math.min(50, Math.max(1, Number(limit) || 20))).map((entry) => structuredClone(entry));
  }
  list({ orgId, projectId = 'default-project', limit = 50 } = {}) { return this.search({ orgId, projectId, limit }); }
}
