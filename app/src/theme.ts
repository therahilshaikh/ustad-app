import { MD3LightTheme, configureFonts } from 'react-native-paper';

// Uber-like: white surfaces, near-black primary, one warm accent for small highlights only.
export const colors = {
  primary: '#111111', // buttons, selected state
  onPrimary: '#FFFFFF',
  accent: '#E8730C', // bakery orange: small highlights only
  secondary: '#111111',
  tertiary: '#545454',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  card: '#F6F6F6', // flat grey fill
  selected: '#EEEEEE',
  border: '#E5E5E5',
  text: '#111111',
  muted: '#6B6B6B',
  pending: '#B26A00',
  approved: '#1E7F3C',
  rejected: '#C62828',
};

export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 32 };

const fonts = configureFonts({
  config: {
    bodyLarge: { fontSize: 20, lineHeight: 28 },
    bodyMedium: { fontSize: 18, lineHeight: 26 },
    titleMedium: { fontSize: 20, lineHeight: 28, fontWeight: '600' },
    titleLarge: { fontSize: 24, lineHeight: 32, fontWeight: '700' },
    headlineSmall: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
    headlineMedium: { fontSize: 32, lineHeight: 40, fontWeight: '800' },
    labelLarge: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  },
});

const flat = { level0: 'transparent', level1: '#FFFFFF', level2: '#FFFFFF', level3: '#FFFFFF', level4: '#FFFFFF', level5: '#FFFFFF' };

export const theme = {
  ...MD3LightTheme,
  // Paper MD3 multiplies roundness (Card x3, Button x5), so 5 gives ~15px cards; see `radius` for explicit corners.
  roundness: 5,
  fonts,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primary,
    onPrimary: colors.onPrimary,
    primaryContainer: colors.selected,
    onPrimaryContainer: colors.text,
    secondary: colors.secondary,
    secondaryContainer: colors.selected,
    onSecondaryContainer: colors.text,
    tertiary: colors.tertiary,
    background: colors.background,
    surface: colors.surface,
    surfaceVariant: colors.card,
    onSurface: colors.text,
    onSurfaceVariant: colors.muted,
    onBackground: colors.text,
    outline: colors.border,
    outlineVariant: colors.border,
    error: colors.rejected,
    elevation: flat,
  },
};

/** Radius for sheets, big buttons and cards. */
export const radius = 16;

export const sticker = { small: 32, medium: 44, large: 52 };

/** Shared flat white stack header. */
export const stackHeader = {
  headerStyle: { backgroundColor: colors.background },
  headerShadowVisible: false,
  headerTintColor: colors.text,
  headerTitleStyle: { fontWeight: '700' as const, fontSize: 22 },
  contentStyle: { backgroundColor: colors.background },
};
