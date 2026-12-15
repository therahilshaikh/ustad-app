import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Avatar, Button, Card, HelperText, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  adminListLabour, adminSetLabourStatus, adminListBookings, getRates, adminSetRate, adminListFlagged, adminSetFlag,
  adminListReports, adminSetSetting, getSettings,
} from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, IconLine, Stars, ListRow, Panel, RowDivider, Section, Notice } from '../../src/components';
import type { IconName } from '../../src/lib/skills';
import { hm } from '../../src/screens/presets';
import { colors, space } from '../../src/theme';

type Tab = 'pending' | 'all' | 'bookings' | 'rates' | 'flagged' | 'reports' | 'settings';
// Daily work up top; configuration and moderation behind "More" instead of seven segmented buttons.
const PRIMARY: { tab: Tab; label: string; icon: IconName }[] = [
  { tab: 'pending', label: 'admin_review', icon: 'account-clock-outline' },
  { tab: 'bookings', label: 'tab_bookings', icon: 'clipboard-list-outline' },
  { tab: 'all', label: 'tab_all', icon: 'account-group-outline' },
];
const MORE: { tab: Tab; label: string; icon: IconName }[] = [
  { tab: 'flagged', label: 'tab_flagged', icon: 'flag-outline' },
  { tab: 'reports', label: 'tab_reports', icon: 'alert-octagon-outline' },
  { tab: 'rates', label: 'tab_rates', icon: 'cash' },
  { tab: 'settings', label: 'tab_settings', icon: 'cog-outline' },
];
const LABELS = Object.fromEntries([...PRIMARY, ...MORE].map((x) => [x.tab, x.label])) as Record<Tab, string>;
const SETTING_KEYS = [
  { key: 'support_phone', label: 'support_phone', icon: 'phone' },
  { key: 'support_whatsapp', label: 'support_whatsapp_no', icon: 'whatsapp' },
];

function skillText(codes: string[] | null | undefined) {
  return (codes ?? []).map((c) => {
    const s = SKILLS.find((x) => x.code === c);
    return s ? t(s.code) : c;
  }).join(', ');
}

