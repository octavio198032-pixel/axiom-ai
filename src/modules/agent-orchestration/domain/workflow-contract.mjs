const REQUIRED_FIELDS = Object.freeze(['id', 'organizationId', 'projectId', 'goal', 'mode', 'status', 'limits', 'tasks', 'repairAttempts', 'validationRounds', 'costUsd', 'findings', 'artifacts', 'audit']);
const MODES = new Set(['automatic', 'supervised', 'manual']);
const STATUSES = new Set(['draft', 'planned', 'executing', 'validating', 'repairing', 'revalidating', 'ready_for_approval', 'needs_review', 'blocked', 'delivered']);

export function validateWorkflowContract(workflow) {
  const errors = [];
  for (const field of REQUIRED_FIELDS) if (workflow?.[field] === undefined || workflow?.[field] === null) errors.push(`Falta el campo ${field}.`);
  if (workflow && !MODES.has(workflow.mode)) errors.push(`Modo inválido: ${workflow.mode}.`);
  if (workflow && !STATUSES.has(workflow.status)) errors.push(`Estado inválido: ${workflow.status}.`);
  const tasks = workflow?.tasks?.list?.() ?? workflow?.tasks;
  if (!Array.isArray(tasks) || tasks.length === 0) errors.push('El workflow debe contener al menos una tarea.');
  else tasks.forEach((task) => {
    if (!task.id || !task.agentId || !task.skill || !task.status) errors.push(`Tarea incompleta: ${task.id ?? 'sin id'}.`);
  });
  if (workflow && (typeof workflow.costUsd !== 'number' || workflow.costUsd < 0)) errors.push('costUsd debe ser un número no negativo.');
  return { passed: errors.length === 0, errors, checks: ['required-fields', 'mode', 'status', 'tasks', 'cost'] };
}

export function assertWorkflowContract(workflow) {
  const result = validateWorkflowContract(workflow);
  if (!result.passed) {
    const error = new Error(`Contrato de workflow inválido: ${result.errors.join(' ')}`);
    error.code = 'WORKFLOW_CONTRACT_INVALID';
    error.details = result;
    throw error;
  }
  return result;
}
