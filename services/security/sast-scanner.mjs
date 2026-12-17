// services/security/sast-scanner.mjs
// Patrones de secretos. Importante: en un literal de regex NO se duplican las
// barras invertidas (\b / \s no coinciden con nada y desactivaban el escáner).
const SECRET_PATTERNS = [
  { name: 'STRIPE_LIVE_KEY', regex: /\bsk_live_[0-9a-zA-Z]{16,}\b/g },
  { name: 'AWS_ACCESS_KEY', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'GITHUB_TOKEN', regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { name: 'PRIVATE_KEY', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: 'GENERIC_SECRET', regex: /(?:api[_-]?key|secret|password|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"][^'"\s]{10,}['"]/gi },
];

function isUnsafePath(path = '') {
  const normalized = String(path).replace(/\\\\/g, '/');
  return normalized.startsWith('/') || normalized.split('/').some((part) => part === '..') || /^[A-Za-z]:/.test(normalized);
}

export class SastScannerService {
  scanFiles(files = [], lang = 'es') {
    const isEn = lang === 'en';
    const findings = [];
    const maxFiles = 5000;
    const maxFileBytes = 2 * 1024 * 1024;

    if (!Array.isArray(files) || files.length > maxFiles) {
      return { passed: false, score: 0, findings: [{
        severity: 'critical', rule: 'INPUT_LIMIT_EXCEEDED', file: null,
        plainSummary: isEn ? 'File count exceeds the scan limit.' : 'La cantidad de archivos supera el límite de análisis.',
      }] };
    }

    for (const file of files) {
      const filePath = String(file?.path ?? '');
      const content = String(file?.content ?? '');
      if (Buffer.byteLength(content, 'utf8') > maxFileBytes) {
        findings.push({
          severity: 'high', rule: 'FILE_SIZE_LIMIT', file: filePath,
          plainSummary: isEn ? 'File exceeds the 2 MiB scan limit.' : 'El archivo supera el límite de análisis de 2 MiB.',
        });
        continue;
      }
      if (!filePath || isUnsafePath(filePath)) {
        findings.push({
          severity: 'critical', rule: 'UNSAFE_FILE_PATH', file: filePath || null,
          plainSummary: isEn ? 'Absolute or directory-traversal file path rejected.' : 'Se rechazó una ruta absoluta o con salto de directorio.',
        });
      }

      for (const pattern of SECRET_PATTERNS) {
        pattern.regex.lastIndex = 0;
        if (pattern.regex.test(content)) {
          findings.push({
            severity: 'critical', rule: pattern.name, file: filePath,
            plainSummary: isEn
              ? `Potential exposed credential (${pattern.name}) detected. Rotate it and use a secret manager.`
              : `Posible credencial expuesta (\${pattern.name}). Rótala y utiliza un gestor de secretos.`,
          });
        }
      }
    }

    const score = Math.max(0, 100 - findings.reduce((sum, item) => sum + (item.severity === 'critical' ? 35 : item.severity === 'high' ? 20 : 10), 0));
    return { passed: findings.length === 0, score, findings };
  }
}
