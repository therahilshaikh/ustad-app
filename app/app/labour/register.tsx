import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Checkbox, HelperText, IconButton, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { getMe, registerLabour } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SkillPicker, BigButton, IconLine, RadiusPicker } from '../../src/components';
import { useMyLocation } from '../../src/screens/useLocation';
import { colors } from '../../src/theme';

export default function Register() {
  useLang();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [exp, setExp] = useState(0);
  const [consent, setConsent] = useState(false);
  const [maxKm, setMaxKm] = useState(5);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { loc, busy, error: locErr, fetchLoc } = useMyLocation();

  useEffect(() => {
    getMe().then((m: any) => {
      if (m?.profile?.name) setName(m.profile.name);
      if (m?.profile?.phone) setPhone(m.profile.phone);
    }).catch(() => {});
  }, []);

  const phoneOk = /^[0-9]{10}$/.test(phone);
  const aadhaarOk = /^[0-9]{12}$/.test(aadhaar);
  const ok = !!name.trim() && phoneOk && aadhaarOk && skills.length > 0 && !!loc && consent && maxKm >= 1 && maxKm <= 50;

  async function submit() {
    if (!ok || !loc) return;
    setSaving(true);
    setErr(null);
    try {
      await registerLabour({
        name: name.trim(), phone, aadhaar, skills, experience: exp,
        lat: loc.lat, lng: loc.lng, address: loc.address,
        consent, max_travel_km: maxKm,
      });
      router.replace('/labour');
    } catch {
      setErr('save_error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <MaterialCommunityIcons name="card-account-details-outline" size={56} color={colors.primary} />
      </View>
      <TextInput mode="outlined" label={t('name')} left={<TextInput.Icon icon="account-outline" />} value={name} onChangeText={setName} />
      <TextInput mode="outlined" label={t('phone')} left={<TextInput.Icon icon="phone-outline" />} value={phone} keyboardType="phone-pad" maxLength={10}
        onChangeText={(v) => setPhone(v.replace(/[^0-9]/g, ''))} />
      <HelperText type="error" visible={phone.length > 0 && !phoneOk}>{t('phone_invalid')}</HelperText>
      <TextInput mode="outlined" label={t('aadhaar')} left={<TextInput.Icon icon="card-account-details-outline" />} value={aadhaar} keyboardType="number-pad" maxLength={12} secureTextEntry
        onChangeText={(v) => setAadhaar(v.replace(/[^0-9]/g, ''))} />
      <HelperText type={aadhaar.length > 0 && !aadhaarOk ? 'error' : 'info'} visible>
        {t(aadhaar.length > 0 && !aadhaarOk ? 'aadhaar_invalid' : 'aadhaar_note')}
      </HelperText>
      <Checkbox.Item
        label={t('aadhaar_consent')}
        status={consent ? 'checked' : 'unchecked'}
        onPress={() => setConsent(!consent)}
        position="leading"
        labelStyle={{ textAlign: 'left', fontSize: 18 }}
      />
      <HelperText type="error" visible={aadhaarOk && !consent}>{t('consent_needed')}</HelperText>

      <IconLine icon="tools" variant="titleMedium" color={colors.secondary}>{t('pick_skills')}</IconLine>
      <SkillPicker value={skills} onChange={setSkills} />

      <View style={{ marginTop: 16 }}>
        <IconLine icon="star-outline" variant="titleMedium" color={colors.secondary}>{t('experience')}</IconLine>
      </View>
      <View style={styles.stepper}>
        <IconButton icon="minus" mode="contained" onPress={() => setExp(Math.max(0, exp - 1))} />
        <Text variant="headlineMedium">{exp} {t('years')}</Text>
        <IconButton icon="plus" mode="contained" onPress={() => setExp(Math.min(50, exp + 1))} />
      </View>

      <IconLine icon="map-marker-radius" variant="titleMedium" color={colors.secondary}>{t('max_travel')}</IconLine>
      <RadiusPicker value={maxKm} onChange={setMaxKm} />

      <BigButton mode="outlined" icon="crosshairs-gps" loading={busy} onPress={fetchLoc}>{t('my_location')}</BigButton>
      {loc && (
        <IconLine icon="check-circle" color={colors.approved} center>
          {loc.address || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
        </IconLine>
      )}
      {locErr && <HelperText type="error">{t(locErr)}</HelperText>}

      {err && <HelperText type="error">{t(err)}</HelperText>}
      <BigButton icon="check" disabled={!ok || saving} loading={saving} onPress={submit}>{t('submit')}</BigButton>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 8 },
  hero: { alignItems: 'center', marginVertical: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginBottom: 12 },
});
