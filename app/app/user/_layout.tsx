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
    <WorkspaceGate need="customer">
      <Tabs screenOptions={{ ...tabBar, headerRight }}>
        <Tabs.Screen name="index" options={{ title: t('tab_home'), tabBarIcon: icon('home-outline'), headerShown: false }} />
        <Tabs.Screen name="bookings" options={{ title: t('my_bookings'), tabBarLabel: t('tab_bookings'), tabBarIcon: icon('clipboard-list-outline') }} />
        <Tabs.Screen name="account" options={{ title: t('tab_account'), tabBarIcon: icon('account-circle-outline'), headerShown: false }} />
        <Tabs.Screen name="address" options={{ href: null, title: t('addr_title'), headerShown: false, tabBarStyle: { display: 'none' } }} />
      </Tabs>
    </WorkspaceGate>
  );
}
