import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { completeSignInFromParams } from '../src/lib/auth';
import { useI18n } from '../src/lib/i18n';
import { colors } from '../src/theme';

// Deep link target for ustad://auth?... after Google login in the browser.
export default function AuthCallback() {
  const params = useLocalSearchParams<Record<string, string>>();
  const { t } = useI18n();
  const [err, setErr] = useState('');
  const started = useRef(false);

  useEffect(() => {
    // One-shot: the callback params are consumed once even if params/t identities change.
    if (started.current) return;
    started.current = true;
    const q: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => (q[k] = Array.isArray(v) ? v[0] : String(v ?? '')));
    completeSignInFromParams(q)
      .then(() => router.replace('/'))
      .catch((e: any) => setErr(`${t('error')}\n${e?.message ?? ''}`));
  }, [params, t]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background }}>
      {err ? (
        <>
          <Text style={{ color: colors.rejected, fontSize: 18, textAlign: 'center' }}>{err}</Text>
          <Button mode="contained" style={{ marginTop: 24 }} onPress={() => router.replace('/login')}>
            {t('back')}
          </Button>
        </>
      ) : (
        <ActivityIndicator size="large" />
      )}
    </View>
  );
}
