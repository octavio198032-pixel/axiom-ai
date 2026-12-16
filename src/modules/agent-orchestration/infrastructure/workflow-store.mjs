import fs from 'node:fs/promises';
import path from 'node:path';

export function serializeWorkflow(workflow) {
  return {
    ...workflow,
    tasks: workflow.tasks?.list?.() ?? workflow.tasks,
    stateMachine: workflow.stateMachine ? {
      state: workflow.stateMachine.state,
      transitions: [...workflow.stateMachine.transitions],
    } : undefined,
  };
}

export class InMemoryWorkflowStore {
  constructor() { this.workflows = new Map(); }
  async save(workflow) {
    const snapshot = serializeWorkflow(workflow);
    this.workflows.set(workflow.id, snapshot);
    return snapshot;
  }
  async get(workflowId) { return this.workflows.get(workflowId) ?? null; }
}

export class FileWorkflowStore {
  constructor({ directory }) {
    if (!directory) throw new Error('FileWorkflowStore requiere directory.');
    this.directory = directory;
  }

  async save(workflow) {
    await fs.mkdir(this.directory, { recursive: true });
    const target = path.join(this.directory, `${workflow.id}.json`);
    const temporary = `${target}.tmp-${process.pid}`;
    await fs.writeFile(temporary, `${JSON.stringify(serializeWorkflow(workflow), null, 2)}\n`, 'utf8');
    await fs.rename(temporary, target);
    return target;
  }

  async get(workflowId) {
    try {
      return JSON.parse(await fs.readFile(path.join(this.directory, `${workflowId}.json`), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
}
