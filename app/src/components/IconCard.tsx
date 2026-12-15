import { ReactNode } from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { Surface, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { IconName } from '../lib/skills';
import { colors, radius, sticker, touch } from '../theme';

type Props = {
  icon: IconName;
  tint?: string;
  title: string;
  subtitle?: string | null;
  onPress?: () => void;
  selected?: boolean;
  size?: 'small' | 'medium' | 'large';
  right?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function IconCard({ icon, tint = colors.primary, title, subtitle, onPress, selected, size = 'medium', right, children, style }: Props) {
  const iconSize = sticker[size];
  const circle = touch.min;
  const body = (
    <Surface
      elevation={0}
      style={[
        {
          borderRadius: radius,
          padding: 16,
          minHeight: touch.min + 16,
          marginVertical: 4,
          backgroundColor: selected ? colors.selected : colors.card,
          borderWidth: 2,
          borderColor: selected ? colors.primary : 'transparent',
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: circle, height: circle, borderRadius: circle / 2, marginRight: 16,
            backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name={icon} size={iconSize} color={tint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium" style={{ color: colors.text, fontWeight: '700' }}>{title}</Text>
          {subtitle ? <Text variant="bodyMedium" style={{ color: colors.muted }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </Surface>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }}
      android_ripple={{ color: colors.selected }}>{body}</Pressable>
  ) : body;
}
