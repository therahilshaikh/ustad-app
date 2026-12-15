import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, HelperText, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { createBooking } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { DEPARTMENTS, SKILLS } from '../../src/lib/skills';
import { IconCard, BigButton, IconLine, Illustration } from '../../src/components';
import { SHIFTS, ymd } from '../../src/screens/presets';
import { useMyLocation } from '../../src/screens/useLocation';
import { colors } from '../../src/theme';

type Step = 'dept' | 'skill' | 'date' | 'shift' | 'loc' | 'confirm' | 'result';
const BACK: Partial<Record<Step, Step>> = { skill: 'dept', date: 'skill', shift: 'date', loc: 'shift', confirm: 'loc' };

function nextDays(n: number) {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
}

export default function Book() {
  useLang();
  const [step, setStep] = useState<Step>('dept');
  const [dept, setDept] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [shift, setShift] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const { loc, busy, error: locErr, fetchLoc } = useMyLocation();

  const skillObj = SKILLS.find((s) => s.code === skill);
  const days = nextDays(7);
  const prev = BACK[step];

  function reset() {
    setStep('dept'); setDept(null); setSkill(null); setDate(null); setShift(null); setNote(''); setResult(null); setErr(null);
  }

  async function confirm() {
    if (!skill || !date || shift == null || !loc) return;
    setSaving(true);
    setErr(null);
    try {
      const s = SHIFTS[shift];
      const b = await createBooking({
        skill, work_date: date, start: s.start, end: s.end,
        lat: loc.lat, lng: loc.lng, address: loc.address, note: note.trim() || null,
      });
      setResult(b);
      setStep('result');
    } catch {
      setErr('save_error');
    } finally {
      setSaving(false);
    }
  }

  function dayLabel(d: Date, i: number) {
    if (i === 0) return t('today');
    if (i === 1) return t('tomorrow');
    return `${t('wd_' + d.getDay())} ${d.getDate()}`;
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        {prev ? <Button icon="arrow-left" onPress={() => setStep(prev)}>{t('back')}</Button> : <View />}
        <Button icon="clipboard-list" onPress={() => router.push('/user/bookings')}>{t('my_bookings')}</Button>
      </View>

      {step === 'dept' && (
        <>
          <Text variant="headlineSmall" style={styles.center}>{t('which_work')}</Text>
          {DEPARTMENTS.map((d) => (
            <IconCard key={d.code} icon={d.icon} tint={d.tint} title={t('dept_' + d.code)}
              onPress={() => { setDept(d.code); setStep('skill'); }} />
          ))}
        </>
      )}

      {step === 'skill' && (
        <>
          <Text variant="headlineSmall" style={styles.center}>{t('which_worker')}</Text>
          {SKILLS.filter((s) => s.dept === dept).map((s) => (
            <IconCard key={s.code} icon={s.icon} tint={s.tint} title={t(s.code)}
              onPress={() => { setSkill(s.code); setStep('date'); }} />
          ))}
        </>
      )}

      {step === 'date' && (
        <>
          <IconLine icon="calendar-month-outline" variant="headlineSmall" color={colors.primary} center>{t('which_day')}</IconLine>
          <View style={styles.chips}>
            {days.map((d, i) => (
              <Chip key={i} icon={i === 0 ? 'calendar-today' : 'calendar-blank-outline'} style={styles.chip} textStyle={styles.chipText}
                onPress={() => { setDate(ymd(d)); setStep('shift'); }}>{dayLabel(d, i)}</Chip>
            ))}
          </View>
        </>
      )}

      {step === 'shift' && (
        <>
          <IconLine icon="clock-outline" variant="headlineSmall" color={colors.primary} center>{t('which_time')}</IconLine>
          {SHIFTS.map((s, i) => (
            <IconCard key={s.key} icon={s.icon} title={`${t(s.key)}  ${s.start}-${s.end}`}
              onPress={() => { setShift(i); setStep('loc'); }} />
          ))}
        </>
      )}

      {step === 'loc' && (
        <>
          <View style={styles.hero}>
            <MaterialCommunityIcons name="map-marker-radius" size={64} color={colors.primary} />
          </View>
          <Text variant="headlineSmall" style={styles.center}>{t('where')}</Text>
          <BigButton mode="outlined" icon="crosshairs-gps" loading={busy} onPress={fetchLoc}>{t('my_location')}</BigButton>
          {loc && (
            <IconLine icon="check-circle" color={colors.approved} center>
              {loc.address || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
            </IconLine>
          )}
          {locErr && <HelperText type="error">{t(locErr)}</HelperText>}
          <BigButton icon="arrow-right" disabled={!loc} onPress={() => setStep('confirm')}>{t('next')}</BigButton>
        </>
      )}

      {step === 'confirm' && shift != null && (
        <>
          <View style={styles.hero}>
            <View style={[styles.badge, { backgroundColor: (skillObj?.tint ?? colors.primary) + '22' }]}>
              <MaterialCommunityIcons name={skillObj?.icon ?? 'tools'} size={56} color={skillObj?.tint ?? colors.primary} />
            </View>
          </View>
          <Text variant="headlineSmall" style={styles.center}>{skill ? t(skill) : ''}</Text>
          <IconLine icon="calendar-month-outline" variant="titleMedium" center>{date}</IconLine>
          <IconLine icon={SHIFTS[shift].icon} variant="titleMedium" center>
            {`${t(SHIFTS[shift].key)} (${SHIFTS[shift].start}-${SHIFTS[shift].end})`}
          </IconLine>
          {!!loc?.address && <IconLine icon="map-marker-outline" center>{loc.address}</IconLine>}
          <TextInput mode="outlined" label={t('note')} left={<TextInput.Icon icon="note-text-outline" />} value={note} onChangeText={setNote} maxLength={200} />
          {err && <HelperText type="error">{t(err)}</HelperText>}
          <BigButton icon="check" loading={saving} disabled={saving} onPress={confirm}>{t('book_now')}</BigButton>
        </>
      )}

      {step === 'result' && result && (
        <>
          {result.status === 'no_match' ? (
            <>
              <View style={styles.hero}>
                <MaterialCommunityIcons name="account-search-outline" size={96} color={colors.rejected} />
              </View>
              <Text variant="headlineSmall" style={styles.center}>{t('no_match')}</Text>
              <Text style={styles.center}>{t('no_match_sub')}</Text>
            </>
          ) : (
            <>
              <View style={styles.hero}>
                <Illustration name="success" size={160} />
              </View>
              <Text variant="headlineSmall" style={styles.center}>{t('worker_found')}</Text>
              {!!result.labour_name && (
                <IconLine icon="account-hard-hat" variant="titleLarge" color={colors.primary} center>{result.labour_name}</IconLine>
              )}
              {result.distance_km != null && (
                <IconLine icon="map-marker-distance" center>{`${Number(result.distance_km).toFixed(1)} km`}</IconLine>
              )}
              <Text style={styles.center}>{t('wait_accept')}</Text>
            </>
          )}
          <BigButton icon="clipboard-list" onPress={() => router.push('/user/bookings')}>{t('my_bookings')}</BigButton>
          <BigButton mode="outlined" icon="plus" onPress={reset}>{t('new_booking')}</BigButton>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  center: { textAlign: 'center' },
  hero: { alignItems: 'center', marginVertical: 8 },
  badge: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  chip: { paddingVertical: 8, paddingHorizontal: 4 },
  chipText: { fontSize: 18 },
});
