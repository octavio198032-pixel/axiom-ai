import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskEngine, generateWebScaffold } from '../../services/engine/task-engine.mjs';
import { SkillRegistry } from '../../services/engine/skill-registry.mjs';

test('SkillRegistry detecta habilidades como recomendaciones y preserva aprobaciones requeridas', () => {
  const result = new SkillRegistry().resolve({ prompt: 'Crear un ecommerce con pagos y base de datos', target: 'web' });
  assert.equal(result.domain, 'commerce');
  assert.ok(result.skills.some((skill) => skill.id === 'payments'));
  assert.deepEqual(result.approvalsRequired, ['payments', 'devops-deploy']);
});

test('TaskEngine exige identidad, límites de prompt y un target permitido', () => {
  const engine = new TaskEngine();
  assert.throws(() => engine.plan({ prompt: 'Crear una aplicación' }), /autenticado/);
  assert.throws(() => engine.plan({ orgId: 'org', userId: 'user', prompt: 'corto' }), /8 y 12000/);
  assert.throws(() => engine.plan({ orgId: 'org', userId: 'user', prompt: 'Crear aplicación web segura', target: 'commerce' }), /no admitido/);
});

test('TaskEngine restaura una instantánea conservando tenant, estado y eventos', () => {
  const engine = new TaskEngine();
  const planned = engine.plan({ orgId: 'org-a', userId: 'user-a', projectId: 'project-a', prompt: 'Crear panel de inventario' });
  engine.transition(planned.id, 'generating', 'user-a');
  const snapshot = engine.get(planned.id, 'org-a');
  const restored = new TaskEngine();
  assert.equal(restored.restore(snapshot).state, 'generating');
  assert.equal(restored.get(planned.id, 'org-b'), null);
  assert.equal(restored.get(planned.id, 'org-a').events.length, 2);
});

test('generateWebScaffold representa el prompt como dato serializado y usa rutas relativas', () => {
  const prompt = '</script> {globalThis.__AXIOM_PWNED__ = true}';
  const files = generateWebScaffold({ name: 'Panel seguro', prompt });
  const app = files.find((file) => file.path === 'src/main.jsx').content;
  assert.ok(files.every((file) => !file.path.startsWith('/') && !file.path.split('/').includes('..')));
  assert.ok(app.includes(`{${JSON.stringify(prompt)}}`));
  assert.ok(files.some((file) => file.path === 'package.json'));
  assert.ok(files.some((file) => file.path === 'src/style.css'));
});

test('generateWebScaffold escapa separadores Unicode en el literal generado', () => {
  const files = generateWebScaffold({ name: 'Unicode', prompt: 'Crear panel \u2028 seguro \u2029 ahora' });
  const app = files.find((file) => file.path === 'src/main.jsx').content;
  assert.match(app, /\\u2028/);
  assert.match(app, /\\u2029/);
});
