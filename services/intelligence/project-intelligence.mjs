import { buildProjectAstGraph } from '../ast/ast-graph-builder.mjs';

const TECH_RULES = [
  ['react', /from\s+['"]react['"]|<\w+[\s/>]/i],
  ['node', /from\s+['"]node:|require\s*\(/i],
  ['typescript', /:\s*(string|number|boolean)\b|interface\s+\w+/i],
  ['postgresql', /postgres|pg\b|CREATE TABLE/i],
  ['testing', /describe\s*\(|it\s*\(|test\s*\(/i],
  ['http-api', /http\.createServer|fetch\s*\(|router|\/api\//i],
];

const normalize = (value) => String(value ?? '').replace(/\\/g, '/').replace(/^\.\//, '');

export class ProjectIntelligenceService {
  scan({ files = [], goal = '' } = {}) {
    if (!Array.isArray(files) || files.length === 0) throw new Error('Se requiere al menos un archivo');
    const normalized = files.map((file) => ({ path: normalize(file.path), content: String(file.content ?? '') }));
    const rawGraph = buildProjectAstGraph(normalized);
    const graph = { ...rawGraph, edges: rawGraph.edges.map((edge) => {
      if (!edge.target.startsWith('.')) return edge;
      const parts = edge.source.split('/');
      parts.pop();
      for (const part of edge.target.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') parts.pop(); else parts.push(part);
      }
      return { ...edge, target: parts.join('/') };
    }) };
    const technologies = TECH_RULES.filter(([, rule]) => normalized.some((file) => rule.test(file.content))).map(([name]) => name);
    const testFiles = normalized.filter((file) => /(^|\/)(test|tests|spec)(\/|\.)|\.test\.|\.spec\./i.test(file.path)).map((file) => file.path);
    const highRiskFiles = graph.nodes.filter((node) => node.riskTag === 'high_complexity').map((node) => node.fullPath);
    const dependencyMap = Object.fromEntries(normalized.map((file) => [file.path, graph.edges.filter((edge) => edge.source === file.path).map((edge) => edge.target)]));
    return {
      summary: { goal: String(goal).slice(0, 1000), fileCount: normalized.length, technologies, testFileCount: testFiles.length, highRiskFileCount: highRiskFiles.length },
      graph,
      testFiles,
      highRiskFiles,
      dependencyMap,
      generatedAt: new Date().toISOString(),
    };
  }

  impact({ files = [], changedPaths = [], goal = '' } = {}) {
    const intelligence = this.scan({ files, goal });
    const changed = new Set(changedPaths.map(normalize));
    const impacted = new Set(changed);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const edge of intelligence.graph.edges) {
        if (impacted.has(normalize(edge.target)) && !impacted.has(edge.source)) { impacted.add(edge.source); expanded = true; }
      }
    }
    const impactedTests = intelligence.testFiles.filter((path) => impacted.has(path) || [...impacted].some((item) => path.toLowerCase().includes(item.split('/').pop().split('.')[0].toLowerCase())));
    return { ...intelligence, impact: { changedPaths: [...changed], impactedPaths: [...impacted], impactedTests, risk: impacted.size > 12 ? 'high' : impacted.size > 5 ? 'medium' : 'low', recommendedChecks: [...new Set(['unit', 'sast', ...(impactedTests.length ? ['integration'] : []), ...(intelligence.highRiskFiles.some((file) => impacted.has(file)) ? ['security-review'] : [])])] } };
  }
}
