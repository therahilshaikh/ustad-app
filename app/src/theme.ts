import { Platform } from 'react-native';
import { MD3LightTheme, configureFonts } from 'react-native-paper';

// Shift-board for bakeries: black ink on white, grey fills, one oven-orange accent for time-critical
// facts (shift start, live status). See DESIGN.md for the full contract.
export const colors = {
  primary: '#000000', // primary buttons, selected state
  onPrimary: '#FFFFFF',
  accent: '#C45100', // oven orange: shift time, live/needs-action markers only
  secondary: '#000000',
  tertiary: '#545454',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  card: '#F3F3F3', // flat grey fill
  selected: '#E8E8E8',
  border: '#E2E2E2',
  text: '#000000',
  muted: '#545454',
  pending: '#8A4B00',
  approved: '#1E7F3C',
  rejected: '#B3261E',
  error: '#B3261E',
};

/** 8px grid. `screen` is the horizontal page margin. */
export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 32, screen: 20 };

/** Minimum touch target and primary button height (dp). */
export const touch = { min: 48, primary: 56 };

/**
 * Noto Sans, embedded by the expo-font config plugin (app.config.ts) in dev/release builds.
 * Hindi glyphs fall back to the system Noto Sans Devanagari. Web and Expo Go use the system sans.
 */
export const fontFamily = Platform.select<string | undefined>({ android: 'NotoSans', ios: 'Noto Sans' });

/** Type scale: title 28 / section 20 / body 16 / label 14; weights 400/500/700 only. */
export const type = {
  title: { fontFamily, fontSize: 28, lineHeight: 36, fontWeight: '700' as const },
  section: { fontFamily, fontSize: 20, lineHeight: 28, fontWeight: '700' as const },
  body: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  bodyStrong: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '500' as const },
  label: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
};

const fonts = configureFonts({
  config: {
    bodyLarge: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '400' },
    bodyMedium: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '400' },
    bodySmall: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '400' },
    labelLarge: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '500' },
    labelMedium: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' },
    labelSmall: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' },
    titleSmall: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '500' },
    titleMedium: { fontFamily, fontSize: 18, lineHeight: 26, fontWeight: '500' },
    titleLarge: { fontFamily, fontSize: 20, lineHeight: 28, fontWeight: '700' },
    headlineSmall: { fontFamily, fontSize: 24, lineHeight: 32, fontWeight: '700' },
    headlineMedium: { fontFamily, fontSize: 28, lineHeight: 36, fontWeight: '700' },
    headlineLarge: { fontFamily, fontSize: 32, lineHeight: 40, fontWeight: '700' },
  },
});

const flat = { level0: 'transparent', level1: '#FFFFFF', level2: '#FFFFFF', level3: '#FFFFFF', level4: '#FFFFFF', level5: '#FFFFFF' };

export const theme = {
  ...MD3LightTheme,
  // Paper MD3 multiplies roundness (Card x3, Button x5); 4 keeps buttons at ~20 and cards at ~12.
  roundness: 4,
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
    error: colors.error,
    elevation: flat,
  },
};

/** Radius for buttons and grouped surfaces. Sheets use `radiusSheet`; pills use touch.min / 2. */
export const radius = 12;
export const radiusSheet = 20;

export const sticker = { small: 24, medium: 28, large: 32 };

/** Shared flat white stack header. */
export const stackHeader = {
  headerStyle: { backgroundColor: colors.background },
  headerShadowVisible: false,
  headerTintColor: colors.text,
  headerTitleStyle: { fontWeight: '700' as const, fontSize: 20 },
  contentStyle: { backgroundColor: colors.background },
};

/** Workspace bottom tabs (max three, see DESIGN.md). Labels always shown; 56dp bar plus bottom inset. */
export const tabBar = {
  headerStyle: stackHeader.headerStyle,
  headerShadowVisible: false,
  headerTintColor: colors.text,
  headerTitleStyle: stackHeader.headerTitleStyle,
  sceneStyle: { backgroundColor: colors.background },
  tabBarActiveTintColor: colors.text,
  tabBarInactiveTintColor: colors.muted,
  tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.card, minHeight: 56 },
  tabBarLabelStyle: { fontSize: 14, fontWeight: '500' as const },
  tabBarHideOnKeyboard: true,
  tabBarLabelPosition: 'below-icon' as const,
};
