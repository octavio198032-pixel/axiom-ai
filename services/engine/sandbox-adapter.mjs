import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { PreflightVerificationEngine } from '../verification/verification-engine.mjs';

const SAFE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/;
const MAX_FILES = 500;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_LOG_CHARS = 120_000;

function runProcess(command, args, { timeoutMs, maxOutput = MAX_LOG_CHARS } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '', timedOut = false, settled = false;
    const append = (current, chunk) => (current + chunk.toString('utf8')).slice(-maxOutput);
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', error => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}\n${error.message}`, timedOut }); });
    child.on('close', code => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); });
  });
}

/** Docker runner: closed by default; executes only in a network-isolated, resource-limited container. */
export class SandboxAdapter {
  constructor({ image = process.env.AXIOM_DOCKER_IMAGE || null, dockerBin = process.env.DOCKER_BIN || 'docker', timeoutMs = 180_000, memory = '768m', cpus = '1', pidsLimit = 128, executor = null, evidenceSecret = process.env.SESSION_SECRET || 'sandbox-evidence-development-secret' } = {}) {
    this.image = image;
    this.dockerBin = dockerBin;
    this.timeoutMs = Math.min(Math.max(Number(timeoutMs) || 180_000, 5_000), 600_000);
    this.memory = memory;
    this.cpus = cpus;
    this.pidsLimit = pidsLimit;
    this.executor = executor;
    this.evidenceSecret = evidenceSecret;
    this.preflight = new PreflightVerificationEngine();
  }
  status() {
    const validImage = typeof this.image === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/:@-]{2,200}$/.test(this.image);
    return { configured: !!(validImage || this.executor), mode: this.executor ? 'injected-test-executor' : validImage ? 'docker-isolated' : 'disabled', executionEnabled: !!(validImage || this.executor), network: 'none', resourceLimits: { memory: this.memory, cpus: this.cpus, pids: this.pidsLimit, timeoutMs: this.timeoutMs }, reason: validImage || this.executor ? 'Runner aislado configurado; requiere preflight aprobado.' : 'Configura AXIOM_DOCKER_IMAGE con una imagen local confiable. Sin runner, la ejecución permanece deshabilitada.' };
  }
  async createWorkspace({ taskId, artifacts }) {
    if (!Array.isArray(artifacts) || artifacts.length === 0) throw new Error('No hay artefactos para preparar');
    return { workspaceId: `ws-${taskId}`, taskId, artifactCount: artifacts.length, state: 'prepared', executionStarted: false, notice: 'Workspace lógico preparado. La ejecución requiere preflight y runner aislado.' };
  }
  createEvidence({ runId, taskId, target, manifest, result, securityPassed }) {
    const evidence = {
      source: 'axiom-sandbox-runner',
      verified: true,
      runId,
      taskId,
      target,
      manifest,
      build: { passed: result.buildExecuted === true && result.passed === true, executed: result.buildExecuted === true },
      tests: { passed: result.testsExecuted === true && result.passed === true, executed: result.testsExecuted === true },
      security: { passed: securityPassed === true, executed: true },
      exitCode: result.exitCode ?? null,
      timedOut: result.timedOut === true,
      completedAt: new Date().toISOString(),
    };
    const signature = crypto.createHmac('sha256', this.evidenceSecret).update(JSON.stringify(evidence)).digest('hex');
    return { ...evidence, signature };
  }

  verifyEvidence(evidence) {
    if (!evidence || evidence.source !== 'axiom-sandbox-runner' || evidence.verified !== true || typeof evidence.signature !== 'string') return false;
    const { signature, ...unsigned } = evidence;
    const expected = crypto.createHmac('sha256', this.evidenceSecret).update(JSON.stringify(unsigned)).digest('hex');
    return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  }

  async cleanupWorkspace(root) {
    try {
      await fs.rm(root, { recursive: true, force: true });
    } catch (error) {
      const cleanupArgs = ['run', '--rm', '--pull=never', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user', '0:0', '--mount', `type=bind,src=${root},dst=/workspace`, '--workdir', '/workspace', this.image, 'sh', '-lc', 'rm -rf /workspace/* /workspace/.[!.]* /workspace/..?*'];
      const cleanup = await runProcess(this.dockerBin, cleanupArgs, { timeoutMs: Math.min(this.timeoutMs, 30_000) });
      if (cleanup.code !== 0 || cleanup.timedOut) throw error;
      await fs.rm(root, { recursive: true, force: true });
    }
  }

  async execute({ taskId, artifacts, target = 'web' }) {
    const status = this.status();
    if (!status.executionEnabled) return { status: 'runner_unavailable', passed: false, buildExecuted: false, testsExecuted: false, reason: status.reason };
    if (!Array.isArray(artifacts) || artifacts.length === 0 || artifacts.length > MAX_FILES) throw new Error('Cantidad de artefactos no permitida');
    let total = 0;
    const seen = new Set();
    for (const item of artifacts) {
      const filePath = String(item?.path || '');
      if (!SAFE_PATH.test(filePath) || filePath.includes('\\') || seen.has(filePath) || typeof item.content !== 'string') throw new Error(`Artefacto inválido: ${filePath}`);
      seen.add(filePath); total += Buffer.byteLength(item.content, 'utf8');
      if (total > MAX_TOTAL_BYTES) throw new Error('El proyecto supera el límite de 20 MB');
    }
    if (target !== 'web' && target !== 'commerce' && target !== 'booking' && target !== 'saas') throw new Error('Target sin runner habilitado');
    const manifest = artifacts.map(a => ({ path: a.path, sha256: crypto.createHash('sha256').update(a.content).digest('hex') }));
    const preflight = this.preflight.evaluate({ artifacts, target });
    if (!preflight.passed) return { status: 'preflight_failed', passed: false, buildExecuted: false, testsExecuted: false, manifest, preflight, limits: status.resourceLimits, network: 'none' };
    const runId = crypto.randomUUID();
    if (this.executor) {
      const result = await this.executor({ taskId, artifacts, target, limits: status.resourceLimits, manifest });
      return { ...result, runId, manifest, limits: status.resourceLimits, network: 'none', executionEvidence: this.createEvidence({ runId, taskId, target, manifest, result, securityPassed: preflight.passed }) };
    }

    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'axiom-run-'));
    try {
      await fs.chmod(root, 0o777);
      for (const artifact of artifacts) {
        const destination = path.resolve(root, artifact.path);
        if (!destination.startsWith(`${root}${path.sep}`)) throw new Error('Ruta fuera del workspace');
        await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o777 });
        await fs.chmod(path.dirname(destination), 0o777).catch(() => {});
        await fs.writeFile(destination, artifact.content, { flag: 'wx', mode: 0o644 });
        await fs.chmod(destination, 0o644);
      }
      const pkgPath = path.join(root, 'package.json');
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
      if (!pkg.scripts?.build) throw new Error('package.json no declara script build');
      const hasTests = typeof pkg.scripts.test === 'string' && pkg.scripts.test.trim().length > 0;
      const script = `trap 'rm -rf node_modules' EXIT; npm install --offline --ignore-scripts --no-audit --no-fund && npm run build${hasTests ? ' && npm run test -- --run' : ''}`;
      const args = ['run', '--rm', '--pull=never', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit', String(this.pidsLimit), '--memory', this.memory, '--cpus', String(this.cpus), '--user', '10001:10001', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m', '--tmpfs', '/home/node:rw,noexec,nosuid,size=32m', '--mount', `type=bind,src=${root},dst=/workspace`, '--workdir', '/workspace', this.image, 'sh', '-lc', script];
      const result = await runProcess(this.dockerBin, args, { timeoutMs: this.timeoutMs });
      const passed = result.code === 0 && !result.timedOut;
      const output = { status: result.timedOut ? 'timed_out' : passed ? 'passed' : 'failed', passed, buildExecuted: true, testsExecuted: hasTests && !result.timedOut, exitCode: result.code, timedOut: result.timedOut, logs: `${result.stdout}\n${result.stderr}`.trim().slice(-MAX_LOG_CHARS), manifest, limits: status.resourceLimits, network: 'none', containerImage: this.image, runId };
      return { ...output, executionEvidence: this.createEvidence({ runId, taskId, target, manifest, result: output, securityPassed: preflight.passed }) };
    } finally {
      await this.cleanupWorkspace(root);
    }
  }
}
