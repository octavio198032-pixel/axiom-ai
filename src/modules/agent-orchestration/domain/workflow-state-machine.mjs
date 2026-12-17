export const WORKFLOW_STATES = Object.freeze({ DRAFT: 'draft', PLANNED: 'planned', EXECUTING: 'executing', VALIDATING: 'validating', REPAIRING: 'repairing', REVALIDATING: 'revalidating', READY_FOR_APPROVAL: 'ready_for_approval', NEEDS_REVIEW: 'needs_review', BLOCKED: 'blocked', DELIVERED: 'delivered' });

const ALLOWED = {
  draft: ['planned', 'blocked'],
  planned: ['executing', 'needs_review', 'blocked'],
  executing: ['validating', 'needs_review', 'blocked'],
  validating: ['ready_for_approval', 'repairing', 'revalidating', 'needs_review', 'blocked'],
  repairing: ['revalidating', 'needs_review', 'blocked'],
  revalidating: ['ready_for_approval', 'repairing', 'needs_review', 'blocked'],
  ready_for_approval: ['delivered', 'needs_review', 'blocked'],
  needs_review: ['planned', 'executing', 'repairing', 'blocked'],
  blocked: ['needs_review'],
  delivered: [],
};

export class WorkflowStateMachine {
  constructor({ state = WORKFLOW_STATES.DRAFT, transitions = [] } = {}) {
    this.state = state;
    this.transitions = [...transitions];
  }

  canTransition(to) { return (ALLOWED[this.state] ?? []).includes(to); }

  transition(to, { reason, actorType = 'orchestrator', actorId = null } = {}) {
    if (!this.canTransition(to)) throw new Error(`Transición inválida: ${this.state} -> ${to}.`);
    if (!reason) throw new Error('Toda transición requiere un motivo.');
    const transition = { from: this.state, to, reason, actorType, actorId, at: new Date().toISOString() };
    this.transitions.push(transition);
    this.state = to;
    return transition;
  }
}

export function allowedTransitions(state) { return [...(ALLOWED[state] ?? [])]; }
