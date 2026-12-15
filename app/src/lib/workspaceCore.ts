/**
 * Pure workspace rules (no React Native imports, so `node --test` can run them).
 * Server truth comes from the my_workspaces RPC; see docs/workspace-contract.md.
 */
export type WorkspaceKey = 'customer' | 'worker' | 'admin';
export type WorkerStatus = 'not_registered' | 'pending' | 'approved' | 'rejected';
export interface WorkspaceEntry {
  key: WorkspaceKey;
  status: string;
  flagged?: boolean;
  can_receive_jobs?: boolean;
}
export interface Workspaces {
  user_id: string;
  workspaces: WorkspaceEntry[];
}
/** Last choice saved on the device, tied to the account that made it. */
export interface Remembered {
  user_id: string;
  key: WorkspaceKey;
}

export const HOME: Record<WorkspaceKey, string> = { customer: '/user', worker: '/labour', admin: '/admin' };

export const has = (w: Workspaces | null, key: WorkspaceKey) => !!w?.workspaces.some((x) => x.key === key);
export const workerStatus = (w: Workspaces | null): WorkerStatus =>
  (w?.workspaces.find((x) => x.key === 'worker')?.status as WorkerStatus) ?? 'not_registered';

/** Where a workspace opens: an unregistered worker goes to enrolment, not the job screens. */
export function homeFor(w: Workspaces, key: WorkspaceKey): string {
  if (key === 'worker' && workerStatus(w) === 'not_registered') return '/labour/register';
  return HOME[key];
}

/**
 * Remembered choice if it belongs to this account and is still allowed; otherwise null
 * (the caller shows the workspace picker).
 */
export function resolve(w: Workspaces, remembered: Remembered | null): WorkspaceKey | null {
  if (!remembered || remembered.user_id !== w.user_id) return null;
  if (!has(w, remembered.key)) return null;
  if (remembered.key === 'worker' && workerStatus(w) === 'not_registered') return null;
  return remembered.key;
}

/** Which workspace a route belongs to, or null for shared routes (settings, login, ...). */
export function workspaceOf(path: string): WorkspaceKey | null {
  const p = path.split(/[?#]/)[0];
  if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
  if (p === '/labour' || p.startsWith('/labour/')) return 'worker';
  if (p === '/user' || p.startsWith('/user/')) return 'customer';
  return null;
}

/** Client-side guard for links and push taps. The server still enforces every RPC. */
export function canOpen(path: string, w: Workspaces | null): boolean {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return false;
  const key = workspaceOf(path);
  if (!key) return true;
  return has(w, key);
}

/** Only these RPCs may be replayed after an ambiguous failure: they are reads or idempotent. */
export const SAFE_RPCS = new Set(['my_workspaces', 'ensure_profile', 'push_targets', 'my_jobs_summary']);