export default function Admin() {
  useLang();
  const [tab, setTab] = useState<Tab | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [rateErr, setRateErr] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [setMsg, setSetMsg] = useState<string | null>(null);

  const load = useCallback(async (which: Tab | null) => {
    setLoading(true);
    setLoadErr(false);
    try {
      if (which === null) { setPendingCount(((await adminListLabour('pending')) as any[] ?? []).length); return; }
      if (which === 'settings') { setSettings(await getSettings()); setRows([]); return; }
      const r = which === 'bookings' ? await adminListBookings()
        : which === 'rates' ? await getRates()
        : which === 'flagged' ? await adminListFlagged()
        : which === 'reports' ? await adminListReports()
        : await adminListLabour(which === 'pending' ? 'pending' : undefined);
      setRows((r as any[]) ?? []);
    } catch {
      setLoadErr(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(tab); }, [load, tab]));

  async function setStatus(id: string, status: 'approved' | 'rejected') {
    setBusyId(id);
    try { await adminSetLabourStatus(id, status); await load(tab); } finally { setBusyId(null); }
  }

  async function clearFlag(id: string) {
    setBusyId(id);
    try { await adminSetFlag(id, false); await load(tab); } finally { setBusyId(null); }
  }

  function reportCard(r: any) {
    return (
      <Card mode="outlined">
        <Card.Title
          title={r.reason}
          subtitle={`${t('booking_no')} #${r.booking_id}   ${String(r.created_at ?? '').slice(0, 10)}`}
          left={(p) => <Avatar.Icon {...p} icon="flag-outline" color={colors.rejected} style={{ backgroundColor: colors.rejected + '22' }} />}
        />
        <Card.Content>
          <IconLine icon="account-outline">{String(r.reporter_id)}</IconLine>
          {!!r.against_id && <IconLine icon="account-alert-outline">{String(r.against_id)}</IconLine>}
        </Card.Content>
      </Card>
    );
  }

  async function saveSetting(key: string) {
    setBusyId(key); setSetMsg(null);
    try { await adminSetSetting(key, (settings[key] ?? '').trim()); setSetMsg('saved'); }
    catch { setSetMsg('save_error'); } finally { setBusyId(null); }
  }

  function labourCard(l: any) {
    const id = String(l.user_id);
    const busy = busyId === id;
    const name = l.name ?? l.profiles?.name ?? l.profile?.name ?? '-';
    const phone = l.phone ?? l.profiles?.phone ?? l.profile?.phone ?? '-';
    return (
      <Card mode="outlined">
        <Card.Title
          title={name}
          subtitle={`${phone}   Aadhaar XXXX-XXXX-${l.aadhaar_last4 ?? '????'}`}
          left={(p) => <Avatar.Icon {...p} icon="account-hard-hat" color={colors.primary} style={{ backgroundColor: colors.primary + '22' }} />}
          right={() => <StatusChip status={l.status} />}
        />
        <Card.Content>
          <IconLine icon="tools">{skillText(l.skills)}</IconLine>
          <IconLine icon="star-outline">{`${l.experience_years ?? 0} ${t('years')}`}</IconLine>
          <Stars value={l.rating_avg} count={l.rating_count ?? 0} />
          <IconLine icon="briefcase-check">{`${l.jobs_done ?? 0} ${t('jobs_done')}`}</IconLine>
          <IconLine icon="map-marker-radius">{`${l.max_travel_km ?? 5} km`}</IconLine>
          {(Number(l.no_show_count) > 0 || Number(l.cancel_count) > 0 || l.flagged) && (
            <IconLine icon="flag" color={l.flagged ? colors.rejected : colors.pending}>
              {`${l.flagged ? t('flagged') + '  ' : ''}${t('no_show_count')}: ${l.no_show_count ?? 0}  ${t('cancel_count')}: ${l.cancel_count ?? 0}`}
            </IconLine>
          )}
          {!!l.address && <IconLine icon="map-marker-outline">{l.address}</IconLine>}
        </Card.Content>
        <Card.Actions>
          {tab === 'flagged' && l.flagged && (
            <Button icon="flag-remove-outline" mode="outlined" loading={busy} disabled={busy} onPress={() => clearFlag(id)}>{t('clear_flag')}</Button>
          )}
          {tab !== 'flagged' && l.status !== 'rejected' && (
            <Button icon="close" textColor={colors.rejected} disabled={busy} onPress={() => setStatus(id, 'rejected')}>{t('reject')}</Button>
          )}
          {tab !== 'flagged' && l.status !== 'approved' && (
            <Button icon="check" mode="contained" loading={busy} disabled={busy} onPress={() => setStatus(id, 'approved')}>{t('approve')}</Button>
          )}
        </Card.Actions>
      </Card>
    );
  }

  function bookingCard(b: any) {
    const s = SKILLS.find((x) => x.code === b.skill);
    const tint = s?.tint ?? colors.primary;
    return (
      <Card mode="outlined">
        <Card.Title
          title={s ? t(s.code) : b.skill}
          subtitle={`${b.work_date}   ${hm(b.start_time)}-${hm(b.end_time)}`}
          left={(p) => <Avatar.Icon {...p} icon={s?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
          right={() => <StatusChip status={b.status} />}
        />
        <Card.Content>
          {!!b.labour_name && <IconLine icon="account-hard-hat">{b.labour_name}</IconLine>}
          {!!b.address && <IconLine icon="map-marker-outline">{b.address}</IconLine>}
          {b.labour_rating != null && !!b.labour_name && <Stars value={b.labour_rating} />}
          {b.est_amount != null && <IconLine icon="cash">{`Rs ${b.est_amount}`}</IconLine>}
          {!!b.cancel_reason && <IconLine icon="information-outline">{b.cancel_reason}</IconLine>}
        </Card.Content>
      </Card>
    );
  }

  async function saveRate(skill: string) {
    const v = Number(edit[skill]);
    if (!(v > 0)) return;
    setBusyId(skill);
    setRateErr(null);
    try { await adminSetRate(skill, v); setEdit({ ...edit, [skill]: '' }); await load('rates'); }
    catch { setRateErr(skill); } finally { setBusyId(null); }
  }

  function rateCard(r: any) {
    const s = SKILLS.find((x) => x.code === r.skill);
    const tint = s?.tint ?? colors.primary;
    const val = edit[r.skill] ?? '';
    return (
      <Card mode="outlined">
        <Card.Title
          title={s ? t(s.code) : r.skill}
          subtitle={`Rs ${r.hourly_rate} / ${t('hour')}`}
          left={(p) => <Avatar.Icon {...p} icon={s?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
        />
        <Card.Content style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput mode="outlined" dense keyboardType="number-pad" maxLength={5} style={{ flex: 1 }}
            label={t('new_rate')} value={val} left={<TextInput.Icon icon="cash" />}
            onChangeText={(v) => setEdit({ ...edit, [r.skill]: v.replace(/[^0-9]/g, '') })} />
          <Button mode="contained" icon="check" disabled={!(Number(val) > 0) || busyId === r.skill}
            loading={busyId === r.skill} onPress={() => saveRate(r.skill)}>{t('save')}</Button>
        </Card.Content>
        {rateErr === r.skill && <HelperText type="error">{t('error')}</HelperText>}
      </Card>
    );
  }

  function open(next: Tab | null) { setRows([]); setTab(next); }

  if (tab === null) {
    return (
      <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.background }}>
        <FlatList
          data={[]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(null)} />}
          contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.m, gap: space.l }}
          ListHeaderComponent={(
            <View style={{ gap: space.l }}>
              {loadErr && <Notice tone="error" text={t('error')} />}
              <Section>
                <Panel>
                  {PRIMARY.map((x, i) => (
                    <View key={x.tab}>
                      {i > 0 && <RowDivider />}
                      <ListRow icon={x.icon} title={t(x.label)} onPress={() => open(x.tab)}
                        value={x.tab === 'pending' && pendingCount != null ? `${pendingCount} ${t('waiting_count')}` : undefined} />
                    </View>
                  ))}
                </Panel>
              </Section>
              <Section title={t('admin_more')}>
                <Panel>
                  {MORE.map((x, i) => (
                    <View key={x.tab}>
                      {i > 0 && <RowDivider />}
                      <ListRow icon={x.icon} title={t(x.label)} onPress={() => open(x.tab)} />
                    </View>
                  ))}
                </Panel>
              </Section>
            </View>
          )}
        />
      </SafeAreaView>
    );
  }

  const back = (
    <View style={{ paddingHorizontal: space.screen, paddingTop: space.s }}>
      <ListRow icon="arrow-left" title={t('admin_back')} chevron={false} onPress={() => open(null)} />
      <Text variant="headlineMedium" accessibilityRole="header">{t(LABELS[tab])}</Text>
    </View>
  );

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.background }}>
      {back}
      {loadErr && <View style={{ paddingHorizontal: space.screen, paddingTop: space.s }}><Notice tone="error" text={t('error')} /></View>}
      {tab === 'settings' ? (
        <View style={{ padding: space.screen, gap: space.m }}>
          {SETTING_KEYS.map((k) => (
            <View key={k.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput mode="outlined" keyboardType="phone-pad" style={{ flex: 1 }} label={t(k.label)}
                left={<TextInput.Icon icon={k.icon} />} value={settings[k.key] ?? ''}
                onChangeText={(v) => setSettings({ ...settings, [k.key]: v.replace(/[^0-9+]/g, '') })} />
              <Button mode="contained" icon="check" loading={busyId === k.key} disabled={busyId === k.key}
                onPress={() => saveSetting(k.key)}>{t('save')}</Button>
            </View>
          ))}
          {setMsg && <Text style={{ color: setMsg === 'saved' ? colors.approved : colors.rejected }}>{t(setMsg)}</Text>}
        </View>
      ) : (
      <FlatList
        data={rows}
        keyExtractor={(r) => String(tab === 'bookings' || tab === 'reports' ? r.id : tab === 'rates' ? r.skill : r.user_id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(tab)} />}
        ListEmptyComponent={loading ? undefined : <Empty illustration="empty" text={t('nothing_here')} />}
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.m, gap: space.m }}
        renderItem={({ item }) => (tab === 'bookings' ? bookingCard(item) : tab === 'rates' ? rateCard(item)
          : tab === 'reports' ? reportCard(item) : labourCard(item))}
      />
      )}
    </SafeAreaView>
  );
}
