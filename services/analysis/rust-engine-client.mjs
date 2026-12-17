import { spawn } from 'node:child_process';

const MAX_FILES = 500;
const MAX_TOTAL_BYTES = 5 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 1024 * 1024;

export function createRustAnalysisClient({ command = process.env.RUST_ENGINE_BIN, timeoutMs = 5_000 } = {}) {
  if (!command) return null;
  return (files) => {
    if (!Array.isArray(files) || files.length > MAX_FILES) throw new Error('Rust analysis file-count limit exceeded.');
    const payload = JSON.stringify({ files });
    if (Buffer.byteLength(payload, 'utf8') > MAX_TOTAL_BYTES) throw new Error('Rust analysis request-size limit exceeded.');
    return new Promise((resolve, reject) => {
      const child = spawn(command, [], { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error); else resolve(value);
      };
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        finish(new Error('Rust analysis timed out.'));
      }, timeoutMs);
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
        if (Buffer.byteLength(stdout, 'utf8') > MAX_OUTPUT_BYTES) {
          child.kill('SIGKILL');
          finish(new Error('Rust analysis output limit exceeded.'));
        }
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8').slice(0, 4_096);
      });
      child.on('error', (error) => finish(error));
      child.on('close', (code) => {
        if (settled) return;
        if (code !== 0) return finish(new Error(`Rust analysis exited with code ${code}: ${stderr.slice(0, 500)}`));
        try {
          const report = JSON.parse(stdout);
          if (typeof report.passed !== 'boolean' || !Array.isArray(report.findings)) throw new Error('Invalid analysis response.');
          finish(null, report);
        } catch (error) {
          finish(new Error(`Invalid Rust analysis output: ${error.message}`));
        }
      });
      child.stdin.on('error', (error) => finish(error));
      child.stdin.end(payload);
    });
  };
}
