// services/sandbox/snapshot-branch-service.mjs
// Almacén en memoria con aislamiento por organización. La clave SIEMPRE incluye el
// orgId: un usuario de otra organización no puede leer ni modificar estos snapshots.
// Pendiente P1: persistir en la tabla sandbox_snapshots (RLS ya existe).
import crypto from 'node:crypto';

function requireId(value, name) {
  if (!value || typeof value !== 'string') throw new Error(`${name} es obligatorio`);
  return value;
}

export class SnapshotBranchService {
  constructor() {
    this.snapshotsByProject = new Map();
  }

  key(orgId, projectId) {
    return `${requireId(orgId, 'orgId')}:${requireId(projectId, 'projectId')}`;
  }

  seedInitialBranch(orgId, projectId, actorId = 'system') {
    const key = this.key(orgId, projectId);
    if (this.snapshotsByProject.has(key)) {
      return this.snapshotsByProject.get(key);
    }
    const base = [
      {
        id: crypto.randomUUID(),
        orgId,
        projectId,
        parentSnapshotId: null,
        branchName: 'main',
        versionLabel: 'v1.0',
        commitMessage: 'Initial baseline',
        storageRef: `snapshots/${orgId}/${projectId}/v1.0.tar.zst`,
        status: 'healthy',
        createdBy: actorId,
        createdAt: new Date().toISOString(),
      },
    ];
    this.snapshotsByProject.set(key, base);
    return base;
  }

  forkBranch({ orgId, projectId, sourceSnapshotId, newBranchName, actorId }) {
    const list = this.seedInitialBranch(orgId, projectId, actorId);
    const parent = list.find((s) => s.id === sourceSnapshotId) ?? list[list.length - 1];
    const forked = {
      id: crypto.randomUUID(),
      orgId,
      projectId,
      parentSnapshotId: parent.id,
      branchName: newBranchName,
      versionLabel: `${parent.versionLabel}-fork`,
      commitMessage: `Forked experimental branch from ${parent.versionLabel}`,
      storageRef: `snapshots/${orgId}/${projectId}/${newBranchName}-${Date.now()}.tar.zst`,
      status: 'healthy',
      createdBy: actorId,
      createdAt: new Date().toISOString(),
    };
    list.push(forked);
    return forked;
  }

  rollbackToSnapshot({ orgId, projectId, targetSnapshotId }) {
    const list = this.snapshotsByProject.get(this.key(orgId, projectId)) ?? [];
    const target = list.find((s) => s.id === targetSnapshotId);
    if (!target) {
      // No se inventa un snapshot de destino: el cliente debe indicar uno válido.
      const error = new Error('Snapshot no encontrado');
      error.statusCode = 404;
      throw error;
    }
    for (const snap of list) {
      if (snap.id !== target.id && snap.createdAt >= target.createdAt) {
        snap.status = 'reverted';
      }
    }
    target.status = 'healthy';
    return {
      restoredSnapshot: target,
      zeroCostWaiverApplied: true,
    };
  }

  listSnapshots(orgId, projectId) {
    return this.snapshotsByProject.get(this.key(orgId, projectId)) ?? [];
  }
}
