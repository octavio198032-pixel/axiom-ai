import crypto from 'node:crypto';
import { HttpError } from '../../src/shared/errors/http-error.mjs';
import { SkillRegistry } from './skill-registry.mjs';

const TRANSITIONS = Object.freeze({
  planned: ['generating', 'cancelled'],
  generating: ['generated', 'failed'],
  generated: ['validating', 'failed', 'cancelled'],
  validating: ['ready', 'needs_changes', 'failed'],
  needs_changes: ['generating', 'cancelled'],
  ready: ['awaiting_approval'],
  awaiting_approval: ['approved', 'cancelled'],
  approved: ['deploying'],
  deploying: ['deployed', 'failed'],
  deployed: [],
  failed: ['generating', 'cancelled'],
  cancelled: [],
});
const ALLOWED_TARGETS = new Set(['web', 'api', 'mobile', 'desktop']);
const MAX_ARTIFACTS = 12;
const MAX_FILE_BYTES = 64 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024;

function safeSlug(value) {
  return String(value || 'axiom-app').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '').slice(0, 48) || 'axiom-app';
}

function jsStringLiteral(value) {
  return JSON.stringify(String(value))
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function validateGeneratedArtifacts(artifacts) {
  if (!Array.isArray(artifacts) || artifacts.length < 1 || artifacts.length > MAX_ARTIFACTS) {
    throw new HttpError(422, `El scaffold debe contener entre 1 y ${MAX_ARTIFACTS} archivos.`);
  }
  const seen = new Set();
  let totalBytes = 0;
  return artifacts.map((artifact) => {
    const filePath = artifact?.path;
    if (typeof filePath !== 'string' || !filePath || filePath.length > 160
      || filePath.startsWith('/') || filePath.includes('\\') || /^[A-Za-z]:/.test(filePath)
      || filePath.split('/').some((segment) => !segment || segment === '.' || segment === '..')
      || !/^[a-zA-Z0-9._/-]+$/.test(filePath)) {
      throw new HttpError(422, 'El scaffold contiene una ruta de archivo no permitida.');
    }
    if (seen.has(filePath)) throw new HttpError(422, 'El scaffold contiene rutas duplicadas.');
    seen.add(filePath);
    if (typeof artifact.content !== 'string') throw new HttpError(422, 'El contenido del scaffold debe ser texto.');
    const bytes = Buffer.byteLength(artifact.content, 'utf8');
    if (bytes > MAX_FILE_BYTES) throw new HttpError(422, 'Un archivo generado supera el tamaño permitido.');
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BYTES) throw new HttpError(422, 'El scaffold supera el tamaño total permitido.');
    return { path: filePath, content: artifact.content, sha256: crypto.createHash('sha256').update(artifact.content).digest('hex') };
  });
}

export class TaskEngine {
  constructor({ registry = new SkillRegistry(), now = () => new Date() } = {}) {
    this.registry = registry;
    this.now = now;
    this.tasks = new Map();
  }

  plan({ orgId, userId, prompt, target = 'web', projectId = crypto.randomUUID() } = {}) {
    if (!orgId || !userId) throw new HttpError(401, 'Se requiere un contexto autenticado.');
    if (typeof prompt !== 'string' || prompt.trim().length < 8 || prompt.length > 12_000) {
      throw new HttpError(422, 'La instrucción debe tener entre 8 y 12000 caracteres.');
    }
    if (!ALLOWED_TARGETS.has(target)) throw new HttpError(422, 'El tipo de proyecto solicitado no está admitido.');
    if (typeof projectId !== 'string' || !projectId) throw new HttpError(422, 'Se requiere un proyecto válido.');
    const resolved = this.registry.resolve({ prompt, target });
    const timestamp = this.now().toISOString();
    const task = {
      id: crypto.randomUUID(), orgId, userId, projectId, prompt: prompt.trim(), target,
      domain: resolved.domain, skills: resolved.skills, approvalsRequired: resolved.approvalsRequired,
      state: 'planned', createdAt: timestamp, updatedAt: timestamp, artifacts: [], events: [],
    };
    this.tasks.set(task.id, task);
    this.event(task, 'planned', { skillCount: task.skills.length });
    return structuredClone(task);
  }

  restore(task) {
    if (!task?.id || !task.orgId || !Object.hasOwn(TRANSITIONS, task.state)) {
      throw new Error('El estado persistido de la tarea no es válido.');
    }
    this.tasks.set(task.id, structuredClone(task));
    return this.get(task.id, task.orgId);
  }

  transition(taskId, next, actorId) {
    const task = this.tasks.get(taskId);
    if (!task) throw new HttpError(404, 'Tarea no encontrada.');
    if (!TRANSITIONS[task.state]?.includes(next)) throw new HttpError(409, `Transición no permitida: ${task.state} -> ${next}.`);
    task.state = next;
    task.updatedAt = this.now().toISOString();
    this.event(task, next, { actorId });
    return structuredClone(task);
  }

