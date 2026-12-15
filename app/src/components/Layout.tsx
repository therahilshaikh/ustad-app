import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { IconName } from '../lib/skills';
import { colors, radius, space, touch } from '../theme';

/** Page shell: white, safe-area aware, 20dp side margins. `footer` pins actions above the home indicator. */
export function Screen({ title, subtitle, children, footer, scroll = true, edges = ['top'], style }: {
  title?: string; subtitle?: string | null; children: ReactNode; footer?: ReactNode;
  scroll?: boolean; edges?: ('top' | 'bottom')[]; style?: StyleProp<ViewStyle>;
}) {
  const head = title ? (
    <View style={{ paddingTop: space.m, paddingBottom: space.s, gap: space.xs }}>
      <Text variant="headlineMedium" accessibilityRole="header">{title}</Text>
      {subtitle ? <Text variant="bodyLarge" style={{ color: colors.muted }}>{subtitle}</Text> : null}
    </View>
  ) : null;
  const pad = { paddingHorizontal: space.screen, paddingBottom: space.l, gap: space.m };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.background }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[pad, style]} keyboardShouldPersistTaps="handled">{head}{children}</ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, style]}>{head}{children}</View>
      )}
      {footer ? <BottomBar>{footer}</BottomBar> : null}
    </SafeAreaView>
  );
}

/** Sticky action area with a top hairline; holds one primary and at most one secondary action. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{
      paddingHorizontal: space.screen, paddingTop: space.s + space.xs, paddingBottom: Math.max(insets.bottom, space.m),
      borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: space.s,
    }}>
      {children}
    </View>
  );
}

/** Titled group. Use the title only when it tells the user something the rows do not. */
export function Section({ title, action, children, style }: {
  title?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: space.s }, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch.min }}>
          <Text variant="titleLarge" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</Text>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** One fact or one destination per row: leading icon, title, optional detail, trailing value or chevron. */
export function ListRow({ icon, title, detail, value, onPress, chevron = !!onPress, danger, accessibilityLabel }: {
  icon?: IconName; title: string; detail?: string | null; value?: ReactNode; onPress?: () => void;
  chevron?: boolean; danger?: boolean; accessibilityLabel?: string;
}) {
  const tint = danger ? colors.error : colors.text;
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: touch.min + space.s, paddingVertical: space.s, gap: space.m }}>
      {icon ? <MaterialCommunityIcons name={icon} size={24} color={tint} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyLarge" style={{ color: tint, fontWeight: '500' }}>{title}</Text>
        {detail ? <Text variant="bodySmall" style={{ color: colors.muted }}>{detail}</Text> : null}
      </View>
      {typeof value === 'string' ? <Text variant="bodyLarge" style={{ color: colors.muted }}>{value}</Text> : value}
      {chevron ? <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title}
      android_ripple={{ color: colors.selected }}>
      {body}
    </Pressable>
  );
}

/** Flat grey group for related rows or a summary. Not for every block on a screen. */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: space.m, paddingVertical: space.s }, style]}>{children}</View>;
}

/** Hairline between rows inside a Panel or list. */
export function RowDivider() {
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

/** Inline message with an icon. `tone` picks colour; `action` is an optional button. */
export function Notice({ tone = 'info', icon, text, action }: {
  tone?: 'info' | 'warning' | 'error' | 'success'; icon?: IconName; text: string; action?: ReactNode;
}) {
  const c = { info: colors.text, warning: colors.pending, error: colors.error, success: colors.approved }[tone];
  const i = icon ?? ({ info: 'information-outline', warning: 'clock-alert-outline', error: 'alert-circle-outline', success: 'check-circle-outline' } as const)[tone];
  return (
    <View accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={{ flexDirection: 'row', gap: space.s + space.xs, padding: space.m, borderRadius: radius, backgroundColor: colors.card, borderLeftWidth: 4, borderLeftColor: c }}>
      <MaterialCommunityIcons name={i} size={24} color={c} />
      <View style={{ flex: 1, gap: space.s }}>
        <Text variant="bodyLarge">{text}</Text>
        {action}
      </View>
    </View>
  );
}

/** The one emphasised fact on a screen, e.g. shift start. Accent colour is reserved for this. */
export function KeyFact({ label, value, icon }: { label: string; value: string; icon?: IconName }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="bodySmall" style={{ color: colors.muted }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        {icon ? <MaterialCommunityIcons name={icon} size={24} color={colors.accent} /> : null}
        <Text variant="headlineMedium" style={{ color: colors.accent, flexShrink: 1 }}>{value}</Text>
      </View>
    </View>
  );
}
