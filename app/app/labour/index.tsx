import React, { useCallback, useState } from 'react';
import { FlatList, Linking, RefreshControl, View } from 'react-native';
import { ActivityIndicator, Button, HelperText, Switch, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useFocusEffect } from 'expo-router';
import {
  getMe, getMyJobs, respondJob, completeJob, setOnline, startJob, getJobsSummary, setMaxTravel, JobsSummary,
  labourCancel, rateOwner, getMyOwnerRatedIds, reportIssue,
} from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import {
  StatusChip, Empty, BigButton, Illustration, Stars, RadiusPicker, CancelSheet, RatingSheet, ReportSheet, SupportLinks,
  LABOUR_CANCEL_REASONS, BottomBar, Section, ListRow, Panel, RowDivider, Notice, KeyFact,
} from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors, space, touch } from '../../src/theme';

// Live work first: a started job, then one waiting for the OTP, then a new offer.
const PRIORITY = ['started', 'accepted', 'assigned'];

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
      <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flex: 1, padding: space.screen, gap: space.m, justifyContent: 'center' }}>
          {status === 'pending' ? <Illustration name="waiting" size={64} /> : null}
          <Text variant="headlineMedium" accessibilityRole="header">
            {t(status === 'pending' ? 'approval_pending' : 'approval_rejected')}
          </Text>
          <Text variant="bodyLarge" style={{ color: colors.muted }}>
            {t(status === 'pending' ? 'approval_pending_sub' : 'approval_rejected_sub')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><SupportLinks /></View>
        </View>
        <BottomBar>
          <BigButton mode="outlined" icon="refresh" loading={loading} onPress={load}>{t('refresh')}</BigButton>
        </BottomBar>
      </SafeAreaView>
    );
  }

  const ranked = PRIORITY.map((s) => jobs.find((j) => j.status === s)).filter(Boolean);
  const next: any = ranked[0] ?? null;
  const rest = jobs.filter((j) => j !== next);

  function details(j: any) {
    const skill = SKILLS.find((s) => s.code === j.skill);
    return (
      <>
        <ListRow icon={skill?.icon ?? 'tools'} title={skill ? t(skill.code) : j.skill}
          detail={`${j.work_date}  ${hm(j.start_time)}-${hm(j.end_time)}`} value={<StatusChip status={j.status} />} chevron={false} />
        {!!j.user_name && <><RowDivider /><ListRow icon="store-outline" title={j.user_name}
          value={j.user_rating != null && Number(j.user_rating) > 0 ? <Stars value={j.user_rating} size={16} /> : undefined} /></>}
        {!!j.address && <><RowDivider /><ListRow icon="map-marker-outline" title={j.address}
          value={j.distance_km != null ? `${Number(j.distance_km).toFixed(1)} km` : undefined} /></>}
        {j.est_amount != null && <><RowDivider /><ListRow icon="cash" title={`Rs ${j.est_amount}`} detail={t('pay_cash')} /></>}
        {!!j.note && <><RowDivider /><ListRow icon="note-text-outline" title={j.note} /></>}
      </>
    );
  }

  // Secondary actions stay as text buttons; the one primary action is a BigButton (pinned for the next job).
  function secondary(j: any) {
    const busy = busyId === String(j.id);
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {j.status === 'assigned' && (
          <Button icon="close" textColor={colors.error} disabled={busy} contentStyle={{ minHeight: touch.min }}
            onPress={() => act(j.id, () => respondJob(j.id, false))}>{t('reject')}</Button>
        )}
        {j.status === 'accepted' && (
          <Button icon="cancel" textColor={colors.error} disabled={busy} contentStyle={{ minHeight: touch.min }}
            onPress={() => setCancelId(j.id)}>{t('cancel')}</Button>
        )}
        {['accepted', 'started'].includes(j.status) && !!j.user_phone && (
          <Button icon="phone" mode="outlined" contentStyle={{ minHeight: touch.min }}
            onPress={() => Linking.openURL(`tel:${j.user_phone}`)}>{t('call')}</Button>
        )}
        {['accepted', 'started', 'done'].includes(j.status) && (
          <Button icon="flag-outline" contentStyle={{ minHeight: touch.min }} onPress={() => setReportId(j.id)}>{t('report')}</Button>
        )}
      </View>
    );
  }

  function primary(j: any) {
    const busy = busyId === String(j.id);
    if (j.status === 'assigned') {
      return <BigButton icon="check" loading={busy} disabled={busy} onPress={() => act(j.id, () => respondJob(j.id, true))}>{t('accept')}</BigButton>;
    }
    if (j.status === 'accepted') {
      return <BigButton icon="play" loading={busy} disabled={busy || (otp[j.id] ?? '').length !== 4} onPress={() => start(j.id)}>{t('start_job')}</BigButton>;
    }
    if (j.status === 'started') {
      return <BigButton icon="flag-checkered" loading={busy} disabled={busy} onPress={() => act(j.id, () => completeJob(j.id))}>{t('job_finish')}</BigButton>;
    }
    if (j.status === 'done' && !rated.includes(j.id)) {
      return <BigButton mode="outlined" icon="star" onPress={() => setRateId(j.id)}>{t('rate_btn')}</BigButton>;
    }
    return null;
  }

  function otpField(j: any) {
    if (j.status !== 'accepted') return null;
    return (
      <View style={{ gap: space.s }}>
        <Text variant="bodyLarge" style={{ fontWeight: '500' }}>{t('otp_ask')}</Text>
        <TextInput mode="outlined" keyboardType="number-pad" maxLength={4} value={otp[j.id] ?? ''}
          accessibilityLabel={t('otp_ask')} left={<TextInput.Icon icon="lock-outline" />}
          style={{ fontSize: 28, letterSpacing: 8 }}
          onChangeText={(v) => setOtp({ ...otp, [j.id]: v.replace(/[^0-9]/g, '') })} />
        {otpErr === String(j.id) && <HelperText type="error">{t('otp_wrong')}</HelperText>}
      </View>
    );
  }

  const header = (
    <View style={{ gap: space.l, paddingBottom: space.s }}>
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: touch.min + space.s, gap: space.m }}>
          <View style={{ flex: 1 }}>
            <Text variant="titleLarge">{t(online ? 'online' : 'offline')}</Text>
          </View>
          <Switch value={online} onValueChange={toggleOnline} accessibilityLabel={t('online')} />
        </View>
      </Panel>

      {next ? (
        <Section title={t('next_job')}>
          <KeyFact label={t('shift_start')} value={`${hm(next.start_time)}  ${next.work_date}`} icon="clock-outline" />
          <Panel>{details(next)}</Panel>
          {otpField(next)}
          {secondary(next)}
          {msg && msg.id === next.id && <Notice tone="success" text={t(msg.key)} />}
        </Section>
      ) : null}

      <Section title={t('your_stats')}>
        <Panel>
          {summary && (
            <>
              <ListRow icon="briefcase-check" title={t('jobs_done')} value={String(summary.jobs_done ?? 0)} />
              <RowDivider />
              <ListRow icon="cash" title={t('this_month')} value={`Rs ${summary.earnings_month ?? 0}`} />
              <RowDivider />
              <ListRow icon="star-outline" title={t('ratings')} value={<Stars value={summary.rating_avg} size={16} />} />
              <RowDivider />
            </>
          )}
          <ListRow icon="map-marker-radius" title={t('max_travel')} value={`${km} km`} onPress={() => setEditKm(!editKm)} />
          {editKm && (
            <View style={{ gap: space.s, paddingBottom: space.s }}>
              <RadiusPicker value={km} onChange={setKm} />
              {kmErr && <HelperText type="error">{t('error')}</HelperText>}
              <BigButton icon="check" onPress={saveKm}>{t('save')}</BigButton>
            </View>
          )}
          <RowDivider />
          <ListRow icon="calendar-clock" title={t('my_slots')} onPress={() => router.push('/labour/slots')} />
        </Panel>
      </Section>

      {rest.length > 0 ? <Text variant="titleLarge" accessibilityRole="header">{t('other_jobs')}</Text> : null}
    </View>
  );

  const nextAction = next ? primary(next) : null;

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={rest}
        keyExtractor={(j) => String(j.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListHeaderComponent={header}
        ListEmptyComponent={loading || next ? undefined : <Empty illustration="empty" text={t('no_jobs')} />}
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.m, gap: space.m }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: j }) => (
          <View style={{ gap: space.s }}>
            <Panel>{details(j)}</Panel>
            {otpField(j)}
            {primary(j)}
            {secondary(j)}
            {msg && msg.id === j.id && <Notice tone="success" text={t(msg.key)} />}
          </View>
        )}
        ListFooterComponent={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingTop: space.m }}><SupportLinks /></View>}
      />
      {nextAction ? <BottomBar>{nextAction}</BottomBar> : null}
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
    </SafeAreaView>
  );
}
