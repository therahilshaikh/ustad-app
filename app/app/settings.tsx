import { Linking, ScrollView, View } from 'react-native';
import { IconButton, List, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { signOut } from '../src/lib/auth';
import { useI18n } from '../src/lib/i18n';
import { SupportLinks } from '../src/components';
import { colors } from '../src/theme';
import { PRIVACY_URL, TERMS_URL } from '../src/screens/presets';


/** `embedded` renders as a workspace Account tab: no back arrow, tab bar owns the bottom inset. */
export default function SettingsScreen({ embedded = false }: { embedded?: boolean }) {
  const { t, lang, setLang } = useI18n();
  return (
    <SafeAreaView edges={embedded ? ['top'] : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: embedded ? 20 : 8, minHeight: 56 }}>
        {embedded ? null : <IconButton icon="arrow-left" size={28} accessibilityLabel={t('back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
        <Text variant="headlineSmall">{t('settings_title')}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 8 }}>
        <List.Item title={t('ws_switch')} left={(p) => <List.Icon {...p} icon="swap-horizontal" />}
          onPress={() => router.push('/onboarding')} />
        <List.Item title={t('language')} description={t('lang_toggle')} left={(p) => <List.Icon {...p} icon="translate" />}
          onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')} />
        <List.Item title={t('privacy')} left={(p) => <List.Icon {...p} icon="shield-account-outline" />}
          right={(p) => <List.Icon {...p} icon="open-in-new" />} onPress={() => Linking.openURL(PRIVACY_URL)} />
        <List.Item title={t('terms')} left={(p) => <List.Icon {...p} icon="file-document-outline" />}
          right={(p) => <List.Icon {...p} icon="open-in-new" />} onPress={() => Linking.openURL(TERMS_URL)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16 }}>
          <SupportLinks />
        </View>
        <List.Item title={t('logout')} left={(p) => <List.Icon {...p} icon="logout" color={colors.rejected} />}
          onPress={async () => { await signOut(); router.replace('/login'); }} />
      </ScrollView>
    </SafeAreaView>
  );
}
