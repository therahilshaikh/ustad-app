import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Avatar, Button, Card, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { getMe, getMyJobs, respondJob, completeJob } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, BigButton, Illustration, IconLine } from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

export default function LabourHome() {
  useLang();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const m: any = await getMe();
      setMe(m);
      if (m?.labour?.status === 'approved') setJobs(((await getMyJobs()) as any[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function act(id: any, fn: () => Promise<any>) {
    setBusyId(String(id));
    try { await fn(); await load(); } finally { setBusyId(null); }
  }

  if (loading && !me) return <ActivityIndicator style={{ marginTop: 64 }} size="large" />;
  if (me && !me.labour) return <Redirect href="/labour/register" />;

  const status = me?.labour?.status;
  if (status === 'pending' || status === 'rejected') {
    return (
      <View style={styles.center}>
        {status === 'pending'
          ? <Illustration name="waiting" size={160} />
          : <MaterialCommunityIcons name="close-circle" size={96} color={colors.rejected} />}
        <Text variant="headlineSmall" style={styles.centerText}>
          {t(status === 'pending' ? 'approval_pending' : 'approval_rejected')}
        </Text>
        <Text variant="bodyLarge" style={styles.centerText}>
          {t(status === 'pending' ? 'approval_pending_sub' : 'approval_rejected_sub')}
        </Text>
        <Button mode="outlined" icon="refresh" onPress={load} style={{ marginTop: 24 }}>{t('refresh')}</Button>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12 }}>
        <BigButton icon="calendar-clock" onPress={() => router.push('/labour/slots')}>{t('my_slots')}</BigButton>
      </View>
      <FlatList
        data={jobs}
        keyExtractor={(j) => String(j.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListEmptyComponent={loading ? undefined : <Empty illustration="empty" text={t('no_jobs')} />}
        contentContainerStyle={{ padding: 12, gap: 12 }}
        renderItem={({ item: j }) => {
          const skill = SKILLS.find((s) => s.code === j.skill);
          const tint = skill?.tint ?? colors.primary;
          const busy = busyId === String(j.id);
          return (
            <Card>
              <Card.Title
                title={skill ? t(skill.code) : j.skill}
                subtitle={`${j.work_date}   ${hm(j.start_time)}-${hm(j.end_time)}`}
                left={(p) => <Avatar.Icon {...p} icon={skill?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
                right={() => <StatusChip status={j.status} />}
              />
              <Card.Content>
                {!!j.address && <IconLine icon="map-marker-outline">{j.address}</IconLine>}
                {j.distance_km != null && <IconLine icon="map-marker-distance">{`${Number(j.distance_km).toFixed(1)} km`}</IconLine>}
                {!!j.note && <IconLine icon="note-text-outline">{j.note}</IconLine>}
              </Card.Content>
              <Card.Actions>
                {j.status === 'assigned' && (
                  <>
                    <Button icon="close" textColor={colors.rejected} disabled={busy} onPress={() => act(j.id, () => respondJob(j.id, false))}>{t('reject')}</Button>
                    <Button icon="check" mode="contained" loading={busy} disabled={busy} onPress={() => act(j.id, () => respondJob(j.id, true))}>{t('accept')}</Button>
                  </>
                )}
                {j.status === 'accepted' && (
                  <Button icon="flag-checkered" mode="contained" loading={busy} disabled={busy} onPress={() => act(j.id, () => completeJob(j.id))}>{t('done')}</Button>
                )}
              </Card.Actions>
            </Card>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center', marginTop: 8 },
});
