import { ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { Redirect, router } from 'expo-router';
import { currentWorkspaces, has, type WorkspaceKey } from '../lib/workspace';
import { describeError } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { BigButton, Empty } from '../components';

/**
 * Route guard for a workspace layout: renders children only if the server lists `need` for the
 * signed-in account; otherwise goes back to the entry screen. RPCs enforce the same rule server-side.
 * If the list itself cannot be fetched the route stays closed and shows the failure, not a redirect.
 */
export function WorkspaceGate({ need, children }: { need: WorkspaceKey; children: ReactNode }) {
  const { t } = useI18n();
  const [state, setState] = useState<'loading' | 'ok' | 'deny'>('loading');
  const [err, setErr] = useState<ReturnType<typeof describeError> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    currentWorkspaces()
      .then((w) => alive && setState(has(w, need) ? 'ok' : 'deny'))
      .catch((e) => alive && setErr(describeError(e)));
    return () => { alive = false; };
  }, [need, attempt]);
  if (err) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Empty text={t(err.key)} />
        <Text style={{ textAlign: 'center', color: '#666', marginBottom: 16 }} selectable>{err.tag}</Text>
        <BigButton label={t('retry')} icon="refresh" onPress={() => { setErr(null); setAttempt((a) => a + 1); }} />
        <BigButton label={t('admin_back')} mode="outlined" onPress={() => router.replace('/')} />
      </View>
    );
  }
  if (state === 'deny') return <Redirect href="/" />;
  if (state === 'loading') {
    return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator size="large" /></View>;
  }
  return <>{children}</>;
}
