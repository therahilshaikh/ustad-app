import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { signInWithGoogle } from '../src/lib/auth';
import { useI18n } from '../src/lib/i18n';
import { BigButton, Illustration } from '../src/components';
import { colors } from '../src/theme';
import { PRIVACY_URL, TERMS_URL } from '../src/screens/presets';

export default function Login() {
  const { t, lang, setLang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      if (await signInWithGoogle()) router.replace('/');
    } catch (e: any) {
      console.warn(e);
      // Keep the technical detail visible so a screenshot is enough to debug login
      const detail = [e?.code, e?.message].filter(Boolean).join(' - ');
      setErr(detail ? `${t('error')}\n${detail}` : t('error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, padding: 24 }}>
      <View style={{ alignItems: 'flex-end' }}>
        <Button mode="outlined" icon="translate" onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')} labelStyle={{ fontSize: 18 }}>
          {t('langToggle')}
        </Button>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Illustration name="welcome" size={180} />
        <Text variant="headlineMedium" style={{ color: colors.primary, marginTop: 8 }}>{t('appName')}</Text>
        <Text variant="titleLarge" style={{ color: colors.muted, marginTop: 8, textAlign: 'center' }}>
          {t('loginTagline')}
        </Text>
      </View>
      {err ? <Text style={{ color: colors.rejected, fontSize: 18, textAlign: 'center' }}>{err}</Text> : null}
      <BigButton label={t('loginGoogle')} icon="google" onPress={go} loading={busy} />
      <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8 }}>{t('legal_agree')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        <Button compact onPress={() => Linking.openURL(PRIVACY_URL)}>{t('privacy')}</Button>
        <Button compact onPress={() => Linking.openURL(TERMS_URL)}>{t('terms')}</Button>
      </View>
    </SafeAreaView>
  );
}
