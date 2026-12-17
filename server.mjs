// server.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthTeamService, verifySessionToken } from './services/auth/auth-team-service.mjs';
import { buildProjectAstGraph } from './services/ast/ast-graph-builder.mjs';
import { SastScannerService } from './services/security/sast-scanner.mjs';
import { SnapshotBranchService } from './services/sandbox/snapshot-branch-service.mjs';
import { CreditLedgerService } from './services/governance/credit-ledger-service.mjs';
import { config } from './src/app/config.mjs';
import { createDatabasePool } from './src/app/database.mjs';
import { validateWorkspaceFiles } from './src/shared/validation/input.mjs';
import { RateLimiter } from './src/shared/security/rate-limiter.mjs';
import { AIAdministrator, CapabilityDiscoveryManager, createAIOrchestrator } from './src/modules/ai-orchestration/index.mjs';
import { AgentOrchestrator } from './src/modules/agent-orchestration/index.mjs';
import { PostgresPlatformStore } from './services/persistence/postgres-platform-store.mjs';
import { TaskGraph } from './src/modules/agent-orchestration/domain/task-graph.mjs';
import { WorkflowStateMachine } from './src/modules/agent-orchestration/domain/workflow-state-machine.mjs';
import { ProjectIntelligenceService } from './services/intelligence/project-intelligence.mjs';
import { TechnicalMemoryService } from './services/intelligence/technical-memory.mjs';
import { VerificationEngine } from './services/intelligence/verification-engine.mjs';
import { ModelScorecardService } from './services/intelligence/model-scorecard.mjs';
import { CapabilityManager } from './services/intelligence/capability-manager.mjs';
import { DynamicAgentFactory } from './services/agents/dynamic-agent-factory.mjs';
import { TaskEngine, generateWebScaffold } from './services/engine/task-engine.mjs';
import { SandboxAdapter } from './services/engine/sandbox-adapter.mjs';
import { PreflightVerificationEngine } from './services/verification/verification-engine.mjs';
import { PreviewRenderer } from './services/preview/preview-renderer.mjs';
import { RepairAdvisor } from './services/repair/repair-advisor.mjs';
import { ModelRouter } from './services/agents/model-router.mjs';
import { LLMGateway } from './services/agents/llm-gateway.mjs';
import { GenerationPipeline } from './services/generation/generation-pipeline.mjs';

const { port: PORT, sessionSecret: SESSION_SECRET, allowedOrigins: ALLOWED_ORIGINS } = config;
const DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');

function publicAIResult(result = {}) {
  return {
    text: String(result.text ?? ''),
    provider: result.provider ?? null,
    model: result.model ?? null,
    usage: {
      inputTokens: Number(result.usage?.inputTokens ?? result.usage?.prompt_tokens ?? 0),
      outputTokens: Number(result.usage?.outputTokens ?? result.usage?.completion_tokens ?? 0),
      estimatedCostUsd: Number(result.usage?.estimatedCostUsd ?? 0),
    },
    routing: {
      selectionMode: result.routing?.selectionMode ?? 'automatic',
      fallbackUsed: Boolean(result.routing?.fallbackUsed),
    },
  };
}

function publicAIError(error, lang = 'es') {
  if (lang === 'en') return 'The AI operation could not be completed. Please try again.';
  return 'No se pudo completar la operación de IA. Intenta nuevamente.';
}

function publicHttpError(error, lang = 'es') {
  if (error?.statusCode === 401) return lang === 'en' ? 'Authentication required.' : 'Se requiere autenticación.';
  if (error?.statusCode === 403) return lang === 'en' ? 'You do not have permission for this action.' : 'No tienes permisos para realizar esta acción.';
  if (error?.statusCode === 404) return lang === 'en' ? 'Resource not found.' : 'Recurso no encontrado.';
  if (error?.statusCode === 409) return lang === 'en' ? 'The operation cannot be performed in its current state.' : 'La operación no puede ejecutarse en su estado actual.';
  if (error?.statusCode === 422) return lang === 'en' ? 'The request contains invalid data.' : 'La solicitud contiene datos inválidos.';
  if (error?.statusCode === 429) return lang === 'en' ? 'Too many requests. Try again shortly.' : 'Demasiadas solicitudes. Intenta nuevamente en unos momentos.';
  return lang === 'en' ? 'The operation could not be completed.' : 'No se pudo completar la operación.';
}

