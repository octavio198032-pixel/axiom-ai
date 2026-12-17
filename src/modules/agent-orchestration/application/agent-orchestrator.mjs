import crypto from 'node:crypto';
import { AgentRegistry } from '../domain/agent-registry.mjs';
import { SkillRegistry } from '../domain/skill-registry.mjs';
import { TaskGraph, buildInventoryTaskPlan } from '../domain/task-graph.mjs';
import { WorkflowStateMachine, WORKFLOW_STATES } from '../domain/workflow-state-machine.mjs';
import { PolicyEngine } from '../domain/policy-engine.mjs';
import { SandboxPolicy } from '../domain/sandbox-policy.mjs';
import { assertWorkflowContract, validateWorkflowContract } from '../domain/workflow-contract.mjs';

const DEFAULT_LIMITS = Object.freeze({ maxRepairAttempts: 3, maxValidationRounds: 5, maxWorkflowCostUsd: 10, maxDurationMinutes: 30, maxParallelAgents: 4 });

export class AgentOrchestrator {
  constructor({ skillRegistry = new SkillRegistry(), agentRegistry = new AgentRegistry(), executor, validator, repairer, limits = {}, policyEngine = new PolicyEngine(), sandboxPolicy = new SandboxPolicy(), workflowStore = null } = {}) {
    this.skillRegistry = skillRegistry;
    this.agentRegistry = agentRegistry;
    this.executor = executor ?? (async (task) => ({ summary: `Tarea ${task.title} preparada para ejecución.`, artifacts: [] }));
    this.validator = validator ?? (async () => ({ verdict: 'PASSED', findings: [], evidence: { checks: [] } }));
    this.repairer = repairer ?? (async () => ({ success: false, reason: 'No hay reparador configurado.' }));
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    this.policyEngine = policyEngine;
    this.sandboxPolicy = sandboxPolicy;
    this.workflowStore = workflowStore;
  }

  createWorkflow({ organizationId, projectId = 'default-project', goal, mode = 'automatic', workflowId = crypto.randomUUID(), limits = {}, plannedTasks = null } = {}) {
    if (!organizationId || !goal) throw new Error('organizationId y goal son obligatorios.');
    if (!['automatic', 'supervised', 'manual'].includes(mode)) throw new Error(`Modo inválido: ${mode}.`);
    const plan = plannedTasks ?? (/inventario|inventory/i.test(goal) ? buildInventoryTaskPlan({ id: workflowId, mode }) : this.genericPlan(workflowId, mode));
    plan.forEach((task) => {
      this.skillRegistry.assertAllowed(task.skill, mode);
      this.agentRegistry.assertCanRun(task.agentId, task.skill);
    });
    const workflow = {
      id: workflowId, organizationId, projectId, goal, mode, status: WORKFLOW_STATES.DRAFT,
      createdAt: new Date().toISOString(), repairAttempts: 0, validationRounds: 0,
      limits: { ...this.limits, ...limits }, tasks: new TaskGraph(plan), audit: [], findings: [], artifacts: [], costUsd: 0,
      stateMachine: new WorkflowStateMachine(),
    };
    assertWorkflowContract(workflow);
    this.record(workflow, { type: 'workflow.created', metadata: { taskCount: plan.length } });
    this.persist(workflow);
    return workflow;
  }

  genericPlan(workflowId, mode) {
    const make = (id, title, skill, agentId, dependsOn = []) => ({ id: `${workflowId}:${id}`, workflowId, title, skill, agentId, dependsOn, riskLevel: 'medium', status: 'pending', attempts: 0, mode });
    return [make('architecture', 'Diseñar arquitectura', 'architecture-design', 'solution-architect'), make('backend', 'Construir backend', 'backend-development', 'backend-engineer', [`${workflowId}:architecture`]), make('testing', 'Validar implementación', 'testing', 'independent-tester', [`${workflowId}:backend`])];
  }

  record(workflow, event) {
    workflow.audit.push({ id: crypto.randomUUID(), workflowId: workflow.id, organizationId: workflow.organizationId, at: new Date().toISOString(), ...event });
  }

  persist(workflow) {
    if (!this.workflowStore?.save) return;
    Promise.resolve(this.workflowStore.save(workflow)).catch((error) => {
      this.record(workflow, { type: 'workflow.persistence.failed', error: error.message });
    });
  }

  transition(workflow, to, reason, actorType = 'orchestrator') {
    workflow.stateMachine.transition(to, { reason, actorType });
    workflow.status = to;
    this.record(workflow, { type: 'workflow.transition', from: workflow.stateMachine.transitions.at(-1).from, to, reason, actorType });
    this.persist(workflow);
  }

  async run(workflow, { signal } = {}) {
    if (workflow.status === WORKFLOW_STATES.DRAFT) this.transition(workflow, WORKFLOW_STATES.PLANNED, 'Plan de habilidades y tareas creado.');
    if (workflow.status === WORKFLOW_STATES.PLANNED) this.transition(workflow, WORKFLOW_STATES.EXECUTING, 'Dependencias iniciales satisfechas.');

    while (!workflow.tasks.isComplete()) {
      if (signal?.aborted) return this.stop(workflow, 'Ejecución cancelada.');
      this.enforceLimits(workflow);
      const ready = workflow.tasks.ready();
      if (!ready.length) return this.stop(workflow, 'No existen tareas listas; revisar dependencias o fallos.');
      const batch = ready.slice(0, workflow.limits.maxParallelAgents);
      await Promise.all(batch.map((task) => this.executeTask(workflow, task)));
    }

    this.transition(workflow, WORKFLOW_STATES.VALIDATING, 'Todas las tareas generadoras terminaron.');
    return this.validationLoop(workflow);
  }

