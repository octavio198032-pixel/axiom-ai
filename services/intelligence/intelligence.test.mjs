import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectIntelligenceService } from './project-intelligence.mjs';
import { TechnicalMemoryService } from './technical-memory.mjs';
import { VerificationEngine } from './verification-engine.mjs';
import { ModelScorecardService } from './model-scorecard.mjs';

const files = [
  { path: 'src/api.js', content: "import { db } from './db.js'; export function handler(){ return db.query('select 1'); }" },
  { path: 'src/db.js', content: "import pg from 'pg'; export function query(sql){ return sql; }" },
  { path: 'test/api.test.js', content: "test('api',()=>{});" },
  { path: 'package.json', content: '{"name":"demo"}' },
];

test('construye inteligencia del proyecto y calcula impacto transitivo', () => {
  const service = new ProjectIntelligenceService();
  const result = service.impact({ files, changedPaths: ['src/db.js'], goal: 'revisar persistencia' });
  assert.ok(result.summary.technologies.includes('postgresql'));
  assert.ok(result.impact.impactedPaths.includes('src/api.js'));
  assert.ok(result.impact.recommendedChecks.includes('unit'));
});

test('memoria técnica queda aislada por organización y permite búsqueda', () => {
  const memory = new TechnicalMemoryService();
  memory.add({ orgId: 'org-a', title: 'Decisión RLS', content: 'Cada tabla debe aislarse por organización', tags: ['seguridad'] });
  memory.add({ orgId: 'org-b', title: 'Otro proyecto', content: 'contenido privado' });
  assert.equal(memory.search({ orgId: 'org-a', query: 'RLS' }).length, 1);
  assert.equal(memory.search({ orgId: 'org-a', query: 'privado' }).length, 0);
});

test('verificador no aprueba sin evidencia de ejecución', () => {
  const result = new VerificationEngine().evaluate({ files, acceptance: ['login'] });
  assert.equal(result.decision, 'INCONCLUSIVE');
  assert.equal(result.passed, false);
  assert.equal(result.passed, false);
});

test('scorecard compara modelos por resultados reales', () => {
  const scorecard = new ModelScorecardService();
  scorecard.record({ orgId: 'org-a', model: 'fast', provider: 'x', success: false, testsPassed: 1, testsTotal: 2, costUsd: 0.01, regression: true });
  scorecard.record({ orgId: 'org-a', model: 'quality', provider: 'y', success: true, testsPassed: 2, testsTotal: 2, costUsd: 0.05 });
  assert.equal(scorecard.rank({ orgId: 'org-a' })[0].model, 'quality');
});
