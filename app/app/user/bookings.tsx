import React, { useCallback, useState } from 'react';
import { FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native';
import { Avatar, Button, Card, HelperText, Text } from 'react-native-paper';
import { router, useFocusEffect } from 'expo-router';
import { cancelBooking, getMyBookings, getMyRatedIds, rateBooking, regenOtp, reportIssue, reportNoShow } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, IconLine, Stars, RatingSheet, CancelSheet, ReportSheet, SupportLinks } from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

const CANCELLABLE = ['searching', 'assigned', 'accepted', 'no_match'];
const SHOW_PHONE = ['accepted', 'started'];
const NO_SHOW_AFTER_MS = 15 * 60 * 1000;

function noShowDue(b: any) {
  const start = new Date(`${b.work_date}T${hm(b.start_time)}:00`).getTime();
  return b.status === 'accepted' && !isNaN(start) && Date.now() >= start + NO_SHOW_AFTER_MS;
}

export default function Bookings() {
  useLang();
  const [rows, setRows] = useState<any[]>([]);
  const [rated, setRated] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [rateId, setRateId] = useState<number | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [reportId, setReportId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ id: number; key: string; error?: boolean } | null>(null);

  async function act(id: number, fn: () => Promise<unknown>, done?: string) {
    setBusyId(id); setMsg(null);
    try { await fn(); if (done) setMsg({ id, key: done }); await load(); }
    catch { setMsg({ id, key: 'error', error: true }); } finally { setBusyId(null); }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, r] = await Promise.all([getMyBookings(), getMyRatedIds().catch(() => [] as number[])]);
      setRows((b as any[]) ?? []);
      setRated(r);
    } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(b) => String(b.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListHeaderComponent={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><SupportLinks /></View>}
        ListEmptyComponent={loading ? undefined : <Empty illustration="empty" text={t('no_bookings')} />}
        contentContainerStyle={{ padding: 12, gap: 12 }}
        renderItem={({ item: b }) => {
          const s = SKILLS.find((x) => x.code === b.skill);
          const tint = s?.tint ?? colors.primary;
          const canRate = b.status === 'done' && !rated.includes(b.id);
          const showOtp = !!b.start_otp && (b.status === 'assigned' || b.status === 'accepted');
          return (
            <Card mode="outlined">
              <Card.Title
                title={s ? t(s.code) : b.skill}
                subtitle={`${b.work_date}   ${hm(b.start_time)}-${hm(b.end_time)}`}
                left={(p) => <Avatar.Icon {...p} icon={s?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
                right={() => <StatusChip status={b.status} />}
              />
              <Card.Content style={{ gap: 4 }}>
                {!!b.labour_name && <IconLine icon="account-hard-hat" variant="titleMedium">{b.labour_name}</IconLine>}
                {!!b.labour_name && <Stars value={b.labour_rating} />}
                {b.distance_km != null && <IconLine icon="map-marker-distance">{`${Number(b.distance_km).toFixed(1)} km`}</IconLine>}
                {b.est_amount != null && <IconLine icon="cash">{`Rs ${b.est_amount}  ${t('pay_cash')}`}</IconLine>}
                {!!b.cancel_reason && b.status === 'cancelled' && <IconLine icon="information-outline">{b.cancel_reason}</IconLine>}
                {showOtp && (
                  <View style={styles.otpBox}>
                    <Text style={{ textAlign: 'center' }}>{t('otp_tell')}</Text>
                    <Text style={styles.otp}>{b.start_otp}</Text>
                    {Number(b.otp_attempts ?? 0) >= 5 && (
                      <>
                        <Text style={{ color: colors.rejected, textAlign: 'center' }}>{t('otp_locked')}</Text>
                        <Button icon="lock-reset" loading={busyId === b.id} onPress={() => act(b.id, () => regenOtp(b.id))}>{t('otp_new')}</Button>
                      </>
                    )}
                  </View>
                )}
                {msg && msg.id === b.id && <HelperText type={msg.error ? 'error' : 'info'}>{t(msg.key)}</HelperText>}
              </Card.Content>
              <Card.Actions>
                {CANCELLABLE.includes(b.status) && (
                  <Button icon="cancel" textColor={colors.rejected} onPress={() => setCancelId(b.id)}>{t('cancel')}</Button>
                )}
                {SHOW_PHONE.includes(b.status) && !!b.labour_phone && (
                  <Button icon="phone" mode="contained" buttonColor={colors.approved} onPress={() => Linking.openURL(`tel:${b.labour_phone}`)}>
                    {t('call')}
                  </Button>
                )}
                {canRate && <Button icon="star" mode="contained" onPress={() => setRateId(b.id)}>{t('rate_btn')}</Button>}
              </Card.Actions>
              <Card.Actions style={{ flexWrap: 'wrap' }}>
                {noShowDue(b) && (
                  <Button icon="account-alert-outline" textColor={colors.rejected} loading={busyId === b.id}
                    onPress={() => act(b.id, () => reportNoShow(b.id), 'no_show_done')}>{t('no_show')}</Button>
                )}
                {b.status === 'done' && !!b.labour_id && (
                  <Button icon="account-heart-outline" mode="outlined"
                    onPress={() => router.navigate({ pathname: '/user', params: { rebook: String(b.id) } })}>{t('rebook')}</Button>
                )}
                {!!b.labour_id && <Button icon="flag-outline" onPress={() => setReportId(b.id)}>{t('report')}</Button>}
              </Card.Actions>
            </Card>
          );
        }}
      />
      <RatingSheet
        visible={rateId != null}
        onDismiss={() => setRateId(null)}
        onSubmit={async (stars, comment) => { await rateBooking(rateId!, stars, comment || null); setRateId(null); await load(); }}
      />
      <CancelSheet
        visible={cancelId != null}
        onDismiss={() => setCancelId(null)}
        onSubmit={async (reason) => { await cancelBooking(cancelId!, reason); setCancelId(null); await load(); }}
      />
      <ReportSheet
        visible={reportId != null}
        onDismiss={() => setReportId(null)}
        onSubmit={async (reason) => { const id = reportId!; await reportIssue(id, reason); setReportId(null); setMsg({ id, key: 'report_sent' }); }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  otpBox: { backgroundColor: colors.card, borderRadius: 16, padding: 12, marginTop: 8 },
  otp: { fontSize: 48, fontWeight: '800', letterSpacing: 12, textAlign: 'center', color: colors.primary },
});
