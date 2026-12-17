import test from 'node:test';
import assert from 'node:assert/strict';
import { createPythonWorkflowPlanner } from '../../services/analysis/python-workflow-planner.mjs';
import { createRustAnalysisClient } from '../../services/analysis/rust-engine-client.mjs';
import { mergeStaticAnalysisReports } from '../../services/analysis/hybrid-code-analysis.mjs';
import { PostgresPlatformStore } from '../../services/persistence/postgres-platform-store.mjs';

test('Python planner convierte su contrato snake_case al workflow interno', async (t) => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ tasks: [{ id: 'wf:architecture', title: 'Diseñar', skill: 'architecture-design', agent_id: 'solution-architect', depends_on: [], status: 'pending' }] }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const planner = createPythonWorkflowPlanner({ baseUrl: 'http://127.0.0.1:8010' });
  const tasks = await planner({ workflowId: 'wf', goal: 'Build a secure service', mode: 'supervised' });
  assert.equal(request.url, 'http://127.0.0.1:8010/v1/workflows/plan');
  assert.equal(request.body.workflow_id, 'wf');
  assert.deepEqual(tasks[0], { id: 'wf:architecture', workflowId: 'wf', title: 'Diseñar', skill: 'architecture-design', agentId: 'solution-architect', dependsOn: [], status: 'pending', attempts: 0, mode: 'supervised' });
});

test('Rust client permanece desactivado si no se configura un binario', () => {
  assert.equal(createRustAnalysisClient({ command: null }), null);
});

test('adaptador Rust invoca el binario de análisis sin ejecutar el código inspeccionado', { skip: !process.env.RUST_ENGINE_BIN }, async () => {
  const client = createRustAnalysisClient({ command: process.env.RUST_ENGINE_BIN });
  const report = await client([{ path: 'src/key.pem', content: '-----BEGIN PRIVATE KEY-----' }]);
  assert.equal(report.engine, 'axiom-rust-static-v1');
  assert.equal(report.passed, false);
  assert.equal(report.findings[0].rule, 'PRIVATE_KEY');
});

test('análisis híbrido normaliza y deduplica hallazgos de ambos motores', () => {
  const merged = mergeStaticAnalysisReports(
    { passed: true, score: 100, findings: [] },
    { passed: false, engine: 'axiom-rust-static-v1', findings: [{ severity: 'critical', rule: 'PRIVATE_KEY', file: 'src/key.pem', plain_summary: 'Key found' }] },
  );
  assert.equal(merged.passed, false);
  assert.equal(merged.findings[0].plainSummary, 'Key found');
  assert.equal(merged.findings[0].rule, 'PRIVATE_KEY');
  assert.deepEqual(merged.engines, ['javascript', 'axiom-rust-static-v1']);
});

test('PostgreSQL store conserva el orden de snapshots concurrentes por workflow', async () => {
  const store = new PostgresPlatformStore({});
  const observed = [];
  store.createOrUpdateWorkflow = async (snapshot) => {
    observed.push(snapshot.status);
    await new Promise((resolve) => setTimeout(resolve, 3));
    return snapshot;
  };
  const workflow = {
    id: 'wf-1', organizationId: 'org-1', status: 'draft', tasks: { list: () => [{ id: 'task-1', status: 'pending' }] },
    stateMachine: { state: 'draft', transitions: [] },
  };
  const first = store.save(workflow);
  workflow.status = 'executing';
  workflow.stateMachine.state = 'executing';
  const second = store.save(workflow);
  await Promise.all([first, second]);
  assert.deepEqual(observed, ['draft', 'executing']);
});
