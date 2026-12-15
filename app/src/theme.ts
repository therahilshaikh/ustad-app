import { MD3LightTheme, configureFonts } from 'react-native-paper';

export const colors = {
  primary: '#E8730C', // crust orange
  secondary: '#8D5524', // brown
  tertiary: '#D81B60', // berry
  background: '#FFF8EE', // cream
  surface: '#FFFFFF',
  card: '#FFEFD6',
  selected: '#FFD8B0',
  text: '#3E2723',
  muted: '#7A5C4F',
  pending: '#F9A825',
  approved: '#2E7D32',
  rejected: '#C62828',
};

const fonts = configureFonts({
  config: {
    bodyLarge: { fontSize: 20, lineHeight: 28 },
    bodyMedium: { fontSize: 18, lineHeight: 26 },
    titleLarge: { fontSize: 26, lineHeight: 34, fontWeight: '700' },
    headlineMedium: { fontSize: 32, lineHeight: 40, fontWeight: '800' },
    labelLarge: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  },
});

export const theme = {
  ...MD3LightTheme,
  roundness: 6,
  fonts,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primary,
    onPrimary: '#FFFFFF',
    primaryContainer: colors.selected,
    secondary: colors.secondary,
    tertiary: colors.tertiary,
    background: colors.background,
    surface: colors.surface,
    surfaceVariant: colors.card,
    onSurface: colors.text,
    onBackground: colors.text,
    error: colors.rejected,
  },
};

export const sticker = { small: 32, medium: 44, large: 52 };
