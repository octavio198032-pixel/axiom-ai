import { buildProjectAstGraph } from '../../../services/ast/ast-graph-builder.mjs';
import { validateWorkspaceFiles } from '../../shared/validation/input.mjs';

export function analyzeWorkspace(files = []) {
  const validFiles = validateWorkspaceFiles(files);
  return {
    files: validFiles,
    astGraph: buildProjectAstGraph(validFiles),
  };
}