  attachArtifacts(taskId, artifacts) {
    const task = this.tasks.get(taskId);
    if (!task) throw new HttpError(404, 'Tarea no encontrada.');
    if (task.state !== 'generating') throw new HttpError(409, 'La tarea no está en estado de generación.');
    task.artifacts = validateGeneratedArtifacts(artifacts);
    task.updatedAt = this.now().toISOString();
    this.event(task, 'artifacts.attached', { count: task.artifacts.length });
    return structuredClone(task);
  }

  event(task, type, metadata = {}) {
    task.events.push({ id: crypto.randomUUID(), type, at: this.now().toISOString(), metadata });
  }

  get(taskId, orgId) {
    const task = this.tasks.get(taskId);
    return task && task.orgId === orgId ? structuredClone(task) : null;
  }
}

export function generateWebScaffold({ name, prompt }) {
  if (typeof prompt !== 'string' || prompt.trim().length < 8 || prompt.length > 12_000) {
    throw new HttpError(422, 'La instrucción debe tener entre 8 y 12000 caracteres.');
  }
  const slug = safeSlug(name || prompt.trim().split(/\s+/).slice(0, 5).join('-'));
  const promptLiteral = jsStringLiteral(prompt.trim().slice(0, 2_000));
  const packageJson = {
    name: slug,
    private: true,
    version: '0.1.0',
    type: 'module',
    engines: { node: '>=20.19.0' },
    scripts: { dev: 'vite --host 127.0.0.1', build: 'tsc --noEmit && vite build', test: 'tsc --noEmit', preview: 'vite preview --host 127.0.0.1' },
    dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
    devDependencies: {
      '@types/react': '^19.3.4', '@types/react-dom': '^19.3.0',
      '@vitejs/plugin-react': '^6.3.1', typescript: '^7.0.2', vite: '^8.4.4',
    },
  };
  return [
    { path: 'package.json', content: `${JSON.stringify(packageJson, null, 2)}\n` },
    { path: 'index.html', content: '<!doctype html>\n<html lang="es"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><meta name="theme-color" content="#101827"/><title>AXIOM App</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n' },
    { path: 'vite.config.ts', content: "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({ plugins: [react()] });\n" },
    { path: 'tsconfig.json', content: `${JSON.stringify({ compilerOptions: { target: 'ES2022', useDefineForClassFields: true, lib: ['ES2022', 'DOM', 'DOM.Iterable'], allowImportingTsExtensions: true, module: 'ESNext', skipLibCheck: true, moduleResolution: 'Bundler', resolveJsonModule: true, isolatedModules: true, noEmit: true, jsx: 'react-jsx', strict: true, noUnusedLocals: true, noUnusedParameters: true, noFallthroughCasesInSwitch: true }, include: ['src'] }, null, 2)}\n` },
    { path: 'src/generated-context.ts', content: `export const ORIGINAL_PROMPT = ${promptLiteral};\n` },
    { path: 'src/App.tsx', content: "import { ORIGINAL_PROMPT } from './generated-context';\n\nexport function App() {\n  return (\n    <main className=\"shell\">\n      <section className=\"card\" aria-labelledby=\"title\">\n        <p className=\"eyebrow\">AXIOM · SCAFFOLD INICIAL</p>\n        <h1 id=\"title\">Tu proyecto empieza aquí</h1>\n        <p className=\"lead\">Este punto de partida está preparado para personalizarse.</p>\n        <details><summary>Instrucción original</summary><p className=\"request\">{ORIGINAL_PROMPT}</p></details>\n      </section>\n    </main>\n  );\n}\n" },
    { path: 'src/main.tsx', content: "import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport { App } from './App';\nimport './style.css';\n\ncreateRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);\n" },
    { path: 'src/vite-env.d.ts', content: '/// <reference types="vite/client" />\n' },
    { path: 'src/style.css', content: ':root{font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#e7edf5;background:#101827;font-synthesis:none;text-rendering:optimizeLegibility}*{box-sizing:border-box}body{margin:0;min-width:320px;min-height:100vh}.shell{min-height:100vh;display:grid;place-items:center;padding:24px}.card{width:min(760px,100%);padding:clamp(24px,6vw,56px);border:1px solid #344256;border-radius:24px;background:#182337;box-shadow:0 24px 80px #0005}.eyebrow{color:#75b7ff;font-size:.75rem;font-weight:700;letter-spacing:.14em}.card h1{font-size:clamp(2rem,6vw,4rem);line-height:1.05;margin:20px 0}.lead,.request{color:#b7c4d4;line-height:1.7}.card summary{cursor:pointer;font-weight:600}.request{white-space:pre-wrap;overflow-wrap:anywhere}\n' },
    { path: 'README.md', content: `# ${slug}\n\nScaffold React/TypeScript inicial generado por AXIOM.\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\nEste proyecto todavía requiere implementación funcional, pruebas de producto y una ejecución aislada antes de cualquier despliegue.\n` },
  ];
}
