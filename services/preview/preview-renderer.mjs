import crypto from 'node:crypto';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const find = (artifacts, path) => artifacts.find(item => item?.path === path && typeof item.content === 'string')?.content ?? '';

/** Produces a non-executable, sandboxed representation of the generated starter app. */
export class PreviewRenderer {
  render({ taskId, artifacts = [] }) {
    if (!Array.isArray(artifacts) || artifacts.length > 500) throw new Error('Artefactos de preview no válidos');
    const main = find(artifacts, 'src/main.jsx');
    const pkgRaw = find(artifacts, 'package.json');
    let projectName = 'AXIOM Preview';
    try { projectName = JSON.parse(pkgRaw).name || projectName; } catch {}
    const titleMatch = main.match(/<h1>\{\s*(["'])(.*?)\1\s*\}<\/h1>/s);
    const promptMatch = main.match(/<p>\{\s*(["'])(.*?)\1\s*\}<\/p>/s);
    const title = titleMatch?.[2] ?? projectName.replace(/-/g, ' ');
    const description = promptMatch?.[2] ?? 'Vista previa del proyecto generado por AXIOM AI.';
    const css = find(artifacts, 'src/style.css');
    const document = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; script-src 'none';"><title>${escapeHtml(title)}</title><style>${css.replace(/<\/style/gi, '<\\/style')}</style><style>body{padding:24px} .axiom-preview-note{position:fixed;bottom:10px;right:10px;font:11px system-ui;color:#64748b}</style></head><body><main><span class="eyebrow">GENERADO CON AXIOM AI</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p><button type="button" disabled>Vista previa estática</button></main><div class="axiom-preview-note">Preview seguro · sin JavaScript del proyecto</div></body></html>`;
    return { taskId, mode: 'static-safe-preview', interactive: false, hmr: false, executableProjectCode: false, generatedAt: new Date().toISOString(), contentHash: crypto.createHash('sha256').update(document).digest('hex'), html: document };
  }
}
