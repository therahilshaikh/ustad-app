import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { colors } from '../theme';
import { Illustration, IllustrationName } from './Illustration';

export function Empty({ illustration = 'empty', text }: { illustration?: IllustrationName; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 40 }}>
      <Illustration name={illustration} size={120} />
      <Text variant="titleLarge" style={{ color: colors.muted, marginTop: 12, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}
