import { useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { setMyRole } from '../src/lib/api';
import { useI18n } from '../src/lib/i18n';
import { IconCard } from '../src/components';
import { colors } from '../src/theme';

export default function Onboarding() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (role: 'labour' | 'user') => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await setMyRole(role);
      router.replace(role === 'labour' ? '/labour' : '/user');
    } catch {
      setErr(t('error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, padding: 24 }}>
      <Text variant="headlineMedium" style={{ color: colors.text, marginVertical: 24, textAlign: 'center' }}>
        {t('chooseRole')}
      </Text>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <IconCard icon="account-hard-hat" tint={colors.primary} size="large" title={t('roleLabour')} subtitle={t('roleLabourSub')}
          onPress={() => pick('labour')} style={{ paddingVertical: 40 }} />
        <IconCard icon="store" tint={colors.secondary} size="large" title={t('roleUser')} subtitle={t('roleUserSub')}
          onPress={() => pick('user')} style={{ paddingVertical: 40 }} />
        {busy ? <ActivityIndicator size="large" /> : null}
        {err ? <Text style={{ color: colors.rejected, fontSize: 18, textAlign: 'center' }}>{err}</Text> : null}
      </View>
    </SafeAreaView>
  );
}
