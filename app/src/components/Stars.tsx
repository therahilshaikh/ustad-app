import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme';

const GOLD = '#F9A825';

/** Read-only stars with optional count, e.g. 4.3 (12). */
export function Stars({ value, count, size = 18 }: { value?: number | null; count?: number | null; size?: number }) {
  const v = Number(value ?? 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <MaterialCommunityIcons key={i} size={size} color={GOLD}
          name={v >= i ? 'star' : v >= i - 0.5 ? 'star-half-full' : 'star-outline'} />
      ))}
      <Text style={{ color: colors.muted, marginLeft: 4 }}>
        {v > 0 ? v.toFixed(1) : '-'}{count != null ? ` (${count})` : ''}
      </Text>
    </View>
  );
}

/** Big tappable 1-5 star input. */
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => onChange(i)} hitSlop={6} accessibilityRole="button"
          accessibilityLabel={`${i}`} accessibilityState={{ selected: value === i }}>
          <MaterialCommunityIcons name={value >= i ? 'star' : 'star-outline'} size={48} color={GOLD} />
        </Pressable>
      ))}
    </View>
  );
}
