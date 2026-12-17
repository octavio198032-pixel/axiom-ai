export function mergeStaticAnalysisReports(javascriptReport, rustReport) {
  const findings = new Map();
  for (const finding of [...(javascriptReport?.findings ?? []), ...(rustReport?.findings ?? [])]) {
    const normalized = {
      ...finding,
      plainSummary: finding.plainSummary ?? finding.plain_summary ?? 'Static analysis finding.',
    };
    findings.set(`${normalized.rule}:${normalized.file ?? ''}`, normalized);
  }
  const mergedFindings = [...findings.values()];
  const penalty = mergedFindings.reduce((total, finding) => total + (finding.severity === 'critical' ? 35 : finding.severity === 'high' ? 20 : 10), 0);
  return {
    passed: Boolean(javascriptReport?.passed) && Boolean(rustReport?.passed) && mergedFindings.length === 0,
    score: Math.min(Number(javascriptReport?.score ?? 100), Math.max(0, 100 - penalty)),
    findings: mergedFindings,
    engines: ['javascript', rustReport?.engine ?? 'rust'],
  };
}
