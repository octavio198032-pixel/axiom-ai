const DEFAULT_ALLOWED_TOOLS = Object.freeze(new Set(['filesystem.read', 'filesystem.write', 'terminal.test', 'terminal.check', 'validator.run']));

export class SandboxPolicy {
  constructor({ allowedTools = DEFAULT_ALLOWED_TOOLS, network = 'deny', maxCommandSeconds = 120 } = {}) {
    this.allowedTools = new Set(allowedTools);
    this.network = network;
    this.maxCommandSeconds = maxCommandSeconds;
  }

  assertTaskAllowed({ task, workflow }) {
    const tools = task.tools ?? [];
    const denied = tools.filter((tool) => !this.allowedTools.has(tool));
    if (denied.length) {
      const error = new Error(`Sandbox denegó herramientas: ${denied.join(', ')}.`);
      error.code = 'SANDBOX_TOOL_DENIED';
      throw error;
    }
    if (task.network === 'allow' && this.network !== 'allow') {
      const error = new Error('Sandbox denegó acceso de red para la tarea.');
      error.code = 'SANDBOX_NETWORK_DENIED';
      throw error;
    }
    if (task.timeoutSeconds && task.timeoutSeconds > this.maxCommandSeconds) {
      const error = new Error(`La tarea supera el tiempo máximo del sandbox (${this.maxCommandSeconds}s).`);
      error.code = 'SANDBOX_TIMEOUT_DENIED';
      throw error;
    }
    return { allowed: true, workflowId: workflow.id, taskId: task.id, network: this.network };
  }
}
