import { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { IconName } from '../lib/skills';
import { colors } from '../theme';

type Props = {
  icon: IconName;
  children: ReactNode;
  color?: string;
  center?: boolean;
  variant?: 'bodyLarge' | 'bodyMedium' | 'titleMedium' | 'titleLarge' | 'headlineSmall';
};

/** A row of text with a leading icon; replaces inline emoji prefixes. */
export function IconLine({ icon, children, color = colors.muted, center, variant = 'bodyMedium' }: Props) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: center ? 'center' : 'flex-start' }}>
      <MaterialCommunityIcons name={icon} size={variant.startsWith('body') ? 18 : 24} color={color} />
      <Text variant={variant} style={{ flexShrink: 1 }}>{children}</Text>
    </View>
  );
}
