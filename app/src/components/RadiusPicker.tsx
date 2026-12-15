import { useState } from 'react';
import { View } from 'react-native';
import { Chip, HelperText, TextInput } from 'react-native-paper';
import { useI18n } from '../lib/i18n';

export const RADIUS_CHIPS = [2, 5, 10, 15, 20];

/** Next bigger radius after `km` (chips first, then 50). null if already 50. */
export function nextRadius(km: number): number | null {
  const n = RADIUS_CHIPS.find((c) => c > km);
  if (n) return n;
  return km < 50 ? 50 : null;
}

/** Chips 2/5/10/15/20 km + "Apna" custom (1-50). */
export function RadiusPicker({ value, onChange }: { value: number; onChange: (km: number) => void }) {
  const { t } = useI18n();
  const [custom, setCustom] = useState(!RADIUS_CHIPS.includes(value));
  const [text, setText] = useState(RADIUS_CHIPS.includes(value) ? '' : String(value));
  const n = Number(text);
  const bad = custom && text.length > 0 && !(n >= 1 && n <= 50);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-start' }}>
        {RADIUS_CHIPS.map((km) => (
          <Chip key={km} icon="map-marker-radius" selected={!custom && value === km} showSelectedOverlay
            style={{ minHeight: 48, justifyContent: 'center' }} textStyle={{ fontSize: 16 }}
            onPress={() => { setCustom(false); onChange(km); }}>{`${km} km`}</Chip>
        ))}
        <Chip icon="pencil" selected={custom} showSelectedOverlay style={{ minHeight: 48, justifyContent: 'center' }} textStyle={{ fontSize: 16 }}
          onPress={() => setCustom(true)}>{t('radius_custom')}</Chip>
      </View>
      {custom && (
        <>
          <TextInput mode="outlined" keyboardType="number-pad" maxLength={2} label="km" value={text}
            left={<TextInput.Icon icon="map-marker-distance" />}
            onChangeText={(v) => {
              const d = v.replace(/[^0-9]/g, '');
              setText(d);
              const k = Number(d);
              if (k >= 1 && k <= 50) onChange(k);
            }} />
          <HelperText type="error" visible={bad}>{t('radius_range')}</HelperText>
        </>
      )}
    </View>
  );
}
