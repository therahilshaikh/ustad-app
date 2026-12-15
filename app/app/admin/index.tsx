import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Avatar, Button, Card, SegmentedButtons } from 'react-native-paper';
import { useFocusEffect } from 'expo-router';
import { adminListLabour, adminSetLabourStatus, adminListBookings } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, IconLine } from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

type Tab = 'pending' | 'all' | 'bookings';

function skillText(codes: string[] | null | undefined) {
  return (codes ?? []).map((c) => {
    const s = SKILLS.find((x) => x.code === c);
    return s ? t(s.code) : c;
  }).join(', ');
}

export default function Admin() {
  useLang();
  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (which: Tab) => {
    setLoading(true);
    try {
      const r = which === 'bookings' ? await adminListBookings()
        : await adminListLabour(which === 'pending' ? 'pending' : undefined);
      setRows((r as any[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(tab); }, [load, tab]));

  async function setStatus(id: string, status: 'approved' | 'rejected') {
    setBusyId(id);
    try { await adminSetLabourStatus(id, status); await load(tab); } finally { setBusyId(null); }
  }

  function labourCard(l: any) {
    const id = String(l.user_id);
    const busy = busyId === id;
    const name = l.name ?? l.profiles?.name ?? l.profile?.name ?? '-';
    const phone = l.phone ?? l.profiles?.phone ?? l.profile?.phone ?? '-';
    return (
      <Card>
        <Card.Title
          title={name}
          subtitle={`${phone}   Aadhaar XXXX-XXXX-${l.aadhaar_last4 ?? '????'}`}
          left={(p) => <Avatar.Icon {...p} icon="account-hard-hat" color={colors.primary} style={{ backgroundColor: colors.primary + '22' }} />}
          right={() => <StatusChip status={l.status} />}
        />
        <Card.Content>
          <IconLine icon="tools">{skillText(l.skills)}</IconLine>
          <IconLine icon="star-outline">{`${l.experience_years ?? 0} ${t('years')}`}</IconLine>
          {!!l.address && <IconLine icon="map-marker-outline">{l.address}</IconLine>}
        </Card.Content>
        <Card.Actions>
          {l.status !== 'rejected' && (
            <Button icon="close" textColor={colors.rejected} disabled={busy} onPress={() => setStatus(id, 'rejected')}>{t('reject')}</Button>
          )}
          {l.status !== 'approved' && (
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
      <Card>
        <Card.Title
          title={s ? t(s.code) : b.skill}
          subtitle={`${b.work_date}   ${hm(b.start_time)}-${hm(b.end_time)}`}
          left={(p) => <Avatar.Icon {...p} icon={s?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
          right={() => <StatusChip status={b.status} />}
        />
        <Card.Content>
          {!!b.labour_name && <IconLine icon="account-hard-hat">{b.labour_name}</IconLine>}
          {!!b.address && <IconLine icon="map-marker-outline">{b.address}</IconLine>}
        </Card.Content>
      </Card>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <SegmentedButtons
        style={{ margin: 12 }}
        value={tab}
        onValueChange={(v) => { setRows([]); setTab(v as Tab); }}
        buttons={[
          { value: 'pending', label: t('tab_pending'), icon: 'clock-outline' },
          { value: 'all', label: t('tab_all'), icon: 'account-group' },
          { value: 'bookings', label: t('tab_bookings'), icon: 'clipboard-list-outline' },
        ]}
      />
      <FlatList
        data={rows}
        keyExtractor={(r) => String(tab === 'bookings' ? r.id : r.user_id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(tab)} />}
        ListEmptyComponent={loading ? undefined : <Empty illustration="empty" text={t('nothing_here')} />}
        contentContainerStyle={{ padding: 12, gap: 12 }}
        renderItem={({ item }) => (tab === 'bookings' ? bookingCard(item) : labourCard(item))}
      />
    </View>
  );
}
