import React from 'react';
import { Stack } from 'expo-router';
import { t, useLang } from '../../src/lib/i18n';
import { headerRight } from '../../src/screens/Header';
import { stackHeader } from '../../src/theme';

export default function Layout() {
  useLang();
  return (
    <Stack screenOptions={{ ...stackHeader, headerRight }}>
      <Stack.Screen name="index" options={{ title: t('labour_title') }} />
      <Stack.Screen name="register" options={{ title: t('register_title') }} />
      <Stack.Screen name="slots" options={{ title: t('slots_title') }} />
    </Stack>
  );
}
