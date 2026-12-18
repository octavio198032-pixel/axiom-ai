/** Deterministic repair planning. It never edits or executes project code. */
export class RepairAdvisor {
  createPlan({ task, verification = task?.verification, execution = task?.execution } = {}) {
    if (!task?.id) throw new Error('Tarea requerida');
    const findings = [...(verification?.findings ?? [])];
    const items = findings.map((finding, index) => ({
      id: `repair-${index + 1}`,
      source: 'preflight',
      severity: finding.severity ?? 'warning',
      code: finding.code ?? 'verification_finding',
      message: String(finding.message ?? 'Hallazgo sin descripción').slice(0, 500),
      action: this.actionFor(finding),
      automaticEdit: false,
      requiresReview: true,
    }));
    if (execution && !execution.passed) items.push({ id: `repair-${items.length + 1}`, source: 'execution', severity: 'error', code: execution.status ?? 'execution_failed', message: String(execution.error ?? execution.logs ?? 'La ejecución no superó build/tests').slice(0, 500), action: 'Revisar logs y reproducir el fallo en el runner aislado; no aplicar cambios sin evidencia.', automaticEdit: false, requiresReview: true });
    return { taskId: task.id, status: items.length ? 'repair_plan_available' : 'no_repairs_suggested', generatedBy: 'deterministic-rules', items, codeModified: false, llmRepairConnected: false, rerunRequired: true, note: 'Este plan propone acciones; no modifica archivos ni afirma que los errores estén corregidos.' };
  }
  actionFor(finding) {
    const code = String(finding.code ?? '').toLowerCase();
    if (code.includes('secret')) return 'Eliminar el secreto del código y rotarlo si pudo haberse expuesto; usar variables de entorno o un gestor de secretos.';
    if (code.includes('path')) return 'Corregir la ruta para que permanezca dentro del workspace autorizado.';
    if (code.includes('package') || code.includes('manifest')) return 'Revisar package.json y declarar scripts/dependencias necesarios con versiones fijadas.';
    return 'Inspeccionar el archivo y la evidencia del hallazgo; aplicar un cambio mínimo y volver a ejecutar preflight, build y tests.';
  }
}