function serveFrontend(req, res) {
  if (req.method !== 'GET' || req.url?.startsWith('/api/') || req.url === '/health') return false;
  const requestedPath = new URL(req.url ?? '/', 'http://localhost').pathname;
  const relativePath = requestedPath === '/' ? 'index.html' : requestedPath.slice(1);
  const candidate = path.resolve(DIST_DIR, relativePath);
  const isInsideDist = candidate === DIST_DIR || candidate.startsWith(`${DIST_DIR}${path.sep}`);
  const filePath = isInsideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(filePath)) return false;

  const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
  };
  res.writeHead(200, { 'Content-Type': contentTypes[path.extname(filePath)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(filePath));
  return true;
}

export function createFullPlatformServer({
  pool = createDatabasePool(),
  authTeamService = null,
  platformStore = pool ? new PostgresPlatformStore(pool) : null,
  sastScanner = new SastScannerService(),
  snapshotService = new SnapshotBranchService(),
  creditLedger = new CreditLedgerService(),
  sessionSecret = SESSION_SECRET,
  allowedOrigins = ALLOWED_ORIGINS,
  authRateLimiter = new RateLimiter({ limit: 20, windowMs: 60_000 }),
  aiOrchestrator = createAIOrchestrator(),
  aiAdministrator = null,
  capabilityDiscovery = null,
  agentOrchestrator = null,
  projectIntelligence = new ProjectIntelligenceService(),
  technicalMemory = new TechnicalMemoryService(),
  verificationEngine = new VerificationEngine(),
  modelScorecard = new ModelScorecardService(),
  capabilityManager = new CapabilityManager(),
  dynamicAgentFactory = new DynamicAgentFactory(),
  taskEngine = null,
  sandboxAdapter = new SandboxAdapter(),
  previewRenderer = new PreviewRenderer(),
  repairAdvisor = new RepairAdvisor(),
  generationPipeline = null,
  preflightVerification = new PreflightVerificationEngine(),
} = {}) {
  authTeamService ??= new AuthTeamService({ pool, sessionSecret });
  const apiRateLimiter = new RateLimiter({ limit: Number(process.env.AXIOM_API_RATE_LIMIT_PER_MIN) || 240, windowMs: 60_000 });
  const aiRateLimiter = new RateLimiter({ limit: Number(process.env.AXIOM_AI_RATE_LIMIT_PER_MIN) || 30, windowMs: 60_000 });
  const revokedSessions = new Set(); // fallback sin PostgreSQL (solo memoria del proceso)
  const isRevoked = (orgId, jti) => (typeof platformStore?.isSessionRevoked === 'function' ? platformStore.isSessionRevoked(orgId, jti) : Promise.resolve(revokedSessions.has(jti)));
  const proposalsStore = new Map();
  const repairApprovals = new Map();
  const aiOperationsStore = new Map();
  const budgetsStore = new Map();
  const projectsStore = new Map();
  const notificationsStore = new Map();
  const auditLogStore = new Map();
  const agentWorkflowsStore = new Map();
  taskEngine ??= new TaskEngine({ capabilityManager });
  generationPipeline ??= new GenerationPipeline({ modelRouter: new ModelRouter(), gateway: new LLMGateway() });
  const effectiveAIAdministrator = aiAdministrator ?? new AIAdministrator({ providers: aiOrchestrator.providers, catalog: aiOrchestrator.catalog });
  const effectiveCapabilityDiscovery = capabilityDiscovery ?? new CapabilityDiscoveryManager({ providerResolver: (providerId) => aiOrchestrator.providers.some((provider) => provider.metadata().id === providerId) });
  const effectiveAgentOrchestrator = agentOrchestrator ?? new AgentOrchestrator({
    workflowStore: platformStore ?? undefined,
    executor: async ({ workflow, task, agent }) => {
      const hasConfiguredProvider = !Array.isArray(aiOrchestrator.providers) || aiOrchestrator.providers.some((provider) => typeof provider.isConfigured !== 'function' || provider.isConfigured());
      if (!hasConfiguredProvider) {
        return { text: `Resultado determinista de prueba para ${agent.id}: ${task.title}`, artifacts: [], costUsd: 0, routing: { selectionMode: 'deterministic-test-fallback', fallbackUsed: false } };
      }
      const result = await aiOrchestrator.execute({
        task: `agent_${task.skill}`,
        prompt: `Actúa como ${agent.id} para el workflow ${workflow.id}. Objetivo: ${workflow.goal}. Ejecuta la tarea: ${task.title}. Devuelve un resultado estructurado y no modifiques archivos fuera del alcance autorizado.`,
        files: [],
        requiredCapabilities: ['reasoning', 'code-analysis'],
        maxCostUsd: workflow.limits.maxWorkflowCostUsd,
      });
      return { ...result, artifacts: result.artifacts ?? [], costUsd: result.usage?.estimatedCostUsd ?? 0 };
    },
  });

  function serializeAgentWorkflow(workflow) {
    return {
      ...workflow,
      tasks: workflow.tasks.list(),
      stateMachine: { state: workflow.stateMachine.state, transitions: workflow.stateMachine.transitions },
    };
  }

  async function getBudget(orgId) {
    if (platformStore) return platformStore.getBudget(orgId);
    if (!budgetsStore.has(orgId)) {
      budgetsStore.set(orgId, {
        monthlyBudgetUsd: 250,
        dailyBudgetUsd: 15,
        maxOperationCostUsd: 1,
        requireApprovalAboveUsd: 0.5,
        allowedProviders: ['openai', 'anthropic', 'google'],
        blockedModels: [],
        alertThresholds: [50, 80, 100],
        updatedAt: new Date().toISOString(),
      });
    }
    return budgetsStore.get(orgId);
  }

  function addAuditEvent(orgId, event) {
    const entry = { id: crypto.randomUUID(), orgId, createdAt: new Date().toISOString(), ...event };
    const entries = auditLogStore.get(orgId) ?? [];
    entries.unshift(entry);
    auditLogStore.set(orgId, entries.slice(0, 200));
    // Persistencia append-only; nunca bloquea la petición de usuario por un fallo de auditoría.
    if (typeof platformStore?.addAuditLog === 'function') {
      platformStore.addAuditLog(orgId, entry).catch((error) => console.error(JSON.stringify({ level: 'error', event: 'audit.persist_failed', message: error.message })));
    }
  }

  async function addNotification(orgId, notification) {
    if (platformStore) return platformStore.addNotification(orgId, notification);
    const entries = notificationsStore.get(orgId) ?? [];
    entries.unshift({ id: crypto.randomUUID(), orgId, read: false, createdAt: new Date().toISOString(), ...notification });
    notificationsStore.set(orgId, entries.slice(0, 100));
  }

  async function ensureProject(orgId, projectId = 'default-project', details = {}) {
    const key = `${orgId}:${projectId}`;
    if (platformStore) {
      if (!projectsStore.has(key)) {
        const project = await platformStore.getOrCreateProject(orgId, { id: projectId, ...details }, details.owner ?? null);
        projectsStore.set(key, project);
      }
      return projectsStore.get(key);
    }
    if (!projectsStore.has(key)) {
      projectsStore.set(key, {
        id: projectId,
        orgId,
        name: projectId === 'default-project' ? 'AXIOM Core Workspace' : projectId,
        riskLevel: 'low',
        status: 'active',
        criticalFindings: 0,
        lastAuditAt: null,
        pipelineStatus: 'not_configured',
        owner: null,
        createdAt: new Date().toISOString(),
      });
    }
    return projectsStore.get(key);
  }

  const WORKFLOW_LIMIT_BOUNDS = Object.freeze({
    maxRepairAttempts: [0, 5], maxValidationRounds: [1, 10], maxWorkflowCostUsd: [0, 50],
    maxDurationMinutes: [1, 120], maxParallelAgents: [1, 8],
  });
  function sanitizeWorkflowLimits(raw = {}, orgBudget = null) {
    const out = {};
    for (const [key, [min, max]] of Object.entries(WORKFLOW_LIMIT_BOUNDS)) {
      const value = Number(raw?.[key]);
      const fallback = { maxRepairAttempts: 3, maxValidationRounds: 5, maxWorkflowCostUsd: 10, maxDurationMinutes: 30, maxParallelAgents: 4 }[key];
      out[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    }
    if (orgBudget) out.maxWorkflowCostUsd = Math.min(out.maxWorkflowCostUsd, Math.max(1, Number(orgBudget.maxOperationCostUsd ?? 1) * 10));
    return out;
  }
  function assertTaskAccess(task, userId, orgRole, res, req) {
    if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) {
      sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
      return false;
    }
    return true;
  }

  function hydrateWorkflow(snapshot) {
    if (!snapshot) return null;
    return {
      ...snapshot,
      tasks: new TaskGraph(snapshot.tasks ?? []),
      stateMachine: new WorkflowStateMachine(snapshot.stateMachine ?? {}),
    };
  }

  function sendJson(res, statusCode, data, req = null, extraHeaders = {}) {
    const origin = req?.headers?.origin;
    const corsOrigin = origin && allowedOrigins.includes(origin) ? origin : null;
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-lang',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    };
    if (corsOrigin) headers['Access-Control-Allow-Origin'] = corsOrigin;
    res.writeHead(statusCode, headers);
    res.end(JSON.stringify(data));
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      let received = 0;
      let tooLarge = false;
      req.on('data', (chunk) => {
        received += chunk.length;
        if (received > 5 * 1024 * 1024) {
          tooLarge = true;
          reject(Object.assign(new Error('Payload demasiado grande'), { statusCode: 413 }));
          return;
        }
        body += chunk.toString('utf8');
      });
      req.on('end', () => {
        if (!body) return resolve({});
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error('JSON inválido'));
        }
      });
      req.on('error', reject);
    });
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return sendJson(res, 204, {}, req);

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const path = url.pathname;
      const method = req.method ?? 'GET';
      const lang = req.headers['x-lang'] === 'en' ? 'en' : 'es';

      if (method === 'POST' && ['/api/auth/register', '/api/auth/login'].includes(path)) {
        const clientKey = req.socket.remoteAddress ?? 'unknown-client';
        const rate = authRateLimiter.check(clientKey);
        if (!rate.allowed) {
          return sendJson(res, 429, {
            error: lang === 'en' ? 'Too many authentication attempts' : 'Demasiados intentos de autenticación',
          }, req, { 'Retry-After': String(rate.retryAfterSeconds) });
        }
      }

      try {
      if (method === 'GET' && path === '/health') {
        let database = pool ? 'unknown' : 'memory';
        if (pool) {
          try { await pool.query('SELECT 1'); database = 'ok'; } catch { database = 'unreachable'; }
        }
        return sendJson(res, pool && database !== 'ok' ? 503 : 200, { status: pool && database !== 'ok' ? 'degraded' : 'ok', database, lang, timestamp: new Date().toISOString() }, req);
      }

      if (serveFrontend(req, res)) return;

      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readJson(req) : {};
      const activeLang = body.lang === 'en' || body.lang === 'es' ? body.lang : lang;

      // 1. Endpoints Públicos de Acceso y Registro
      if (method === 'POST' && path === '/api/auth/register') {
        const session = await authTeamService.registerUser({
          email: body.email,
          password: body.password,
          displayName: body.displayName,
          // El identificador de organización lo genera el servidor; body.orgId se ignora.
          orgId: undefined,
          organizationName: body.organizationName ?? body.displayName ?? body.email,
          createOrganization: true,
          preferredLang: activeLang,
          lang: activeLang,
        });
        return sendJson(res, 201, session, req);
      }

      if (method === 'POST' && path === '/api/auth/login') {
        const session = await authTeamService.login({
          email: body.email,
          password: body.password,
          orgId: body.orgId ?? null,
          lang: activeLang,
        });
        return sendJson(res, 200, session, req);
      }

      if (method === 'POST' && path === '/api/auth/logout') {
        const authHeader0 = req.headers.authorization ?? '';
        const token0 = authHeader0.startsWith('Bearer ') ? authHeader0.slice(7).trim() : null;
        const claims0 = token0 ? verifySessionToken(token0, sessionSecret) : null;
        if (!claims0?.userId || !claims0?.orgId) return sendJson(res, 401, { error: activeLang === 'en' ? 'Authentication required' : 'Se requiere autenticación' }, req);
        if (claims0.jti) {
          if (platformStore) await platformStore.revokeSession(claims0.orgId, { jti: claims0.jti, userId: claims0.userId, expiresAt: claims0.exp });
          else revokedSessions.add(claims0.jti);
        }
        addAuditEvent(claims0.orgId, { action: 'auth.logout', actorUserId: claims0.userId });
        return sendJson(res, 200, { ok: true }, req);
      }

      // 2. Guarda de Sesión y Aislamiento Multi-Tenant
      const authHeader = req.headers.authorization ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const claims = token ? verifySessionToken(token, sessionSecret) : null;
      if (token && !claims) {
        return sendJson(res, 401, {
          error: activeLang === 'en' ? 'Invalid or expired session token' : 'Token de sesión inválido o expirado',
        }, req);
      }

      if (!claims?.userId || !claims?.orgId || !claims?.orgRole) {
        return sendJson(res, 401, {
          error: activeLang === 'en' ? 'Authentication required' : 'Se requiere autenticación',
        }, req);
      }
      if (claims.jti && await isRevoked(claims.orgId, claims.jti)) {
        return sendJson(res, 401, {
          error: activeLang === 'en' ? 'Session has been revoked' : 'La sesión fue revocada',
        }, req);
      }
      const orgId = claims.orgId;
      const userId = claims.userId;
      const orgRole = claims.orgRole;

      const clientKey = req.socket.remoteAddress ?? 'unknown-client';
      const generalLimit = apiRateLimiter.check(`${clientKey}:${userId}`);
      if (!generalLimit.allowed) {
        return sendJson(res, 429, { error: activeLang === 'en' ? 'Too many requests' : 'Demasiadas solicitudes' }, req, { 'Retry-After': String(generalLimit.retryAfterSeconds) });
      }
      if ((path === '/api/ai/operations' || path === '/api/workspace/assist') && method === 'POST') {
        const aiLimit = aiRateLimiter.check(`ai:${clientKey}:${userId}`);
        if (!aiLimit.allowed) {
          return sendJson(res, 429, { error: activeLang === 'en' ? 'Too many AI requests' : 'Demasiadas solicitudes de IA' }, req, { 'Retry-After': String(aiLimit.retryAfterSeconds) });
        }
      }

      if (method === 'GET' && path === '/api/engine/capabilities') {
        return sendJson(res, 200, { capabilities: capabilityManager.registry.list(), policy: { autoGrantExecution: false, networkAccess: 'denied_by_default', productionAccess: 'approval_required' } }, req);
      }
      if (method === 'POST' && path === '/api/engine/plan') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para planificar una tarea' }, req);
        const task = taskEngine.plan({ orgId, userId, prompt: body.prompt, target: body.target ?? 'web', projectId: body.projectId });
        return sendJson(res, 201, { task, capabilityPlan: task.capabilityPlan, executionEnabled: sandboxAdapter.status().executionEnabled }, req);
      }
      if (method === 'GET' && path === '/api/engine/sandbox/status') {
        return sendJson(res, 200, { sandbox: sandboxAdapter.status(), executionEnabled: sandboxAdapter.status().executionEnabled }, req);
      }
      const engineTaskMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)$/);
      const engineGenerateMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/generate$/);
      const engineVerifyMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/verify$/);
      const engineExecuteMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/execute$/);
      if (engineTaskMatch && method === 'GET') {
        const task = taskEngine.get(engineTaskMatch[1], orgId);
        return task ? sendJson(res, 200, { task, sandbox: sandboxAdapter.status(), executionEnabled: sandboxAdapter.status().executionEnabled }, req) : sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
      }

      const previewMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/preview$/);
      if (previewMatch && method === 'GET') {
        const task = taskEngine.get(previewMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
        if (!task.artifacts?.length) return sendJson(res, 409, { error: 'La tarea todavía no tiene artefactos generados.' }, req);
        return sendJson(res, 200, { preview: previewRenderer.render({ taskId: task.id, artifacts: task.artifacts }) }, req);
      }
      const repairMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/repair-plan$/);
      if (repairMatch && method === 'POST') {
        const task = taskEngine.get(repairMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
        return sendJson(res, 200, { repairPlan: repairAdvisor.createPlan({ task }) }, req);
      }
      if (engineGenerateMatch && method === 'POST') {
        const task = taskEngine.get(engineGenerateMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (!assertTaskAccess(task, userId, orgRole, res, req)) return;
        taskEngine.transition(task.id, 'generating', userId);
        const artifacts = generateWebScaffold({ name: body.name, prompt: task.prompt });
        taskEngine.attachArtifacts(task.id, artifacts);
        const generated = taskEngine.transition(task.id, 'generated', userId);
        return sendJson(res, 200, { task: generated, artifacts, sandbox: sandboxAdapter.status(), executionEnabled: false }, req);
      }

      const aiGenerateMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/generate-ai$/);
      if (aiGenerateMatch && method === 'POST') {
        const task = taskEngine.get(aiGenerateMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
        if (task.state !== 'planned') return sendJson(res, 409, { error: 'La tarea debe estar en estado planned para generar con IA.', state: task.state }, req);
        taskEngine.transition(task.id, 'generating', userId);
        try {
          const workPlan = { sequence: task.skills.map((skill) => ({ role: skill.id, objective: `Implementar capacidad: ${skill.name}` })) };
          const generation = await generationPipeline.generate({ task, workPlan });
          taskEngine.attachArtifacts(task.id, generation.files);
          const generated = taskEngine.transition(task.id, 'generated', userId);
          return sendJson(res, 200, { task: generated, generation, executionEnabled: false }, req);
        } catch (error) {
          taskEngine.transition(task.id, 'failed', userId);
          return sendJson(res, error.statusCode ?? 502, { error: error.message, code: error.statusCode === 503 ? 'LLM_NOT_CONFIGURED' : 'GENERATION_FAILED' }, req);
        }
      }

      const aiRepairMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/repair-ai$/);
      if (aiRepairMatch && method === 'POST') {
        const task = taskEngine.get(aiRepairMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
        if (!task.artifacts?.length) return sendJson(res, 409, { error: 'La tarea no tiene artefactos para reparar.' }, req);
        try {
          const proposal = await generationPipeline.proposeRepair({ task, findings: Array.isArray(body.findings) ? body.findings.slice(0, 100) : [], artifacts: task.artifacts });
          const proposalId = crypto.randomUUID();
          const baseHashes = Object.fromEntries(task.artifacts.map((artifact) => [artifact.path, crypto.createHash('sha256').update(String(artifact.content ?? '')).digest('hex')]));
          repairApprovals.set(proposalId, { proposalId, orgId, taskId: task.id, createdBy: userId, baseHashes, proposal });
          return sendJson(res, 200, { proposalId, proposal, applied: false, requiresHumanApproval: true, baseHashes }, req);
        } catch (error) {
          return sendJson(res, error.statusCode ?? 502, { error: error.message, code: error.statusCode === 503 ? 'LLM_NOT_CONFIGURED' : 'REPAIR_PROPOSAL_FAILED' }, req);
        }
      }
      if (engineVerifyMatch && method === 'POST') {
        const task = taskEngine.get(engineVerifyMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (!assertTaskAccess(task, userId, orgRole, res, req)) return;
        if (task.state === 'generated') taskEngine.transition(task.id, 'validating', userId);
        const report = preflightVerification.evaluate({ artifacts: task.artifacts, target: task.target });
        const verifiedTask = taskEngine.attachVerification(task.id, report);
        if (report.status === 'preflight_passed') taskEngine.transition(task.id, 'preflight_passed', userId);
        return sendJson(res, 200, { task: taskEngine.get(task.id, orgId), verification: report, sandbox: sandboxAdapter.status(), executionEnabled: sandboxAdapter.status().executionEnabled }, req);
      }

      const cycleMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/cycle$/);
      if (cycleMatch && method === 'POST') {
        const task = taskEngine.get(cycleMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.userId !== userId && !['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Sin permisos sobre esta tarea' }, req);
        if (!['generated', 'execution_failed', 'needs_changes'].includes(task.state)) return sendJson(res, 409, { error: 'La tarea no está lista para iniciar un ciclo.', state: task.state }, req);
        taskEngine.transition(task.id, 'validating', userId);
        const verification = preflightVerification.evaluate({ artifacts: task.artifacts, target: task.target });
        taskEngine.attachVerification(task.id, verification);
        if (!verification.passed) {
          taskEngine.transition(task.id, 'needs_changes', userId);
          return sendJson(res, 200, { status: 'blocked_preflight', task: taskEngine.get(task.id, orgId), verification, execution: null }, req);
        }
        taskEngine.transition(task.id, 'preflight_passed', userId);
        const sandbox = sandboxAdapter.status();
        if (!sandbox.executionEnabled) return sendJson(res, 200, { status: 'awaiting_runner', task: taskEngine.get(task.id, orgId), verification, sandbox, execution: null }, req);
        taskEngine.transition(task.id, 'running', userId);
        let execution;
        try { execution = await sandboxAdapter.execute({ taskId: task.id, artifacts: task.artifacts, target: task.target }); }
        catch (error) { execution = { status: 'failed', passed: false, buildExecuted: false, testsExecuted: false, error: error.message }; }
        taskEngine.attachExecution(task.id, execution);
        taskEngine.transition(task.id, execution.passed === true ? 'execution_passed' : 'execution_failed', userId);
        return sendJson(res, 200, { status: execution.passed === true ? 'passed' : 'execution_failed', task: taskEngine.get(task.id, orgId), verification, execution, sandbox }, req);
      }

      const approvalMatch = path.match(/^\/api\/engine\/tasks\/([^/]+)\/repair-approval$/);
      if (approvalMatch && method === 'POST') {
        const task = taskEngine.get(approvalMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (!['owner', 'admin', 'reviewer'].includes(orgRole)) return sendJson(res, 403, { error: 'Solo owner, admin o reviewer pueden aprobar reparaciones' }, req);
        if (task.userId === userId) return sendJson(res, 403, { error: 'Quien creó la tarea no puede aprobar su propia reparación' }, req);
        if (body.confirm !== true || typeof body.proposalId !== 'string') return sendJson(res, 409, { error: 'La aprobación requiere confirm=true y proposalId.' }, req);
        const record = repairApprovals.get(body.proposalId);
        if (!record || record.orgId !== orgId || record.taskId !== task.id) return sendJson(res, 404, { error: 'Propuesta de reparación no encontrada' }, req);
        const currentHashes = Object.fromEntries(task.artifacts.map((artifact) => [artifact.path, crypto.createHash('sha256').update(String(artifact.content ?? '')).digest('hex')]));
        if (JSON.stringify(currentHashes) !== JSON.stringify(record.baseHashes)) return sendJson(res, 409, { error: 'Los artefactos cambiaron desde la propuesta; se requiere una nueva reparación.' }, req);
        const patches = record.proposal?.patches;
        if (!Array.isArray(patches) || patches.length > 20) return sendJson(res, 422, { error: 'Propuesta de reparación inválida' }, req);
        const artifacts = task.artifacts.map((artifact) => {
          const patch = patches.find((item) => item.path === artifact.path);
          return patch ? { ...artifact, content: patch.content, sha256: crypto.createHash('sha256').update(patch.content).digest('hex') } : artifact;
        });
        for (const patch of patches) if (!task.artifacts.some((artifact) => artifact.path === patch.path) || !patch.path.startsWith('src/') || typeof patch.content !== 'string') return sendJson(res, 422, { error: 'Parche fuera del alcance permitido' }, req);
        const applied = taskEngine.applyApprovedArtifacts(task.id, artifacts, { actorId: userId, proposalId: body.proposalId });
        repairApprovals.delete(body.proposalId);
        return sendJson(res, 200, { applied: true, proposalId: body.proposalId, task: applied, requiresHumanApproval: false }, req);
      }
      if (engineExecuteMatch && method === 'POST') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para ejecutar una tarea' }, req);
        const task = taskEngine.get(engineExecuteMatch[1], orgId);
        if (!task) return sendJson(res, 404, { error: 'Tarea Engine no encontrada' }, req);
        if (task.state !== 'preflight_passed') return sendJson(res, 409, { error: 'La tarea requiere preflight_passed antes de ejecutar', state: task.state }, req);
        taskEngine.transition(task.id, 'running', userId);
        let result;
        try {
          result = await sandboxAdapter.execute({ taskId: task.id, artifacts: task.artifacts, target: task.target });
        } catch (error) {
          result = { status: 'failed', passed: false, buildExecuted: false, testsExecuted: false, error: error.message };
        }
        taskEngine.attachExecution(task.id, result);
        taskEngine.transition(task.id, result.passed === true ? 'execution_passed' : 'execution_failed', userId);
        return sendJson(res, 200, { task: taskEngine.get(task.id, orgId), execution: result, sandbox: sandboxAdapter.status(), executionEnabled: sandboxAdapter.status().executionEnabled }, req);
      }

      if (method === 'POST' && path === '/api/intelligence/scan') {
        const files = validateWorkspaceFiles(body.files ?? []);
        const scan = projectIntelligence.scan({ files, goal: body.prompt ?? body.goal });
        const capabilities = capabilityManager.analyze({ prompt: body.prompt ?? body.goal ?? '', target: body.target ?? 'web', files });
        return sendJson(res, 200, { scan, capabilities, ...scan }, req);
      }
      if (method === 'POST' && path === '/api/intelligence/impact') {
        const files = Array.isArray(body.files) && body.files.length ? validateWorkspaceFiles(body.files) : [];
        if (!files.length && body.scan?.edges) {
          const reverse = new Map();
          for (const edge of body.scan.edges) { if (!reverse.has(edge.target ?? edge.to)) reverse.set(edge.target ?? edge.to, new Set()); reverse.get(edge.target ?? edge.to).add(edge.source ?? edge.from); }
          const impacted = new Set(); const queue = [...(body.changedPaths ?? [])];
          while (queue.length) { const current = queue.shift(); for (const dependent of reverse.get(current) ?? []) if (!impacted.has(dependent)) { impacted.add(dependent); queue.push(dependent); } }
          return sendJson(res, 200, { changedPaths: body.changedPaths ?? [], impactedPaths: [...impacted].sort(), recommendedChecks: ['unit-tests', 'security-scan', 'build-check'], impactCount: impacted.size }, req);
        }
        return sendJson(res, 200, projectIntelligence.impact({ files, changedPaths: body.changedPaths ?? [], goal: body.goal }), req);
      }
      if (method === 'POST' && path === '/api/verification/evaluate') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para verificar cambios' }, req);
        const files = validateWorkspaceFiles(body.files ?? []);
        const result = verificationEngine.evaluate({ files, acceptance: body.acceptance ?? [], executionEvidence: body.executionEvidence ?? null, baseline: body.baseline ?? null });
        addAuditEvent(orgId, { actorUserId: userId, action: 'verification.evaluated', resourceId: crypto.randomUUID(), metadata: { decision: result.decision, passed: result.passed } });
        return sendJson(res, 200, result, req);
      }
      if (method === 'POST' && path === '/api/memory') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para escribir memoria técnica' }, req);
        return sendJson(res, 201, technicalMemory.add({ orgId, projectId: body.projectId, type: body.type, title: body.title, content: body.content, tags: body.tags, source: 'user' }), req);
      }
      if (method === 'GET' && path === '/api/memory') {
        return sendJson(res, 200, { entries: technicalMemory.search({ orgId, projectId: url.searchParams.get('projectId') ?? 'default-project', query: url.searchParams.get('q') ?? '', type: url.searchParams.get('type') }) }, req);
      }
      if (method === 'POST' && path === '/api/ai/scorecard/events') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Se requiere rol owner o admin para registrar métricas de modelos' }, req);
        return sendJson(res, 201, modelScorecard.record({ ...body, orgId }), req);
      }
      if (method === 'GET' && path === '/api/ai/scorecard') {
        return sendJson(res, 200, { ranking: modelScorecard.rank({ orgId, taskType: url.searchParams.get('taskType') }), methodology: 'Resultados observados: éxito, pruebas, regresiones, reparaciones, costo y latencia' }, req);
      }
      if (method === 'POST' && path === '/api/capabilities/propose') {
        const files = body.files ? validateWorkspaceFiles(body.files) : [];
        const intelligence = files.length ? projectIntelligence.scan({ files, goal: body.goal }) : null;
        return sendJson(res, 201, capabilityManager.propose({ orgId, projectId: body.projectId, prompt: body.prompt ?? body.goal, intelligence }), req);
      }
      const capabilityMatch = path.match(/^\/api\/capabilities\/([^/]+)\/approve$/);
      if (method === 'POST' && capabilityMatch) {
        return sendJson(res, 200, capabilityManager.approve({ orgId, proposalId: capabilityMatch[1], actorRole: orgRole }), req);
      }
      if (method === 'POST' && path === '/api/agent-factory/teams') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para formar un equipo de agentes' }, req);
        return sendJson(res, 201, dynamicAgentFactory.createTeam({ orgId, taskId: body.taskId, skills: body.skills ?? [], approvalsRequired: body.approvalsRequired ?? [] }), req);
      }

      if (method === 'GET' && path === '/api/ai/admin/models') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Se requiere rol owner o admin para consultar el administrador AI.' }, req);
        const inventory = await effectiveAIAdministrator.inspect({ probe: url.searchParams.get('probe') === 'true' });
        return sendJson(res, 200, { organizationId: orgId, ...inventory }, req);
      }
      if (method === 'GET' && path === '/api/ai/admin/discovery') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Se requiere rol owner o admin para consultar descubrimientos.' }, req);
        return sendJson(res, 200, { organizationId: orgId, capabilities: effectiveCapabilityDiscovery.list({ organizationId: orgId }) }, req);
      }
      if (method === 'POST' && path === '/api/ai/admin/discovery') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Se requiere rol owner o admin para descubrir capacidades.' }, req);
        const discovered = effectiveCapabilityDiscovery.discover({ models: Array.isArray(body.models) ? body.models : [], skills: Array.isArray(body.skills) ? body.skills : [], discoveredBy: userId, organizationId: orgId });
        addAuditEvent(orgId, { actorUserId: userId, action: 'ai.capabilities.discovered', resourceId: crypto.randomUUID(), metadata: { count: discovered.length } });
        return sendJson(res, 202, { capabilities: discovered }, req);
      }
      const discoveryMatch = path.match(/^\/api\/ai\/admin\/discovery\/([^/]+)\/(approve|activate)$/);
      if (discoveryMatch && method === 'POST') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Se requiere rol owner o admin para modificar descubrimientos.' }, req);
        const id = decodeURIComponent(discoveryMatch[1]);
        const capability = discoveryMatch[2] === 'approve'
          ? effectiveCapabilityDiscovery.approve(id, { approvedBy: userId, reason: body.reason, organizationId: orgId })
          : effectiveCapabilityDiscovery.activate(id, { organizationId: orgId, providerAvailable: (providerId) => aiOrchestrator.providers.some((provider) => provider.metadata().id === providerId) });
        addAuditEvent(orgId, { actorUserId: userId, action: `ai.capability.${discoveryMatch[2]}`, resourceId: id, metadata: { capabilityType: capability.type } });
        return sendJson(res, 200, capability, req);
      }

      const agentWorkflowMatch = path.match(/^\/api\/agent-workflows\/([^/]+)(?:\/run)?$/);
      if (method === 'POST' && path === '/api/agent-workflows') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para crear workflows multiagente' }, req);
        const orgBudget = await getBudget(orgId).catch(() => null);
        const workflow = effectiveAgentOrchestrator.createWorkflow({ organizationId: orgId, projectId: body.projectId ?? 'default-project', goal: body.goal, mode: body.mode ?? 'automatic', limits: sanitizeWorkflowLimits(body.limits, orgBudget) });
        workflow.createdBy = userId;
        agentWorkflowsStore.set(`${orgId}:${workflow.id}`, workflow);
        if (platformStore) await platformStore.createOrUpdateWorkflow(workflow);
        addAuditEvent(orgId, { actorUserId: userId, action: 'agent.workflow.created', resourceId: workflow.id, projectId: workflow.projectId, metadata: { mode: workflow.mode, taskCount: workflow.tasks.list().length } });
        return sendJson(res, 201, serializeAgentWorkflow(workflow), req);
      }
      if (agentWorkflowMatch && method === 'GET' && path === `/api/agent-workflows/${agentWorkflowMatch[1]}`) {
        const persisted = platformStore ? await platformStore.getWorkflow(orgId, agentWorkflowMatch[1]) : null;
        const workflow = persisted ? hydrateWorkflow(persisted) : agentWorkflowsStore.get(`${orgId}:${agentWorkflowMatch[1]}`);
        if (!workflow) return sendJson(res, 404, { error: 'Workflow multiagente no encontrado' }, req);
        return sendJson(res, 200, serializeAgentWorkflow(workflow), req);
      }
      if (agentWorkflowMatch && method === 'POST' && path === `/api/agent-workflows/${agentWorkflowMatch[1]}/run`) {
        const persisted = platformStore ? await platformStore.getWorkflow(orgId, agentWorkflowMatch[1]) : null;
        const workflow = agentWorkflowsStore.get(`${orgId}:${agentWorkflowMatch[1]}`) ?? (persisted ? hydrateWorkflow(persisted) : null);
        if (!workflow) return sendJson(res, 404, { error: 'Workflow multiagente no encontrado' }, req);
        if (workflow.mode === 'manual' && body.confirm !== true) return sendJson(res, 409, { error: 'El modo manual requiere confirmación explícita para ejecutar el workflow.' }, req);
        const result = await effectiveAgentOrchestrator.run(workflow);
        agentWorkflowsStore.set(`${orgId}:${workflow.id}`, result);
        if (platformStore) await platformStore.createOrUpdateWorkflow(result);
        addAuditEvent(orgId, { actorUserId: userId, action: 'agent.workflow.executed', resourceId: workflow.id, projectId: workflow.projectId, metadata: { status: result.status, repairAttempts: result.repairAttempts } });
        return sendJson(res, 200, serializeAgentWorkflow(result), req);
      }

      if (method === 'POST' && path === '/api/workspace/assist') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role for workspace AI assistance' : 'Rol insuficiente para asistencia AI del workspace' }, req);
        }
        const allowedActions = ['explain_code', 'review_security', 'suggest_fix', 'summarize_risk', 'ask_file'];
        const action = String(body.action ?? 'ask_file');
        if (!allowedActions.includes(action)) {
          return sendJson(res, 422, { error: activeLang === 'en' ? 'Unsupported workspace AI action' : 'Acción AI de workspace no soportada', allowedActions }, req);
        }
        const files = validateWorkspaceFiles(body.files ?? []);
        if (!files.length) return sendJson(res, 422, { error: activeLang === 'en' ? 'At least one workspace file is required' : 'Se requiere al menos un archivo del workspace' }, req);
        const project = await ensureProject(orgId, body.projectId ?? 'default-project');
        const budget = await getBudget(orgId);
        const requestedBudget = Number(body.maxCostUsd ?? budget.maxOperationCostUsd);
        if (requestedBudget > budget.maxOperationCostUsd) {
          return sendJson(res, 402, { error: activeLang === 'en' ? 'Operation exceeds organization max cost' : 'La operación supera el costo máximo de la organización', budget }, req);
        }
        const actionPrompts = {
          explain_code: 'Explica el código seleccionado con foco en flujo, dependencias, riesgos y decisiones de diseño. Responde en español si el contexto está en español.',
          review_security: 'Revisa la seguridad del código y contrasta cada conclusión con los hallazgos SAST proporcionados. Prioriza riesgos accionables y evita inventar vulnerabilidades.',
          suggest_fix: 'Propón una corrección segura y mínima para los hallazgos. Incluye un parche o fragmento concreto, supuestos, pruebas recomendadas y posibles regresiones.',
          summarize_risk: 'Resume el riesgo técnico y de seguridad del workspace para una persona responsable de aprobar cambios. Ordena por severidad, evidencia e impacto.',
          ask_file: String(body.question ?? 'Responde preguntas sobre el archivo y cita las partes relevantes del contexto proporcionado.'),
        };
        const context = {
          action,
          question: body.question ?? null,
          projectId: project.id,
          ast: body.ast ?? null,
          sast: body.sast ?? body.findings ?? null,
          proposal: body.proposal ?? null,
        };
        const operationId = crypto.randomUUID();
        const operation = { operationId, orgId, userId, projectId: project.id, task: `workspace_${action}`, action, status: 'running', createdAt: new Date().toISOString() };
        aiOperationsStore.set(operationId, operation);
        if (platformStore) await platformStore.createOperation(operation);
        addAuditEvent(orgId, { actorUserId: userId, action: 'workspace.ai.started', resourceId: operationId, projectId: project.id, metadata: { workspaceAction: action } });
        try {
          const result = await aiOrchestrator.execute({
            operationId,
            task: operation.task,
            prompt: `${actionPrompts[action]}\n\nContexto estructurado del workspace:\n${JSON.stringify(context)}\n\nUsa únicamente los archivos siguientes como fuente técnica.`,
            files,
            projectId: project.id,
            maxCostUsd: requestedBudget,
            requiredCapabilities: ['code-analysis'],
          });
          const safeResult = publicAIResult(result);
          const completed = { ...operation, ...safeResult, status: 'completed', completedAt: new Date().toISOString(), context: { action, projectId: project.id } };
          aiOperationsStore.set(operationId, completed);
          if (platformStore) await platformStore.updateOperation(completed);
          addAuditEvent(orgId, { actorUserId: userId, action: 'workspace.ai.completed', resourceId: operationId, projectId: project.id, metadata: { workspaceAction: action, provider: completed.provider, model: completed.model, costUsd: completed.usage?.estimatedCostUsd ?? 0 } });
          if (Number(completed.usage?.estimatedCostUsd ?? 0) >= budget.requireApprovalAboveUsd) await addNotification(orgId, { type: 'cost_threshold', severity: 'warning', title: 'Asistencia AI de alto costo', message: `La acción ${action} superó el umbral de aprobación.` });
          if (completed.routing?.fallbackUsed) await addNotification(orgId, { type: 'ai_fallback', severity: 'info', title: 'Fallback de proveedor activado', message: `La acción ${action} continuó con ${completed.routing.selectedProvider}.` });
          return sendJson(res, 200, completed, req);
        } catch (error) {
          const failed = { ...operation, status: 'failed', errorCode: 'AI_OPERATION_UNAVAILABLE', failedAt: new Date().toISOString() };
          aiOperationsStore.set(operationId, failed);
          if (platformStore) await platformStore.updateOperation(failed);
          addAuditEvent(orgId, { actorUserId: userId, action: 'workspace.ai.failed', resourceId: operationId, projectId: project.id, metadata: { workspaceAction: action, provider: error.provider ?? null, retryable: Boolean(error.retryable) } });
          await addNotification(orgId, { type: 'ai_failure', severity: 'warning', title: 'La asistencia AI no pudo completarse', message: 'La operación no pudo completarse. Intenta nuevamente.' });
          return sendJson(res, error.statusCode ?? 502, { ...failed, error: publicAIError(error, activeLang), retryable: Boolean(error.retryable) }, req);
        }
      }

      if (method === 'POST' && path === '/api/ai/operations') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role for AI operations' : 'Rol insuficiente para operaciones de IA' }, req);
        }
        const budget = await getBudget(orgId);
        const requestedBudget = Number(body.maxCostUsd ?? 0);
        if (requestedBudget > budget.maxOperationCostUsd) {
          return sendJson(res, 402, { error: activeLang === 'en' ? 'Operation exceeds organization max cost' : 'La operación supera el costo máximo de la organización', budget }, req);
        }
        const selectedProject = await ensureProject(orgId, body.projectId ?? 'default-project');
        const files = body.files === undefined ? undefined : validateWorkspaceFiles(body.files);
        if (!files && !Array.isArray(body.messages)) {
          return sendJson(res, 422, { error: activeLang === 'en' ? 'messages or files are required' : 'Se requiere messages o files' }, req);
        }
        const operationId = crypto.randomUUID();
        const operation = {
          operationId,
          orgId,
          userId,
          projectId: selectedProject.id,
          task: String(body.task ?? 'general'),
          status: 'running',
          createdAt: new Date().toISOString(),
        };
        aiOperationsStore.set(operationId, operation);
        if (platformStore) await platformStore.createOperation(operation);
        addAuditEvent(orgId, { actorUserId: userId, action: 'ai.operation.started', resourceId: operationId, projectId: selectedProject.id, metadata: { task: operation.task } });
        try {
          const result = await aiOrchestrator.execute({
            ...body,
            operationId,
            ...(files ? { files } : {}),
          });
          const safeResult = publicAIResult(result);
          const completed = { ...operation, ...safeResult, status: 'completed', completedAt: new Date().toISOString() };
          aiOperationsStore.set(operationId, completed);
          if (platformStore) await platformStore.updateOperation(completed);
          addAuditEvent(orgId, { actorUserId: userId, action: 'ai.operation.completed', resourceId: operationId, projectId: selectedProject.id, metadata: { provider: completed.provider, model: completed.model, costUsd: completed.usage?.estimatedCostUsd ?? 0 } });
          if (Number(completed.usage?.estimatedCostUsd ?? 0) >= budget.requireApprovalAboveUsd) {
            await addNotification(orgId, { type: 'cost_threshold', severity: 'warning', title: 'Operación AI de alto costo', message: `La operación ${operation.task} superó el umbral de aprobación.` });
          }
          return sendJson(res, 200, completed, req);
        } catch (error) {
          const failed = { ...operation, status: 'failed', errorCode: 'AI_OPERATION_UNAVAILABLE', failedAt: new Date().toISOString() };
          aiOperationsStore.set(operationId, failed);
          if (platformStore) await platformStore.updateOperation(failed);
          addAuditEvent(orgId, { actorUserId: userId, action: 'ai.operation.failed', resourceId: operationId, projectId: selectedProject.id, metadata: { provider: error.provider ?? null, retryable: Boolean(error.retryable) } });
          await addNotification(orgId, { type: 'ai_failure', severity: 'warning', title: 'La operación AI no pudo completarse', message: 'La operación no pudo completarse. Intenta nuevamente.' });
          return sendJson(res, error.statusCode ?? 502, { ...failed, error: publicAIError(error, activeLang), retryable: Boolean(error.retryable) }, req);
        }
      }

      const aiOperationMatch = path.match(/^\/api\/ai\/operations\/([^/]+)$/);
      if (method === 'GET' && path === '/api/ai/usage') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role to view AI usage' : 'Rol insuficiente para consultar consumo de IA' }, req);
        }
        const from = url.searchParams.get('from');
        const to = url.searchParams.get('to');
        const providerFilter = url.searchParams.get('provider');
        const projectFilter = url.searchParams.get('projectId');
        const userFilter = url.searchParams.get('userId');
        const budget = await getBudget(orgId);
        const storedOperations = platformStore
          ? await platformStore.listOperations(orgId, { provider: providerFilter, projectId: projectFilter, userId: userFilter, limit: 500 })
          : [...aiOperationsStore.values()];
        const operations = storedOperations.filter((operation) => operation.orgId === orgId)
          .filter((operation) => !providerFilter || operation.provider === providerFilter)
          .filter((operation) => !projectFilter || operation.projectId === projectFilter)
          .filter((operation) => !userFilter || operation.userId === userFilter)
          .filter((operation) => !from || operation.createdAt >= from)
          .filter((operation) => !to || operation.createdAt <= to);
        const completed = operations.filter((operation) => operation.status === 'completed');
        const byProvider = {};
        let inputTokens = 0;
        let outputTokens = 0;
        let estimatedCostUsd = 0;
        let fallbackCount = 0;
        for (const operation of completed) {
          inputTokens += Number(operation.usage?.inputTokens ?? 0);
          outputTokens += Number(operation.usage?.outputTokens ?? 0);
          estimatedCostUsd += Number(operation.usage?.estimatedCostUsd ?? 0);
          if (operation.routing?.fallbackUsed) fallbackCount += 1;
          const provider = operation.provider ?? 'unknown';
          byProvider[provider] ??= { requests: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0 };
          byProvider[provider].requests += 1;
          byProvider[provider].inputTokens += Number(operation.usage?.inputTokens ?? 0);
          byProvider[provider].outputTokens += Number(operation.usage?.outputTokens ?? 0);
          byProvider[provider].estimatedCostUsd += Number(operation.usage?.estimatedCostUsd ?? 0);
        }
        const recentOperations = operations
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice(0, 20)
          .map((operation) => ({
            operationId: operation.operationId,
            task: operation.task,
            status: operation.status,
            provider: operation.provider ?? null,
            model: operation.model ?? null,
            createdAt: operation.createdAt,
            completedAt: operation.completedAt ?? null,
            estimatedCostUsd: Number(operation.usage?.estimatedCostUsd ?? 0),
            totalTokens: Number(operation.usage?.inputTokens ?? 0) + Number(operation.usage?.outputTokens ?? 0),
            fallbackUsed: Boolean(operation.routing?.fallbackUsed),
          }));
        return sendJson(res, 200, {
          organizationId: orgId,
          updatedAt: new Date().toISOString(),
          requests: operations.length,
          completedRequests: completed.length,
          failedRequests: operations.filter((operation) => operation.status === 'failed').length,
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
          fallbackCount,
          byProvider,
          recentOperations,
          filters: { from, to, provider: providerFilter, projectId: projectFilter, userId: userFilter },
          budget,
          budgetUtilization: {
            monthlyPercent: Number(((estimatedCostUsd / budget.monthlyBudgetUsd) * 100).toFixed(2)),
            dailyPercent: Number(((estimatedCostUsd / budget.dailyBudgetUsd) * 100).toFixed(2)),
          },
        }, req);
      }

      if (method === 'GET' && path === '/api/ai/budget') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para consultar presupuesto' }, req);
        return sendJson(res, 200, await getBudget(orgId), req);
      }

      if (method === 'PUT' && path === '/api/ai/budget') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para administrar presupuesto' }, req);
        const current = await getBudget(orgId);
        const next = { ...current };
        for (const key of ['monthlyBudgetUsd', 'dailyBudgetUsd', 'maxOperationCostUsd', 'requireApprovalAboveUsd']) {
          if (body[key] !== undefined) next[key] = Math.max(0, Number(body[key]));
        }
        if (Array.isArray(body.allowedProviders)) next.allowedProviders = body.allowedProviders.map(String);
        if (Array.isArray(body.blockedModels)) next.blockedModels = body.blockedModels.map(String);
        next.updatedAt = new Date().toISOString();
        if (platformStore) {
          const persisted = await platformStore.updateBudget(orgId, next, userId);
          Object.assign(next, persisted);
        } else {
          budgetsStore.set(orgId, next);
        }
        addAuditEvent(orgId, { actorUserId: userId, action: 'budget.updated', metadata: next });
        await addNotification(orgId, { type: 'budget_updated', severity: 'info', title: 'Presupuesto actualizado', message: 'La política de gasto de la organización fue actualizada.' });
        return sendJson(res, 200, next, req);
      }

      if (method === 'GET' && aiOperationMatch) {
        const operation = platformStore
          ? await platformStore.getOperation(orgId, aiOperationMatch[1])
          : aiOperationsStore.get(aiOperationMatch[1]);
        if (!operation || operation.orgId !== orgId) return sendJson(res, 404, { error: 'Operación no encontrada' }, req);
        return sendJson(res, 200, operation, req);
      }

      if (!orgId) {
        return sendJson(res, 401, {
          error: activeLang === 'en' ? 'Missing organization or session token' : 'Falta organización o token de sesión',
        }, req);
      }

      if (method === 'GET' && path === '/api/projects') {
        const projects = platformStore
          ? await platformStore.listProjects(orgId)
          : [...projectsStore.values()].filter((project) => project.orgId === orgId);
        for (const project of projects) projectsStore.set(`${orgId}:${project.id}`, project);
        if (!projects.length) projects.push(await ensureProject(orgId));
        return sendJson(res, 200, { projects }, req);
      }

      if (method === 'POST' && path === '/api/projects') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para crear proyectos' }, req);
        const projectId = String(body.id ?? crypto.randomUUID());
        const project = await ensureProject(orgId, projectId, { name: body.name, repoUrl: body.repoUrl, owner: userId });
        project.name = String(body.name ?? project.name);
        project.owner = userId;
        project.updatedAt = new Date().toISOString();
        addAuditEvent(orgId, { actorUserId: userId, action: 'project.created', resourceId: project.id, metadata: { name: project.name } });
        await addNotification(orgId, { type: 'project_created', severity: 'info', title: 'Proyecto creado', message: project.name });
        return sendJson(res, 201, { project }, req);
      }

      if (method === 'GET' && path === '/api/notifications') {
        const notifications = platformStore
          ? await platformStore.listNotifications(orgId)
          : notificationsStore.get(orgId) ?? [];
        return sendJson(res, 200, { notifications }, req);
      }

      if (method === 'POST' && path === '/api/notifications/read-all') {
        const notifications = platformStore
          ? await platformStore.markNotificationsRead(orgId)
          : (notificationsStore.get(orgId) ?? []).map((notification) => ({ ...notification, read: true }));
        if (!platformStore) notificationsStore.set(orgId, notifications);
        return sendJson(res, 200, { notifications }, req);
      }

      if (method === 'GET' && path === '/api/audit-log') {
        if (!['owner', 'admin'].includes(orgRole)) return sendJson(res, 403, { error: 'Rol insuficiente para consultar auditoría' }, req);
        const events = typeof platformStore?.listAuditLog === 'function' ? await platformStore.listAuditLog(orgId, 200) : (auditLogStore.get(orgId) ?? []);
        return sendJson(res, 200, { events }, req);
      }

      if (method === 'GET' && path === '/api/onboarding') {
        const projects = [...projectsStore.values()].filter((project) => project.orgId === orgId);
        const operations = platformStore
          ? await platformStore.listOperations(orgId, { limit: 500 })
          : [...aiOperationsStore.values()].filter((operation) => operation.orgId === orgId);
        const budget = await getBudget(orgId);
        return sendJson(res, 200, {
          completed: { organization: true, project: projects.length > 0, firstAudit: operations.length > 0, budget: Boolean(budget), providerPolicy: Boolean(budget) },
          next: projects.length ? (operations.length ? 'review_results' : 'run_first_audit') : 'create_project',
        }, req);
      }

      // 3. Análisis de Código: Grafo AST + Escaneo SAST + Propuesta con Compuerta
      if (method === 'POST' && path === '/api/workspace/analyze') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role for code analysis' : 'Rol insuficiente para analizar código' }, req);
        }
        const files = validateWorkspaceFiles(body.files ?? []);
        const projectId = body.projectId ?? crypto.randomUUID();
        const project = await ensureProject(orgId, projectId, { name: body.name, repoUrl: body.repoUrl, owner: userId });
        const astGraph = buildProjectAstGraph(files);
        const sastReport = sastScanner.scanFiles(files, activeLang);
        const snapshots = snapshotService.seedInitialBranch(orgId, projectId, userId);

        const proposalId = crypto.randomUUID();
        const proposal = {
          id: proposalId,
          orgId,
          projectId,
          riskLevel: sastReport.passed ? 'medium' : 'high',
          plainExplanation: activeLang === 'en'
            ? `Analyzed ${files.length} files (${astGraph.nodeCount} AST nodes). Security score: ${sastReport.score}/100.`
            : `Se analizaron ${files.length} archivos (${astGraph.nodeCount} nodos AST). Puntaje de seguridad: ${sastReport.score}/100.`,
          sastReport,
          rlsVerified: false,
          rlsStatus: 'not_verified',
          smokePassed: false,
          smokeTestStatus: 'not_run',
          estimatedCostUsd: 0.08,
          status: 'pending',
        };
        proposalsStore.set(proposalId, proposal);
        project.lastAuditAt = new Date().toISOString();
        project.riskLevel = sastReport.passed ? 'low' : 'high';
        project.criticalFindings = sastReport.findings?.length ?? 0;
        project.pipelineStatus = 'audit_passed';
        addAuditEvent(orgId, { actorUserId: userId, action: 'workspace.audit.completed', resourceId: projectId, projectId, metadata: { score: sastReport.score, findings: project.criticalFindings } });
        if (!sastReport.passed) await addNotification(orgId, { type: 'security_finding', severity: 'error', title: 'Hallazgos de seguridad detectados', message: `El proyecto ${project.name} requiere atención.` });

        creditLedger.recordUsage({
          orgId,
          projectId,
          featureName: 'AST & SAST Security Audit',
          tokensUsed: 18500,
          costUsd: 0.08,
        });

        return sendJson(res, 200, {
          projectId,
          astGraph,
          proposal,
          snapshots,
          credits: creditLedger.getSummary(orgId),
        }, req);
      }

      // 4. Compuerta de Aprobación de Propuesta
      const approveMatch = path.match(/^\/api\/proposals\/([^/]+)\/approve$/);
      if (method === 'POST' && approveMatch) {
        if (!['owner', 'admin', 'reviewer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role to approve proposals' : 'Rol insuficiente para aprobar propuestas' }, req);
        }
        const proposal = proposalsStore.get(approveMatch[1]);
        if (!proposal || proposal.orgId !== orgId) {
          return sendJson(res, 404, { error: 'Propuesta no encontrada' }, req);
        }
        if (!proposal.sastReport.passed) {
          return sendJson(res, 409, {
            status: 'blocked_security',
            error: activeLang === 'en'
              ? 'Blocked by Security Gate: fix SAST findings before applying.'
              : 'Bloqueado por Compuerta de Seguridad: corrige los hallazgos SAST antes de aplicar.',
          }, req);
        }
        proposal.status = 'approved';
        const branch = snapshotService.forkBranch({
          orgId,
          projectId: proposal.projectId,
          newBranchName: `ai-verified-${proposal.id.slice(0, 6)}`,
          actorId: userId,
        });
        return sendJson(res, 200, {
          status: 'approved',
          proposal,
          createdSnapshot: branch,
          prPreview: {
            branch: branch.branchName,
            target: 'main',
            proposalFingerprint: crypto.createHash('sha256').update(proposal.id).digest('hex'),
            branchProtectionActive: false,
            branchProtectionStatus: 'not_configured',
            productionReady: false,
            deploymentStatus: 'manual_external_review_required',
          },
        }, req);
      }

      // 5. Branching y Rollback Instantáneo ($0 Garantía de Regresión)
      const rollbackMatch = path.match(/^\/api\/projects\/([^/]+)\/rollback$/);
      if (method === 'POST' && rollbackMatch) {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role to rollback' : 'Rol insuficiente para ejecutar rollback' }, req);
        }
        let result;
        try {
          result = snapshotService.rollbackToSnapshot({
            orgId,
            projectId: rollbackMatch[1],
            targetSnapshotId: body.targetSnapshotId,
          });
        } catch (error) {
          if (error.statusCode === 404) return sendJson(res, 404, { error: 'Snapshot no encontrado' }, req);
          throw error;
        }
        creditLedger.recordUsage({
          orgId,
          projectId: rollbackMatch[1],
          featureName: 'AI Regression Rollback ($0 Guarantee)',
          tokensUsed: 6400,
          costUsd: 0,
          isRegressionWaiver: true,
        });
        return sendJson(res, 200, {
          ...result,
          credits: creditLedger.getSummary(orgId),
        }, req);
      }

      // 6. Gestión de Equipo y Roles RBAC
      const membersMatch = path.match(/^\/api\/projects\/([^/]+)\/members$/);
      if (membersMatch && method === 'GET') {
        const participants = await authTeamService.listProjectParticipants({
          orgId,
          projectId: membersMatch[1],
        });
        if (platformStore) {
          const projects = await platformStore.listProjects(orgId);
          const exists = membersMatch[1] === 'default-project' || projects.some((p) => p.id === membersMatch[1]);
          if (!exists) return sendJson(res, 404, { error: activeLang === 'en' ? 'Project not found' : 'Proyecto no encontrado' }, req);
        }
        return sendJson(res, 200, { participants }, req);
      }

      if (membersMatch && method === 'POST') {
        const added = await authTeamService.addProjectParticipant({
          orgId,
          projectId: membersMatch[1],
          actorUserId: userId,
          actorRole: orgRole,
          participantEmail: body.email,
          participantName: body.displayName,
          participantRole: body.role ?? 'developer',
          lang: activeLang,
        });
        return sendJson(res, 201, added, req);
      }

      // 7. Libro Mayor de Créditos
      if (method === 'GET' && path === '/api/credits') {
        return sendJson(res, 200, creditLedger.getSummary(orgId), req);
      }

      return sendJson(res, 404, { error: 'Ruta no encontrada' }, req);
    } catch (err) {
      const requestId = crypto.randomUUID();
      console.error(JSON.stringify({
        level: 'error',
        event: 'http_request_failed',
        requestId,
        statusCode: err.statusCode ?? 500,
        errorName: err.name,
        provider: err.provider ?? null,
        retryable: Boolean(err.retryable),
        message: err.message,
      }));
      return sendJson(res, err.statusCode ?? 500, { error: publicHttpError(err, lang), requestId }, req);
    }
  });

  server.databasePool = pool;
  return server;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  const databasePool = createDatabasePool();
  if (config.nodeEnv === 'production' && !databasePool) {
    throw new Error('DATABASE_URL es obligatorio cuando NODE_ENV=production.');
  }

  const server = createFullPlatformServer({ pool: databasePool });
  server.listen(PORT, () => {
    console.log(`Plataforma activa en http://localhost:${PORT} (persistencia: ${databasePool ? 'postgresql' : 'memoria'})`);
  });

  async function shutdown(signal) {
    console.log(`${signal}: cerrando plataforma...`);
    await new Promise((resolve) => server.close(resolve));
    await databasePool?.end();
  }

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      shutdown(signal).catch((error) => {
        console.error(JSON.stringify({ level: 'error', event: 'shutdown_failed', message: error.message }));
        process.exitCode = 1;
      });
    });
  }
}
