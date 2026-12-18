import crypto from 'node:crypto';

const SAFE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/;
const SECRET_PATTERNS = [
  { id: 'private-key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i, severity: 'critical' },
  { id: 'credential-assignment', regex: /(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"\s]{12,}['"]/i, severity: 'high' },
];

export class PreflightVerificationEngine {
  evaluate({ artifacts = [], target = 'web' } = {}) {
    const findings = [];
    const paths = new Set();
    if (!Array.isArray(artifacts) || artifacts.length === 0) findings.push({ id: 'empty-artifacts', severity: 'critical', message: 'No hay artefactos para verificar.' });
    for (const artifact of Array.isArray(artifacts) ? artifacts : []) {
      const path = String(artifact?.path ?? '');
      const content = typeof artifact?.content === 'string' ? artifact.content : '';
      if (!SAFE_PATH.test(path) || path.includes('\\')) findings.push({ id: 'unsafe-path', severity: 'critical', path, message: 'Ruta de artefacto no permitida.' });
      if (paths.has(path)) findings.push({ id: 'duplicate-path', severity: 'high', path, message: 'Ruta de artefacto duplicada.' });
      paths.add(path);
      if (content.length > 1_000_000) findings.push({ id: 'artifact-too-large', severity: 'high', path, message: 'Artefacto supera 1 MB.' });
      for (const pattern of SECRET_PATTERNS) if (pattern.regex.test(content)) findings.push({ id: pattern.id, severity: pattern.severity, path, message: 'Posible secreto incrustado; revisar antes de continuar.' });
    }
    const webTarget = ['web', 'commerce', 'booking', 'saas'].includes(target);
    if (webTarget) {
      const byPath = new Map((Array.isArray(artifacts) ? artifacts : []).map((artifact) => [artifact?.path, artifact?.content]));
      if (!byPath.has('package.json')) findings.push({ id: 'missing-package', severity: 'high', message: 'Falta package.json.' });
      else {
        try {
          const pkg = JSON.parse(byPath.get('package.json'));
          if (!pkg.scripts?.build) findings.push({ id: 'missing-build-script', severity: 'medium', path: 'package.json', message: 'No se declara script build.' });
          if (!pkg.dependencies?.react || !pkg.dependencies?.['react-dom']) findings.push({ id: 'missing-react-dependencies', severity: 'medium', path: 'package.json', message: 'Faltan dependencias React esperadas para este scaffold.' });
        } catch { findings.push({ id: 'invalid-package-json', severity: 'critical', path: 'package.json', message: 'package.json no contiene JSON válido.' }); }
      }
      if (!byPath.has('index.html')) findings.push({ id: 'missing-index', severity: 'high', message: 'Falta index.html.' });
      if (!['src/main.jsx', 'src/main.tsx', 'src/main.js', 'src/main.ts'].some((entry) => byPath.has(entry))) findings.push({ id: 'missing-entrypoint', severity: 'high', message: 'Falta el punto de entrada (src/main.jsx|tsx|js|ts).' });
      // Solo exige el plugin si el contenido realmente usa sintaxis JSX (un .jsx sin JSX no lo necesita).
      const usesJsx = [...byPath.entries()].some(([key, content]) => /^src\/.+\.(?:jsx|tsx)$/.test(key) && /(<[A-Za-z][\w.]*[\s/>]|<>|<\/>|\/\s*>)/.test(String(content ?? '')));
      const viteConfig = [...byPath.entries()].find(([key]) => /^vite\.config\.(?:js|mjs|ts)$/.test(key));
      if (usesJsx && !/@vitejs\/plugin-(?:react|react-swc)/.test(String(viteConfig?.[1] ?? ''))) findings.push({ id: 'missing-vite-react-config', severity: 'medium', path: 'vite.config.js', message: 'Sin vite.config con @vitejs/plugin-react, vite build no compila JSX/TSX.' });
    }
    const critical = findings.some((finding) => finding.severity === 'critical');
    const high = findings.some((finding) => finding.severity === 'high');
    const manifest = (Array.isArray(artifacts) ? artifacts : []).map((artifact) => ({ path: artifact.path, sha256: crypto.createHash('sha256').update(String(artifact.content ?? '')).digest('hex') }));
    return { status: findings.length === 0 ? 'preflight_passed' : critical || high ? 'blocked' : 'review_required', passed: findings.length === 0, findings, artifactCount: manifest.length, manifest, evidence: { pathsChecked: true, jsonChecked: true, secretPatternsChecked: true, buildExecuted: false, testsExecuted: false, sandboxExecution: false }, limitations: ['Evaluación estática y determinista.', 'No equivale a ejecutar build, tests ni análisis dinámico.', 'No habilita producción ni despliegue.'] };
  }
}
