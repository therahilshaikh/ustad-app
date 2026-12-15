import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Ustad',
  slug: 'ustad',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#E8730C',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    package: 'com.ustad.app',
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-web-browser',
    'expo-notifications',
    '@maplibre/maplibre-react-native',
    // Noto Sans embedded at build time (no runtime loading). Hindi glyphs fall back to the system's
    // Noto Sans Devanagari on Android. Expo Go / web lack these files and use the system sans.
    [
      'expo-font',
      {
        android: {
          fonts: [
            {
              fontFamily: 'NotoSans',
              fontDefinitions: [
                { path: './node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf', weight: 400 },
                { path: './node_modules/@expo-google-fonts/noto-sans/500Medium/NotoSans_500Medium.ttf', weight: 500 },
                { path: './node_modules/@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf', weight: 700 },
              ],
            },
          ],
        },
        ios: {
          fonts: [
            './node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf',
            './node_modules/@expo-google-fonts/noto-sans/500Medium/NotoSans_500Medium.ttf',
            './node_modules/@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf',
          ],
        },
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'Kaam ki jagah ke liye location chahiye.',
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          enableProguardInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          buildArchs: ['arm64-v8a'],
        },
      },
    ],
  ],
  scheme: 'ustad',
};

export default config;
