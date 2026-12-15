import React from 'react';
import { Stack } from 'expo-router';
import { t, useLang } from '../../src/lib/i18n';
import { headerRight } from '../../src/screens/Header';
import { stackHeader } from '../../src/theme';

export default function Layout() {
  useLang();
  return (
    <Stack screenOptions={{ ...stackHeader, headerRight }}>
      <Stack.Screen name="index" options={{ title: t('book_title'), headerShown: false }} />
      <Stack.Screen name="address" options={{ title: t('addr_title'), headerShown: false }} />
      <Stack.Screen name="bookings" options={{ title: t('my_bookings') }} />
    </Stack>
  );
}
