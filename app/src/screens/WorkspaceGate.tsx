import { ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { Redirect } from 'expo-router';
import { currentWorkspaces, has, type WorkspaceKey } from '../lib/workspace';

/**
 * Route guard for a workspace layout: renders children only if the server lists `need` for the
 * signed-in account; otherwise goes back to the entry screen. RPCs enforce the same rule server-side.
 */
export function WorkspaceGate({ need, children }: { need: WorkspaceKey; children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ok' | 'deny'>('loading');
  useEffect(() => {
    let alive = true;
    currentWorkspaces()
      .then((w) => alive && setState(has(w, need) ? 'ok' : 'deny'))
      .catch(() => alive && setState('deny'));
    return () => { alive = false; };
  }, [need]);
  if (state === 'deny') return <Redirect href="/" />;
  if (state === 'loading') {
    return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator size="large" /></View>;
  }
  return <>{children}</>;
}
