import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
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
  const [err, setErr] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!signedIn) return setTarget('/login');
    setErr(false);
    getMe()
      .then(({ profile }) => {
        const r = profile.role;
        registerPush();
        setTarget(r === 'labour' ? '/labour' : r === 'user' ? '/user' : r === 'admin' ? '/admin' : '/onboarding');
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) signOut();
        else setErr(true);
      });
  }, [loading, signedIn, attempt]);

  if (target) return <Redirect href={target} />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      {err ? (
        <>
          <Empty text={t('error')} />
          <BigButton label={t('retry')} icon="refresh" onPress={() => setAttempt(attempt + 1)} />
          <BigButton label={t('logout')} mode="outlined" onPress={signOut} />
        </>
      ) : (
        <ActivityIndicator size="large" />
      )}
    </View>
  );
}
