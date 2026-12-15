import { ReactNode } from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { Surface, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { IconName } from '../lib/skills';
import { colors, radius, sticker } from '../theme';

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
  const circle = Math.round(iconSize * 1.6);
  const body = (
    <Surface
      elevation={0}
      style={[
        {
          borderRadius: radius,
          padding: 16,
          marginVertical: 6,
          backgroundColor: selected ? colors.selected : colors.surface,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? colors.primary : colors.border,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: circle, height: circle, borderRadius: circle / 2, marginRight: 14,
            backgroundColor: tint + '22', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name={icon} size={iconSize} color={tint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="titleLarge" style={{ color: colors.text }}>{title}</Text>
          {subtitle ? <Text variant="bodyMedium" style={{ color: colors.muted }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </Surface>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}