  async executeTask(workflow, task) {
    task.status = 'running'; task.startedAt = new Date().toISOString();
    this.policyEngine.assertAllowed({ action: task.action ?? 'task.execute', riskLevel: task.action ? task.riskLevel : 'low', mode: workflow.mode, approved: workflow.approvedActions?.includes(task.action) });
    this.sandboxPolicy.assertTaskAllowed({ workflow, task });
    this.record(workflow, { type: 'task.started', taskId: task.id, agentId: task.agentId, skill: task.skill });
    this.persist(workflow);
    try {
      const result = await this.executor({ workflow, task, agent: this.agentRegistry.get(task.agentId), skill: this.skillRegistry.get(task.skill) });
      task.status = 'completed'; task.completedAt = new Date().toISOString(); task.result = result;
      workflow.artifacts.push(...(result?.artifacts ?? []));
      workflow.costUsd += Number(result?.costUsd ?? 0);
      this.record(workflow, { type: 'task.completed', taskId: task.id, agentId: task.agentId, metadata: { costUsd: result?.costUsd ?? 0 } });
      this.persist(workflow);
    } catch (error) {
      task.status = 'failed'; task.error = error.message;
      this.record(workflow, { type: 'task.failed', taskId: task.id, error: error.message });
      this.persist(workflow);
      throw error;
    }
  }

  async validationLoop(workflow) {
    while (true) {
      this.enforceLimits(workflow);
      workflow.validationRounds += 1;
      const validation = await this.validator({ workflow, tasks: workflow.tasks.list(), artifacts: workflow.artifacts, round: workflow.validationRounds });
      workflow.lastValidation = validation;
      const contract = validateWorkflowContract(workflow);
      workflow.contractValidation = contract;
      workflow.findings = [...(validation.findings ?? []), ...(contract.passed ? [] : contract.errors.map((message, index) => ({ id: `contract-${index + 1}`, category: 'workflow-contract', severity: 'critical', repairability: 'manual', message })) )];
      this.record(workflow, { type: 'validation.completed', round: workflow.validationRounds, verdict: validation.verdict, findings: workflow.findings });
      this.persist(workflow);

      if (validation.verdict === 'PASSED' && contract.passed) {
        this.transition(workflow, WORKFLOW_STATES.READY_FOR_APPROVAL, 'Validación independiente aprobada.', 'validator');
        return workflow;
      }
      if (validation.verdict === 'FAILED_CRITICAL' || validation.verdict === 'INCONCLUSIVE') return this.stop(workflow, `Validación ${validation.verdict.toLowerCase()}.`, validation.verdict === 'FAILED_CRITICAL' ? WORKFLOW_STATES.BLOCKED : WORKFLOW_STATES.NEEDS_REVIEW);
      if (workflow.repairAttempts >= workflow.limits.maxRepairAttempts) return this.stop(workflow, 'Se alcanzó el máximo de reparaciones.', WORKFLOW_STATES.NEEDS_REVIEW);

      const repairable = workflow.findings.filter((finding) => finding.repairability === 'automatic' && finding.severity !== 'critical');
      if (!repairable.length) return this.stop(workflow, 'No existen hallazgos reparables automáticamente.', WORKFLOW_STATES.NEEDS_REVIEW);
      this.transition(workflow, WORKFLOW_STATES.REPAIRING, 'La validación encontró hallazgos reparables.');
      workflow.repairAttempts += 1;
      const result = await this.repairer({ workflow, findings: repairable, attempt: workflow.repairAttempts });
      this.record(workflow, { type: 'repair.completed', attempt: workflow.repairAttempts, success: Boolean(result?.success), findings: repairable.map((finding) => finding.id ?? finding.category) });
      if (!result?.success) return this.stop(workflow, 'El agente corrector no pudo aplicar una reparación.', WORKFLOW_STATES.NEEDS_REVIEW);
      if (result.artifacts) workflow.artifacts.push(...result.artifacts);
      workflow.costUsd += Number(result.costUsd ?? 0);
      this.persist(workflow);
      this.transition(workflow, WORKFLOW_STATES.REVALIDATING, 'Reparación aplicada; se requiere una nueva validación.');
    }
  }

  enforceLimits(workflow) {
    if (workflow.costUsd > workflow.limits.maxWorkflowCostUsd) throw new Error('El workflow supera el presupuesto máximo.');
    const elapsed = (Date.now() - Date.parse(workflow.createdAt)) / 60000;
    if (elapsed > workflow.limits.maxDurationMinutes) throw new Error('El workflow supera la duración máxima.');
  }

  stop(workflow, reason, target = WORKFLOW_STATES.NEEDS_REVIEW) {
    if (workflow.status !== target) this.transition(workflow, target, reason);
    workflow.stopReason = reason;
    return workflow;
  }
}
