import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskEngine, generateWebScaffold, validateGeneratedArtifacts } from '../../services/engine/task-engine.mjs';
import { SkillRegistry } from '../../services/engine/skill-registry.mjs';

test('SkillRegistry clasifica áreas de producto y marca habilidades como recomendaciones', () => {
  const result = new SkillRegistry().resolve({ prompt: 'Crear un ecommerce con pagos y base de datos', target: 'web' });
  assert.equal(result.domain, 'commerce');
  assert.ok(result.skills.some((skill) => skill.id === 'payments' && skill.approvalRequired));
  assert.ok(result.skills.every((skill) => skill.advisoryOnly));
  assert.deepEqual(result.approvalsRequired, ['payments', 'devops-deploy']);
});

test('TaskEngine exige identidad, límites de prompt y un target permitido', () => {
  const engine = new TaskEngine();
  assert.throws(() => engine.plan({ prompt: 'Crear una aplicación' }), /autenticado/);
  assert.throws(() => engine.plan({ orgId: 'org', userId: 'user', prompt: 'corto' }), /8 y 12000/);
  assert.throws(() => engine.plan({ orgId: 'org', userId: 'user', prompt: 'Crear aplicación web segura', target: 'commerce' }), /no está admitido/);
});

test('TaskEngine solo permite transiciones declaradas y mantiene aislamiento por tenant', () => {
  const engine = new TaskEngine();
  const task = engine.plan({ orgId: 'org-a', userId: 'user-a', projectId: 'project-a', prompt: 'Crear panel de inventario' });
  assert.equal(engine.get(task.id, 'org-b'), null);
  assert.throws(() => engine.transition(task.id, 'deployed', 'user-a'), /Transición no permitida/);
  assert.equal(engine.transition(task.id, 'generating', 'user-a').state, 'generating');
  assert.equal(engine.restore(engine.get(task.id, 'org-a')).state, 'generating');
});

test('generateWebScaffold serializa la instrucción como dato y no como expresión JSX', () => {
  const prompt = '</script> {globalThis.__AXIOM_PWNED__ = true} `; \"';
  const files = generateWebScaffold({ name: 'Panel seguro', prompt });
  const context = files.find((file) => file.path === 'src/generated-context.ts').content;
  const app = files.find((file) => file.path === 'src/App.tsx').content;
  assert.equal(context, `export const ORIGINAL_PROMPT = ${JSON.stringify(prompt)};\n`);
  assert.match(app, /\{ORIGINAL_PROMPT\}/);
  assert.doesNotMatch(app, /__AXIOM_PWNED__/);
  assert.ok(files.some((file) => file.path === 'src/main.tsx'));
  assert.ok(files.some((file) => file.path === 'src/vite-env.d.ts'));
  assert.ok(files.some((file) => file.path === 'vite.config.ts'));
});

test('generateWebScaffold escapa separadores Unicode dentro del literal de TypeScript', () => {
  const files = generateWebScaffold({ name: 'Unicode', prompt: 'Crear panel \u2028 seguro \u2029 ahora' });
  const context = files.find((file) => file.path === 'src/generated-context.ts').content;
  assert.match(context, /\\u2028/);
  assert.match(context, /\\u2029/);
  assert.doesNotMatch(context, /\u2028|\u2029/);
});

test('validateGeneratedArtifacts rechaza traversal, rutas duplicadas y archivos excesivos', () => {
  assert.throws(() => validateGeneratedArtifacts([{ path: '../outside', content: 'x' }]), /ruta/);
  assert.throws(() => validateGeneratedArtifacts([{ path: 'src/..\\secret', content: 'x' }]), /ruta/);
  assert.throws(() => validateGeneratedArtifacts([{ path: 'src/a.ts', content: 'a' }, { path: 'src/a.ts', content: 'b' }]), /duplicadas/);
  assert.throws(() => validateGeneratedArtifacts([{ path: 'src/large.ts', content: 'x'.repeat(70 * 1024) }]), /tamaño/);
  assert.throws(() => validateGeneratedArtifacts(Array.from({ length: 13 }, (_, i) => ({ path: `src/file-${i}.ts`, content: 'x' }))), /entre 1 y 12/);
  assert.throws(() => validateGeneratedArtifacts(Array.from({ length: 5 }, (_, i) => ({ path: `src/file-${i}.ts`, content: 'x'.repeat(60 * 1024) }))), /tamaño total/);
  assert.equal(validateGeneratedArtifacts([{ path: 'src/ok.ts', content: 'const ok = true;' }])[0].sha256.length, 64);
});
