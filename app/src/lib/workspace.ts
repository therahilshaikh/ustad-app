import * as SecureStore from 'expo-secure-store';
import { getWorkspaces } from './api';
import { getUserId } from './auth';
import { canOpen, resolve, type Remembered, type WorkspaceKey, type Workspaces } from './workspaceCore';

export * from './workspaceCore';

const K_WS = 'ustad_workspace';
let cache: Workspaces | null = null;

/** Fresh list from the server (cached for guards until sign-out). */
export async function loadWorkspaces(): Promise<Workspaces> {
  cache = await getWorkspaces();
  return cache;
}
/** Cached list if it belongs to the signed-in account, else a fresh one. */
export async function currentWorkspaces(): Promise<Workspaces> {
  const id = await getUserId();
  if (cache && cache.user_id === id) return cache;
  return loadWorkspaces();
}

async function readRemembered(): Promise<Remembered | null> {
  try {
    const v = await SecureStore.getItemAsync(K_WS);
    return v ? (JSON.parse(v) as Remembered) : null;
  } catch {
    return null;
  }
}
export const rememberWorkspace = (w: Workspaces, key: WorkspaceKey) =>
  SecureStore.setItemAsync(K_WS, JSON.stringify({ user_id: w.user_id, key } satisfies Remembered));

/** Remembered workspace still valid for this account, else null. A stale entry is removed. */
export async function rememberedWorkspace(w: Workspaces): Promise<WorkspaceKey | null> {
  const r = await readRemembered();
  const key = resolve(w, r);
  if (r && !key) await SecureStore.deleteItemAsync(K_WS).catch(() => {});
  return key;
}

/** Called on sign-out so the next account starts from the picker. */
export async function clearWorkspace() {
  cache = null;
  await SecureStore.deleteItemAsync(K_WS).catch(() => {});
}

export async function canOpenNow(path: string): Promise<boolean> {
  try {
    return canOpen(path, await currentWorkspaces());
  } catch {
    return false;
  }
}
