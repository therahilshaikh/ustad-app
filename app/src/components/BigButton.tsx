import { Button } from 'react-native-paper';
import { StyleProp, ViewStyle } from 'react-native';

type Props = {
  label?: string;
  children?: string;
  /** MaterialCommunityIcons name */
  icon?: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  mode?: 'contained' | 'outlined' | 'contained-tonal';
  color?: string;
  style?: StyleProp<ViewStyle>;
};

export function BigButton({ label: labelProp, children, icon, onPress, loading, disabled, mode = 'contained', color, style }: Props) {
  const label = labelProp ?? children ?? '';
  return (
    <Button
      mode={mode}
      icon={icon}
      onPress={onPress}
      loading={loading}
      disabled={disabled || loading}
      buttonColor={mode === 'contained' ? color : undefined}
      textColor={mode !== 'contained' ? color : undefined}
      style={[{ borderRadius: 20, marginVertical: 8 }, style]}
      contentStyle={{ paddingVertical: 14 }}
      labelStyle={{ fontSize: 22, fontWeight: '700' }}
    >
      {label}
    </Button>
  );
}
