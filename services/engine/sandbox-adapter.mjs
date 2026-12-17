export class SandboxAdapter {
  status() {
    return {
      mode: 'scaffold-only',
      configured: false,
      executionEnabled: false,
      reason: 'No existe un runner aislado integrado y verificado; los artefactos no se ejecutan.',
    };
  }

  async prepareWorkspace({ taskId, artifacts }) {
    if (!taskId || !Array.isArray(artifacts) || artifacts.length === 0) {
      throw new Error('Se requiere una tarea y al menos un artefacto para preparar el workspace.');
    }
    return {
      workspaceId: `prepared-${taskId}`,
      taskId,
      artifactCount: artifacts.length,
      state: 'prepared',
      executionStarted: false,
      notice: 'Solo se prepararon archivos lógicos; no se instalaron dependencias ni se ejecutó código.',
    };
  }
}
