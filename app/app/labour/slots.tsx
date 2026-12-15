import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Chip, HelperText, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { getMySlots, setMySlots } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { BigButton } from '../../src/components';
import { SHIFTS, WEEKDAYS, hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

export default function Slots() {
  useLang();
  const [days, setDays] = useState<number[]>([]);
  const [shift, setShift] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    getMySlots().then((rows: any) => {
      if (rows?.length) {
        setDays([...new Set<number>(rows.map((r: any) => Number(r.weekday)))]);
        const i = SHIFTS.findIndex((s) => s.start === hm(rows[0].start_time) && s.end === hm(rows[0].end_time));
        if (i >= 0) setShift(i);
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const toggle = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      const s = SHIFTS[shift];
      await setMySlots([...days].sort().map((weekday) => ({ weekday, start_time: s.start, end_time: s.end })));
      router.back();
    } catch {
      setErr('save_error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 64 }} size="large" />;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.hero}>
        <MaterialCommunityIcons name="calendar-clock" size={56} color={colors.primary} />
      </View>
      <Text variant="titleMedium">{t('pick_days')}</Text>
      <View style={styles.row}>
        {WEEKDAYS.map((k, i) => (
          <Chip key={k} selected={days.includes(i)} showSelectedCheck onPress={() => toggle(i)} style={styles.chip}>{t(k)}</Chip>
        ))}
      </View>
      <Text variant="titleMedium" style={{ marginTop: 16 }}>{t('pick_shift')}</Text>
      <View style={styles.row}>
        {SHIFTS.map((s, i) => (
          <Chip key={s.key} icon={s.icon} selected={shift === i} onPress={() => setShift(i)} style={styles.chip}>
            {t(s.key)}
          </Chip>
        ))}
      </View>
      {err && <HelperText type="error">{t(err)}</HelperText>}
      <BigButton icon="content-save" disabled={!days.length || saving} loading={saving} onPress={save}>{t('save')}</BigButton>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 8 },
  hero: { alignItems: 'center', marginVertical: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 4 },
});
