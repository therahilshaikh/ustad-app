import { Button } from 'react-native-paper';
import { StyleProp, ViewStyle } from 'react-native';
import { colors, radius, touch } from '../theme';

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
      buttonColor={mode === 'contained' ? color ?? colors.primary : undefined}
      textColor={mode === 'contained' ? colors.onPrimary : color ?? colors.text}
      style={[
        { borderRadius: radius, marginVertical: 4, minHeight: touch.primary, justifyContent: 'center' },
        mode === 'outlined' && { borderColor: colors.border, borderWidth: 1 },
        style,
      ]}
      contentStyle={{ minHeight: touch.primary }}
      labelStyle={{ fontSize: 16, lineHeight: 24, fontWeight: '700' }}
      accessibilityRole="button"
    >
      {label}
    </Button>
  );
}
