export function createPythonWorkflowPlanner({ baseUrl = process.env.AXIOM_PYTHON_ORCHESTRATOR_URL, timeoutMs = 2_000 } = {}) {
  if (!baseUrl) return null;
  return async ({ workflowId, goal, mode = 'automatic', maxTasks = 8 }) => {
    const response = await fetch(new URL('/v1/workflows/plan', baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workflow_id: workflowId, goal, mode, max_tasks: maxTasks }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Python planner responded with HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.tasks)) throw new Error('Python planner response is missing tasks.');
    return payload.tasks.map((task) => ({
      id: task.id,
      workflowId,
      title: task.title,
      skill: task.skill,
      agentId: task.agent_id,
      dependsOn: task.depends_on ?? [],
      status: task.status ?? 'pending',
      attempts: 0,
      mode,
    }));
  };
}
