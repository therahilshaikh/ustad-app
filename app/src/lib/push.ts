import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { savePushToken } from './api';
import { canOpenNow } from './workspace';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Ask permission and save this device's Expo push token. Safe to call on every login. */
export async function registerPush() {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Ustad',
        importance: AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (data) await savePushToken(data);
  } catch (e) {
    console.warn('push', e);
  }
}

/** Push payloads are untrusted: open only in-app paths of a workspace this account has. */
async function open(resp: Notifications.NotificationResponse | null) {
  const url = resp?.notification.request.content.data?.url;
  if (typeof url !== 'string') return;
  router.push((await canOpenNow(url)) ? (url as any) : '/');
}

/** Route to the booking when a notification is tapped (also on cold start). Returns unsubscribe. */
export function listenPushTaps() {
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) => { open(r).catch(() => {}); });
  return () => sub.remove();
}
