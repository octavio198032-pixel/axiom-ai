export { SastScannerService } from '../../../services/security/sast-scanner.mjs';

export function canApplyProposal({ sastPassed, overrideSecurity = false } = {}) {
  return Boolean(sastPassed || overrideSecurity);
}
