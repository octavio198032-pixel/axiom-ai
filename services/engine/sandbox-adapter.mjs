/** Safe boundary: this adapter does not execute arbitrary commands. Production runner must be an isolated container/microVM service. */
export class SandboxAdapter {
  constructor({runnerUrl=process.env.AXIOM_SANDBOX_RUNNER_URL||null}={}) { this.runnerUrl=runnerUrl; }
  status() { return {configured:!!this.runnerUrl,mode:this.runnerUrl?'remote-isolated-runner':'scaffold-only',executionEnabled:false,reason:this.runnerUrl?'Runner integration contract pending':'No isolated runner configured; no generated code will be executed'}; }
  async createWorkspace({taskId,artifacts}) {
    if (!Array.isArray(artifacts) || artifacts.length===0) throw new Error('No hay artefactos para preparar');
    return {workspaceId:`ws-${taskId}`,taskId,artifactCount:artifacts.length,state:'prepared',executionStarted:false,notice:'Archivos preparados. La ejecución requiere integrar un runner aislado con límites de CPU, memoria, red, disco y tiempo.'};
  }
}
