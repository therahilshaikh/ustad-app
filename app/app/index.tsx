import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { Redirect } from 'expo-router';
import { useSession, signOut } from '../src/lib/auth';
import { getMe, ApiError } from '../src/lib/api';
import { BigButton, Empty } from '../src/components';
import { useI18n } from '../src/lib/i18n';
import { registerPush } from '../src/lib/push';

type Target = '/login' | '/onboarding' | '/labour' | '/user' | '/admin';

export default function Index() {
  const { loading, signedIn } = useSession();
  const { t } = useI18n();
  const [target, setTarget] = useState<Target | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!signedIn) return setTarget('/login');
    setErr('');
    getMe()
      .then(({ profile }) => {
        const r = profile.role;
        registerPush();
        setTarget(r === 'labour' ? '/labour' : r === 'user' ? '/user' : r === 'admin' ? '/admin' : '/onboarding');
      })
      .catch((e: any) => {
        if (e instanceof ApiError && e.status === 401) signOut();
        // Show the real reason so a screenshot is enough to debug
        else setErr(e instanceof ApiError ? `${e.status || 'network'}: ${e.message}` : String(e?.message ?? e));
      });
  }, [loading, signedIn, attempt]);

  if (target) return <Redirect href={target} />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      {err ? (
        <>
          <Empty text={t('error')} />
          <Text style={{ textAlign: 'center', color: '#666', marginBottom: 16 }} selectable>{err}</Text>
          <BigButton label={t('retry')} icon="refresh" onPress={() => setAttempt(attempt + 1)} />
          <BigButton label={t('logout')} mode="outlined" onPress={signOut} />
        </>
      ) : (
        <ActivityIndicator size="large" />
      )}
    </View>
  );
}
