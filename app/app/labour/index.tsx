import React, { useCallback, useState } from 'react';
import { FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Avatar, Button, Card, HelperText, Switch, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import {
  getMe, getMyJobs, respondJob, completeJob, setOnline, startJob, getJobsSummary, setMaxTravel, JobsSummary,
  labourCancel, rateOwner, getMyOwnerRatedIds, reportIssue,
} from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, BigButton, Illustration, IconLine, Stars, RadiusPicker, CancelSheet, RatingSheet, ReportSheet, SupportLinks, LABOUR_CANCEL_REASONS } from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

export default function LabourHome() {
  useLang();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [summary, setSummary] = useState<JobsSummary | null>(null);
  const [online, setOnlineState] = useState(true);
  const [otp, setOtp] = useState<Record<string, string>>({});
  const [otpErr, setOtpErr] = useState<string | null>(null);
  const [editKm, setEditKm] = useState(false);
  const [km, setKm] = useState(5);
  const [kmErr, setKmErr] = useState(false);
  const [rated, setRated] = useState<number[]>([]);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [rateId, setRateId] = useState<number | null>(null);
  const [reportId, setReportId] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ id: number; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const m: any = await getMe();
      setMe(m);
      if (m?.labour) {
        setOnlineState(m.labour.is_online !== false);
        setKm(m.labour.max_travel_km ?? 5);
      }
      if (m?.labour?.status === 'approved') {
        const [j, sm, r] = await Promise.all([
          getMyJobs(), getJobsSummary().catch(() => null), getMyOwnerRatedIds().catch(() => [] as number[]),
        ]);
        setJobs((j as any[]) ?? []);
        setSummary(sm);
        setRated(r);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function act(id: any, fn: () => Promise<any>) {
    setBusyId(String(id));
    try { await fn(); await load(); } finally { setBusyId(null); }
  }

  async function toggleOnline(v: boolean) {
    setOnlineState(v);
    try { await setOnline(v); } catch { setOnlineState(!v); }
  }

  async function saveKm() {
    setKmErr(false);
    try { await setMaxTravel(km); setEditKm(false); } catch { setKmErr(true); }
  }

  async function start(id: any) {
    setOtpErr(null);
    setBusyId(String(id));
    try { await startJob(id, otp[id] ?? ''); await load(); } catch { setOtpErr(String(id)); } finally { setBusyId(null); }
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
      <View style={{ paddingHorizontal: 12, paddingTop: 12, gap: 8 }}>
        <Card mode="outlined" style={{ backgroundColor: online ? colors.approved + '22' : colors.card }}>
          <Card.Content style={styles.row}>
            <IconLine icon={online ? 'account-check' : 'account-off-outline'} variant="titleLarge" color={online ? colors.approved : colors.muted}>
              {t(online ? 'online' : 'offline')}
            </IconLine>
            <Switch value={online} onValueChange={toggleOnline} />
          </Card.Content>
        </Card>
        {summary && (
          <Card mode="outlined">
            <Card.Content style={styles.row}>
              <View style={styles.stat}>
                <IconLine icon="briefcase-check" variant="titleLarge">{String(summary.jobs_done ?? 0)}</IconLine>
                <Text>{t('jobs_done')}</Text>
              </View>
              <View style={styles.stat}>
                <IconLine icon="cash" variant="titleLarge" color={colors.approved}>{`Rs ${summary.earnings_month ?? 0}`}</IconLine>
                <Text>{t('this_month')}</Text>
              </View>
              <View style={styles.stat}>
                <Stars value={summary.rating_avg} size={16} />
              </View>
            </Card.Content>
          </Card>
        )}
        <Card mode="outlined" onPress={() => setEditKm(!editKm)}>
          <Card.Content style={{ gap: 8 }}>
            <IconLine icon="map-marker-radius" variant="titleMedium">{`${t('max_travel')}: ${km} km`}</IconLine>
            {editKm && (
              <>
                <RadiusPicker value={km} onChange={setKm} />
                {kmErr && <HelperText type="error">{t('error')}</HelperText>}
                <Button mode="contained" icon="check" onPress={saveKm}>{t('save')}</Button>
              </>
            )}
          </Card.Content>
        </Card>
        <Button mode="outlined" icon="calendar-clock" contentStyle={{ paddingVertical: 6 }} onPress={() => router.push('/labour/slots')}>{t('my_slots')}</Button>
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
            <Card mode="outlined">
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
                {!!j.user_name && <IconLine icon="store-outline">{j.user_name}</IconLine>}
                {j.user_rating != null && Number(j.user_rating) > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: colors.muted }}>{t('owner_rating')}</Text>
                    <Stars value={j.user_rating} size={16} />
                  </View>
                )}
                {j.est_amount != null && <IconLine icon="cash" color={colors.approved}>{`Rs ${j.est_amount}  ${t('pay_cash')}`}</IconLine>}
                {j.status === 'accepted' && (
                  <View style={{ marginTop: 8, gap: 8 }}>
                    <Text variant="titleMedium">{t('otp_ask')}</Text>
                    <TextInput mode="outlined" keyboardType="number-pad" maxLength={4} value={otp[j.id] ?? ''}
                      left={<TextInput.Icon icon="lock-outline" />}
                      style={{ fontSize: 28, letterSpacing: 8 }}
                      onChangeText={(v) => setOtp({ ...otp, [j.id]: v.replace(/[^0-9]/g, '') })} />
                    {otpErr === String(j.id) && <HelperText type="error">{t('otp_wrong')}</HelperText>}
                    <BigButton icon="play" loading={busy} disabled={(otp[j.id] ?? '').length !== 4} onPress={() => start(j.id)}>{t('start_job')}</BigButton>
                  </View>
                )}
                {j.status === 'started' && (
                  <BigButton icon="flag-checkered" color={colors.approved} loading={busy} onPress={() => act(j.id, () => completeJob(j.id))}>{t('job_finish')}</BigButton>
                )}
              </Card.Content>
              <Card.Actions>
                {j.status === 'assigned' && (
                  <>
                    <Button icon="close" textColor={colors.rejected} disabled={busy} onPress={() => act(j.id, () => respondJob(j.id, false))}>{t('reject')}</Button>
                    <Button icon="check" mode="contained" loading={busy} disabled={busy} onPress={() => act(j.id, () => respondJob(j.id, true))}>{t('accept')}</Button>
                  </>
                )}
                {j.status === 'accepted' && (
                  <Button icon="cancel" textColor={colors.rejected} disabled={busy} onPress={() => setCancelId(j.id)}>{t('cancel')}</Button>
                )}
                {['accepted', 'started'].includes(j.status) && !!j.user_phone && (
                  <Button icon="phone" mode="contained" buttonColor={colors.approved} onPress={() => Linking.openURL(`tel:${j.user_phone}`)}>{t('call')}</Button>
                )}
                {j.status === 'done' && !rated.includes(j.id) && (
                  <Button icon="star" mode="contained" onPress={() => setRateId(j.id)}>{t('rate_btn')}</Button>
                )}
                {['accepted', 'started', 'done'].includes(j.status) && (
                  <Button icon="flag-outline" onPress={() => setReportId(j.id)}>{t('report')}</Button>
                )}
              </Card.Actions>
              {msg && msg.id === j.id && <HelperText type="info">{t(msg.key)}</HelperText>}
            </Card>
          );
        }}
        ListFooterComponent={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><SupportLinks /></View>}
      />
      <CancelSheet
        visible={cancelId != null}
        reasons={LABOUR_CANCEL_REASONS}
        title="lc_why"
        onDismiss={() => setCancelId(null)}
        onSubmit={async (reason) => { await labourCancel(cancelId!, reason); setCancelId(null); await load(); }}
      />
      <RatingSheet
        visible={rateId != null}
        title="rate_owner_title"
        onDismiss={() => setRateId(null)}
        onSubmit={async (stars, comment) => { await rateOwner(rateId!, stars, comment || null); setRateId(null); await load(); }}
      />
      <ReportSheet
        visible={reportId != null}
        onDismiss={() => setReportId(null)}
        onSubmit={async (reason) => { const id = reportId!; await reportIssue(id, reason); setReportId(null); setMsg({ id, key: 'report_sent' }); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
});
