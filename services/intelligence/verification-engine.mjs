import { SastScannerService } from '../security/sast-scanner.mjs';
import { PreflightVerificationEngine } from '../verification/verification-engine.mjs';

export class VerificationEngine {
  constructor({ scanner = new SastScannerService(), preflight = new PreflightVerificationEngine(), now = () => new Date() } = {}) { this.scanner = scanner; this.preflight = preflight; this.now = now; }
  evaluate({ files = [], acceptance = [], executionEvidence = null, baseline = null } = {}) {
    const checks = [];
    const preflight = this.preflight.evaluate({ artifacts: files, target: 'web' });
    if (preflight.findings.length) checks.push({ id: 'preflight', passed: preflight.passed, findings: preflight.findings, manifest: preflight.manifest });
    const pathsSafe = files.every((file) => typeof file?.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !file.path.split('/').includes('..'));
    checks.push({ id: 'structure', passed: pathsSafe && files.length > 0, evidence: `${files.length} archivos con rutas relativas` });
    const security = this.scanner.scanFiles(files);
    checks.push({ id: 'sast', passed: security.passed, score: security.score, findings: security.findings });
    const hasManifest = files.some((file) => file.path === 'package.json');
    checks.push({ id: 'manifest', passed: hasManifest, evidence: hasManifest ? 'package.json presente' : 'Falta package.json' });
    const criteria = Array.isArray(acceptance) ? acceptance : [];
    const criteriaResults = criteria.map((item) => ({ criterion: String(item), passed: Boolean(executionEvidence?.acceptance?.[item]), evidence: executionEvidence?.acceptance?.[item] ?? null }));
    if (criteria.length) checks.push({ id: 'acceptance', passed: criteriaResults.every((item) => item.passed), results: criteriaResults });
    const runnerEvidence = executionEvidence?.source === 'axiom-sandbox-runner' && executionEvidence?.verified === true && typeof executionEvidence?.runId === 'string' && executionEvidence.runId.length > 0 ? executionEvidence : null;
    const executionPassed = Boolean(runnerEvidence?.build?.passed && runnerEvidence?.tests?.passed && runnerEvidence?.security?.passed);
    checks.push({ id: 'execution', passed: executionPassed, evidence: runnerEvidence ? 'Evidencia verificada por el runner aislado.' : 'No existe evidencia verificada emitida por el runner aislado.' });
    const staticPassed = checks.filter((check) => ['structure', 'sast', 'manifest'].includes(check.id)).every((check) => check.passed) && (!criteria.length || criteriaResults.every((item) => item.passed) || !executionEvidence);
    const passed = staticPassed && executionPassed && Boolean(runnerEvidence);
    const decision = !staticPassed ? 'rejected' : passed ? 'approved' : 'INCONCLUSIVE';
    return { passed, decision, checks, regression: baseline ? { compared: true, baselinePassed: Boolean(baseline.passed), currentPassed: passed } : { compared: false }, verifiedAt: this.now().toISOString(), rule: 'Nunca aprobar sin evidencia de build, tests y seguridad ejecutados' };
  }
}
