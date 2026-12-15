import { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { colors } from '../theme';
import { Illustration, IllustrationName } from './Illustration';

/** Empty state: small mark, one plain sentence, optional next action. */
export function Empty({ illustration = 'empty', text, action }: { illustration?: IllustrationName; text: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 20, gap: 16 }}>
      <Illustration name={illustration} size={64} />
      <Text variant="bodyLarge" style={{ color: colors.muted, textAlign: 'center', maxWidth: 320 }}>{text}</Text>
      {action}
    </View>
  );
}
