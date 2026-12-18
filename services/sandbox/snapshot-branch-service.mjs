// services/sandbox/snapshot-branch-service.mjs
import crypto from 'node:crypto';

export class SnapshotBranchService {
  constructor() {
    this.snapshotsByProject = new Map();
  }

  seedInitialBranch(projectId, actorId = 'system', legacyActorId = null) {
    if (legacyActorId !== null) [projectId, actorId] = [actorId, legacyActorId];
    if (this.snapshotsByProject.has(projectId)) {
      return this.snapshotsByProject.get(projectId);
    }
    const base = [
      {
        id: crypto.randomUUID(),
        projectId,
        parentSnapshotId: null,
        branchName: 'main',
        versionLabel: 'v1.0',
        commitMessage: 'Initial baseline & RLS policies',
        storageRef: `snapshots/${projectId}/v1.0.tar.zst`,
        status: 'healthy',
        createdBy: actorId,
        createdAt: new Date().toISOString(),
      },
    ];
    this.snapshotsByProject.set(projectId, base);
    return base;
  }

  forkBranch({ projectId, sourceSnapshotId, newBranchName, actorId }) {
    const list = this.seedInitialBranch(projectId, actorId);
    const parent = list.find((s) => s.id === sourceSnapshotId) ?? list[list.length - 1];
    const forked = {
      id: crypto.randomUUID(),
      projectId,
      parentSnapshotId: parent.id,
      branchName: newBranchName,
      versionLabel: `${parent.versionLabel}-fork`,
      commitMessage: `Forked experimental branch from ${parent.versionLabel}`,
      storageRef: `snapshots/${projectId}/${newBranchName}-${Date.now()}.tar.zst`,
      status: 'healthy',
      createdBy: actorId,
      createdAt: new Date().toISOString(),
    };
    list.push(forked);
    return forked;
  }

  rollbackToSnapshot({ projectId, targetSnapshotId }) {
    const list = this.seedInitialBranch(projectId);
    const target = list.find((s) => s.id === targetSnapshotId) ?? list[0];
    if (!target) throw new Error('Snapshot no encontrado');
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

  listSnapshots(projectId) {
    return this.seedInitialBranch(projectId);
  }
}
