import React from 'react';
import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { t, useLang } from '../../src/lib/i18n';
import { headerRight } from '../../src/screens/Header';
import { tabBar } from '../../src/theme';
import { WorkspaceGate } from '../../src/screens/WorkspaceGate';

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const icon = (name: Icon) => {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <MaterialCommunityIcons name={name} color={color as string} size={size} />;
  }
  return TabIcon;
};

export default function Layout() {
  useLang();
  return (
    <WorkspaceGate need="worker">
      <Tabs screenOptions={{ ...tabBar, headerRight }}>
        <Tabs.Screen name="index" options={{ title: t('labour_title'), tabBarLabel: t('tab_jobs'), tabBarIcon: icon('briefcase-outline') }} />
        <Tabs.Screen name="account" options={{ title: t('tab_account'), tabBarIcon: icon('account-circle-outline'), headerShown: false }} />
        <Tabs.Screen name="register" options={{ href: null, title: t('register_title'), tabBarStyle: { display: 'none' } }} />
        <Tabs.Screen name="slots" options={{ href: null, title: t('slots_title') }} />
      </Tabs>
    </WorkspaceGate>
  );
}
