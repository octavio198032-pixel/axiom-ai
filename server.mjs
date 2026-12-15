// server.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { AuthTeamService, verifySessionToken } from './services/auth/auth-team-service.mjs';
import { buildProjectAstGraph } from './services/ast/ast-graph-builder.mjs';
import { SastScannerService } from './services/security/sast-scanner.mjs';
import { SnapshotBranchService } from './services/sandbox/snapshot-branch-service.mjs';
import { CreditLedgerService } from './services/governance/credit-ledger-service.mjs';

const PORT = Number(process.env.PORT ?? 3000);
const SESSION_SECRET = process.env.SESSION_SECRET ?? 'dev-session-secret-2026';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((v) => v.trim()).filter(Boolean);
if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('En producción SESSION_SECRET debe existir y tener al menos 32 caracteres.');
}

export function createFullPlatformServer({
  authTeamService = new AuthTeamService({ sessionSecret: SESSION_SECRET }),
  sastScanner = new SastScannerService(),
  snapshotService = new SnapshotBranchService(),
  creditLedger = new CreditLedgerService(),
} = {}) {
  const proposalsStore = new Map();

  function sendJson(res, statusCode, data, req = null) {
    const origin = req?.headers?.origin;
    const corsOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : null;
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-lang',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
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
        if (tooLarge) return;
        received += chunk.length;
        if (received > 5 * 1024 * 1024) {
          tooLarge = true;
          reject(Object.assign(new Error('Payload demasiado grande'), { statusCode: 413 }));
          req.destroy();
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

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return sendJson(res, 204, {}, req);

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;
    const method = req.method ?? 'GET';
    const lang = req.headers['x-lang'] === 'en' ? 'en' : 'es';

    try {
      if (method === 'GET' && path === '/health') {
        return sendJson(res, 200, { status: 'ok', lang, timestamp: new Date().toISOString() }, req);
      }

      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readJson(req) : {};
      const activeLang = body.lang === 'en' || body.lang === 'es' ? body.lang : lang;

      // 1. Endpoints Públicos de Acceso y Registro
      if (method === 'POST' && path === '/api/auth/register') {
        const session = await authTeamService.registerUser({
          email: body.email,
          password: body.password,
          displayName: body.displayName,
          // El registro público no puede escoger una organización existente.
          orgId: crypto.randomUUID(),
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

      // 2. Guarda de Sesión y Aislamiento Multi-Tenant
      const authHeader = req.headers.authorization ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const claims = token ? verifySessionToken(token, SESSION_SECRET) : null;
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
      const orgId = claims.orgId;
      const userId = claims.userId;
      const orgRole = claims.orgRole;

      if (!orgId) {
        return sendJson(res, 401, {
          error: activeLang === 'en' ? 'Missing organization or session token' : 'Falta organización o token de sesión',
        }, req);
      }

      // 3. Análisis de Código: Grafo AST + Escaneo SAST + Propuesta con Compuerta
      if (method === 'POST' && path === '/api/workspace/analyze') {
        if (!['owner', 'admin', 'developer'].includes(orgRole)) {
          return sendJson(res, 403, { error: activeLang === 'en' ? 'Insufficient role for code analysis' : 'Rol insuficiente para analizar código' }, req);
        }
        const files = Array.isArray(body.files) ? body.files : [];
        const projectId = body.projectId ?? crypto.randomUUID();
        const astGraph = buildProjectAstGraph(files);
        const sastReport = sastScanner.scanFiles(files, activeLang);
        const snapshots = snapshotService.seedInitialBranch(projectId, userId);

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
        if (!['owner', 'admin'].includes(orgRole)) {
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
        if (!proposal.rlsVerified) {
          return sendJson(res, 409, {
            status: 'blocked_rls',
            error: activeLang === 'en'
              ? 'Blocked: RLS verification is required before approval.'
              : 'Bloqueado: se requiere verificar RLS antes de aprobar.',
          }, req);
        }
        if (!proposal.smokePassed) {
          return sendJson(res, 409, {
            status: 'blocked_smoke',
            error: activeLang === 'en'
              ? 'Blocked: smoke tests must pass before approval.'
              : 'Bloqueado: las pruebas smoke deben aprobarse antes de continuar.',
          }, req);
        }
        proposal.status = 'approved';
        const branch = snapshotService.forkBranch({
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
        const result = snapshotService.rollbackToSnapshot({
          projectId: rollbackMatch[1],
          targetSnapshotId: body.targetSnapshotId,
        });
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
      return sendJson(res, err.statusCode ?? 400, { error: err.message }, req);
    }
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  const server = createFullPlatformServer();
  server.listen(PORT, () => {
    console.log(`Plataforma activa en http://localhost:${PORT}`);
  });
}
