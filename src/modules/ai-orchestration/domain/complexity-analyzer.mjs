const LANGUAGE_BY_EXTENSION = {
  js: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', java: 'java', go: 'go', rs: 'rust', sql: 'sql', json: 'json',
};

export function analyzeComplexity(files = []) {
  const safeFiles = Array.isArray(files) ? files : [];
  const text = safeFiles.map((file) => String(file?.content ?? '')).join('\n');
  const lines = text ? text.split(/\r?\n/).length : 0;
  const characters = text.length;
  const controlFlow = (text.match(/\b(if|else|for|while|switch|catch|try|async|await|recursive)\b/g) ?? []).length;
  const filesWithRisk = safeFiles.filter((file) => /password|secret|token|private.?key|credential/i.test(String(file?.content ?? ''))).length;
  const languages = [...new Set(safeFiles.map((file) => String(file?.path ?? '').split('.').pop().toLowerCase()).map((ext) => LANGUAGE_BY_EXTENSION[ext] ?? ext).filter(Boolean))];
  const score = Math.min(100, Math.round(characters / 500 + lines / 20 + controlFlow * 2 + filesWithRisk * 15 + Math.max(0, safeFiles.length - 3) * 5));
  const level = filesWithRisk > 0 || score >= 75 ? 'critical' : score >= 40 ? 'high' : score >= 15 ? 'medium' : 'simple';
  return { level, score, files: safeFiles.length, lines, characters, controlFlow, languages, risk: filesWithRisk > 0 ? 'sensitive' : 'normal' };
}
