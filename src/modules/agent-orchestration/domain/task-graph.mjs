import crypto from 'node:crypto';

export class TaskGraph {
  constructor(tasks = []) {
    this.tasks = new Map(tasks.map((task) => [task.id, { ...task, dependsOn: [...(task.dependsOn ?? [])] }]));
    this.assertAcyclic();
  }

  get(taskId) { return this.tasks.get(taskId) ?? null; }
  list() { return [...this.tasks.values()]; }

  ready() {
    return this.list().filter((task) => task.status === 'pending' && task.dependsOn.every((dependencyId) => this.get(dependencyId)?.status === 'completed'));
  }

  mark(taskId, status, patch = {}) {
    const task = this.get(taskId);
    if (!task) throw new Error(`Tarea no encontrada: ${taskId}`);
    task.status = status;
    Object.assign(task, patch);
    return task;
  }

  assertAcyclic() {
    const visiting = new Set(); const visited = new Set();
    const visit = (id) => {
      if (visiting.has(id)) throw new Error(`El grafo de tareas contiene un ciclo en ${id}.`);
      if (visited.has(id)) return;
      visiting.add(id);
      const task = this.get(id);
      if (!task) throw new Error(`Dependencia de tarea inexistente: ${id}`);
      task.dependsOn.forEach(visit);
      visiting.delete(id); visited.add(id);
    };
    this.list().forEach((task) => visit(task.id));
  }

  isComplete() { return this.list().every((task) => task.status === 'completed' || task.status === 'validated'); }
}

export function buildInventoryTaskPlan({ id = crypto.randomUUID(), mode = 'automatic' } = {}) {
  const task = (taskId, title, skill, agentId, dependsOn = [], riskLevel = 'medium') => ({ id: `${id}:${taskId}`, workflowId: id, title, skill, agentId, dependsOn, riskLevel, status: 'pending', attempts: 0 });
  return [
    task('architecture', 'Diseñar arquitectura de inventario', 'architecture-design', 'solution-architect', [], 'medium'),
    task('database', 'Diseñar modelo de datos', 'database-design', 'database-specialist', [`${id}:architecture`], 'high'),
    task('backend', 'Construir API de inventario', 'backend-development', 'backend-engineer', [`${id}:database`], 'medium'),
    task('frontend', 'Construir interfaz de inventario', 'frontend-development', 'frontend-engineer', [`${id}:architecture`], 'low'),
    task('testing', 'Validar funcionalidad e integración', 'testing', 'independent-tester', [`${id}:backend`, `${id}:frontend`], 'medium'),
    task('security', 'Validar seguridad y aislamiento', 'security-analysis', 'security-validator', [`${id}:backend`, `${id}:database`], 'high'),
  ].map((item) => ({ ...item, mode }));
}
