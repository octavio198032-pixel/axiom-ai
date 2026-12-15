// services/ast/ast-graph-builder.mjs
export function buildProjectAstGraph(files = []) {
  const nodes = [];
  const edges = [];

  for (const file of files) {
    const content = String(file.content ?? '');
    const fnMatches = [...content.matchAll(/(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)/g)].map(
      (m) => m[1]
    );
    const importMatches = [...content.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    const lines = content.split('\n').length;
    const complexity = Math.min(20, 1 + (content.match(/\b(if|for|while|switch|catch|await)\b/g)?.length ?? 0));

    nodes.push({
      id: file.path,
      label: file.path.split('/').pop(),
      fullPath: file.path,
      functions: fnMatches,
      lines,
      complexity,
      riskTag: complexity > 10 ? 'high_complexity' : 'normal',
    });

    for (const target of importMatches) {
      edges.push({
        source: file.path,
        target,
        type: 'import_dependency',
      });
    }
  }

  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    nodes,
    edges,
  };
}
