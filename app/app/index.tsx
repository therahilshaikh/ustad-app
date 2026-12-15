import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { Redirect } from 'expo-router';
import { useSession, signOut } from '../src/lib/auth';
import { getMe, ApiError } from '../src/lib/api';
import { BigButton, Empty } from '../src/components';
import { useI18n } from '../src/lib/i18n';
import { registerPush } from '../src/lib/push';
import { homeFor, loadWorkspaces, rememberedWorkspace } from '../src/lib/workspace';

type Target = string;

export default function Index() {
  const { loading, signedIn } = useSession();
  const { t } = useI18n();
  const [target, setTarget] = useState<Target | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loading || !signedIn) return;
    let live = true;
    getMe()
      .then(async () => {
        registerPush();
        // Server decides what is allowed; the device only remembers the last valid choice.
        const w = await loadWorkspaces();
        const key = await rememberedWorkspace(w);
        if (live) setTarget(key ? homeFor(w, key) : '/onboarding');
      })
      .catch((e: any) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) signOut();
        // Show the real reason so a screenshot is enough to debug
        else setErr(e instanceof ApiError ? `${e.status || 'network'}: ${e.message}` : String(e?.message ?? e));
      });
    return () => { live = false; };
  }, [loading, signedIn, attempt]);

  if (!loading && !signedIn) return <Redirect href="/login" />;
  if (target) return <Redirect href={target as any} />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      {err ? (
        <>
          <Empty text={t('error')} />
          <Text style={{ textAlign: 'center', color: '#666', marginBottom: 16 }} selectable>{err}</Text>
          <BigButton label={t('retry')} icon="refresh" onPress={() => { setErr(''); setAttempt((a) => a + 1); }} />
          <BigButton label={t('logout')} mode="outlined" onPress={signOut} />
        </>
      ) : (
        <ActivityIndicator size="large" />
      )}
    </View>
  );
}
