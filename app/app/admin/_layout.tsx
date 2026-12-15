import React from 'react';
import { Stack } from 'expo-router';
import { t, useLang } from '../../src/lib/i18n';
import { headerRight } from '../../src/screens/Header';
import { stackHeader } from '../../src/theme';
import { WorkspaceGate } from '../../src/screens/WorkspaceGate';

export default function Layout() {
  useLang();
  return (
    <WorkspaceGate need="admin">
      <Stack screenOptions={{ ...stackHeader, headerRight }}>
        <Stack.Screen name="index" options={{ title: t('admin_title') }} />
      </Stack>
    </WorkspaceGate>
  );
}
