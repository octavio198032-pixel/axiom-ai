// services/sandbox/snapshot-branch-service.mjs
import crypto from 'node:crypto';

export class SnapshotBranchService {
  constructor() { this.snapshotsByProject = new Map(); }
  key(orgId, projectId) { return `${orgId}:${projectId}`; }
  seedInitialBranch(orgId, projectId, actorId = 'system') {
    const key = this.key(orgId, projectId);
    if (this.snapshotsByProject.has(key)) return this.snapshotsByProject.get(key);
    const base = [{ id: crypto.randomUUID(), orgId, projectId, parentSnapshotId: null, branchName: 'main', versionLabel: 'v1.0', commitMessage: 'Initial baseline & RLS policies', storageRef: `snapshots/${projectId}/v1.0.tar.zst`, status: 'healthy', createdBy: actorId, createdAt: new Date().toISOString() }];
    this.snapshotsByProject.set(key, base);
    return base;
  }
  forkBranch({ orgId, projectId, sourceSnapshotId, newBranchName, actorId }) {
    const list = this.seedInitialBranch(orgId, projectId, actorId);
    const parent = list.find((s) => s.id === sourceSnapshotId) ?? list[list.length - 1];
    const forked = { id: crypto.randomUUID(), orgId, projectId, parentSnapshotId: parent.id, branchName: newBranchName, versionLabel: `${parent.versionLabel}-fork`, commitMessage: `Forked experimental branch from ${parent.versionLabel}`, storageRef: `snapshots/${projectId}/${newBranchName}-${Date.now()}.tar.zst`, status: 'healthy', createdBy: actorId, createdAt: new Date().toISOString() };
    list.push(forked); return forked;
  }
  rollbackToSnapshot({ orgId, projectId, targetSnapshotId }) {
    const list = this.snapshotsByProject.get(this.key(orgId, projectId));
    const target = list?.find((s) => s.id === targetSnapshotId);
    if (!target) throw Object.assign(new Error('Snapshot no encontrado'), { statusCode: 404 });
    for (const snap of list) if (snap.id !== target.id && snap.createdAt >= target.createdAt) snap.status = 'reverted';
    target.status = 'healthy'; return { restoredSnapshot: target, zeroCostWaiverApplied: true };
  }
  listSnapshots(orgId, projectId) { return this.snapshotsByProject.get(this.key(orgId, projectId)) ?? []; }
}
