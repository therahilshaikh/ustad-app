import React from 'react';
import { Appbar } from 'react-native-paper';
import { router } from 'expo-router';
import { t, useLang, setLang } from '../lib/i18n';
import { signOut } from '../lib/auth';

export function headerRight() {
  return <HeaderActions />;
}

function HeaderActions() {
  const lang = useLang();
  return (
    <>
      <Appbar.Action icon="translate" accessibilityLabel={t('lang_toggle')} onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')} />
      <Appbar.Action icon="cog-outline" accessibilityLabel={t('settings_title')} onPress={() => router.push('/settings')} />
      <Appbar.Action icon="logout" accessibilityLabel={t('logout')} onPress={async () => { await signOut(); router.replace('/login'); }} />
    </>
  );
}
