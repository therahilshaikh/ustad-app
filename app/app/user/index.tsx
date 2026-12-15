import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Chip, HelperText, IconButton, Surface, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, CameraRef, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import BottomSheet, { BottomSheetFooter, BottomSheetFooterProps, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import {
  Booking, SavedAddress, cancelBooking, createBooking, deleteAddress, getAddresses, getBooking, getMe, getMyBookings, getRates,
  regenOtp, reportIssue, reportNoShow, retryBooking, setMyRadius,
} from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { lastSaved, MAP_STYLE, PUNE } from '../../src/lib/geo';
import { DEPARTMENTS, SKILLS } from '../../src/lib/skills';
import { IconCard, BigButton, IconLine, RadiusPicker, Stars, StatusChip, CancelSheet, ReportSheet, SupportLinks, nextRadius } from '../../src/components';
import { SHIFTS, hm, shiftHours, ymd } from '../../src/screens/presets';
import { headerRight } from '../../src/screens/Header';
import { colors, radius as R } from '../../src/theme';

type Step = 'addr' | 'dept' | 'skill' | 'date' | 'shift' | 'now' | 'radius' | 'confirm' | 'trip';
const BACK: Partial<Record<Step, Step>> = { dept: 'addr', skill: 'dept', date: 'skill', shift: 'date', now: 'date', radius: 'shift', confirm: 'radius' };
const INSTANT_HOURS = [2, 4, 8];
const NO_SHOW_AFTER_MS = 15 * 60 * 1000;
type Win = { key: string; icon: string; start: string; end: string };

/** Today (or tomorrow past midnight), now rounded up to the next 15 min, for `h` hours. */
function instantWin(h: number): Win & { date: string } {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  const e = new Date(d.getTime() + h * 3600 * 1000);
  const p = (x: Date) => `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  return { key: 'instant', icon: 'lightning-bolt', start: p(d), end: p(e), date: ymd(d) };
}

function noShowDue(b: Booking) {
  const start = new Date(`${b.work_date}T${hm(b.start_time)}:00`).getTime();
  return b.status === 'accepted' && !isNaN(start) && Date.now() >= start + NO_SHOW_AFTER_MS;
}
const ACTIVE = ['searching', 'assigned', 'accepted', 'started'];
const CANCELLABLE = ['searching', 'assigned', 'accepted', 'no_match'];
const KIND_ICON: Record<string, string> = { home: 'home-outline', work: 'storefront-outline', other: 'map-marker-outline' };

/** Polygon approximating a circle of `m` metres (search radius overlay). */
function circle(lat: number, lng: number, m: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const dLat = m / 111320, dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

function nextDays(n: number) {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
}

export default function Book() {
  useLang();
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraRef>(null);
  const sheet = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ['45%', '90%'], []);

  const [step, setStep] = useState<Step>('addr');
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [addr, setAddr] = useState<SavedAddress | null>(null);
  const [dept, setDept] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [shift, setShift] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Booking | null>(null);
  const [radius, setRadius] = useState(5);
  const [rates, setRates] = useState<Record<string, number>>({});
  const [retrying, setRetrying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [instant, setInstant] = useState<number | null>(null);
  const [preferred, setPreferred] = useState<{ id: string; name: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const params = useLocalSearchParams<{ booking?: string; rebook?: string }>();

  useEffect(() => {
    getMe().then((m) => { if (m.profile.default_radius_km) setRadius(m.profile.default_radius_km); }).catch(() => {});
    getRates().then((r) => setRates(Object.fromEntries(r.map((x) => [x.skill, x.hourly_rate])))).catch(() => {});
    // resume an in-flight booking like a live trip
    getMyBookings().then((b) => {
      const live = b.find((x) => ACTIVE.includes(x.status));
      if (live) { setResult(live); setStep('trip'); }
    }).catch(() => {});
  }, []);

  const loadAddresses = useCallback(async () => {
    try {
      const a = await getAddresses();
      setAddresses(a);
      setAddr((cur) => {
        const saved = lastSaved.id != null ? a.find((x) => x.id === lastSaved.id) : undefined;
        if (saved) { lastSaved.id = null; setStep((s) => (s === 'addr' ? 'dept' : s)); return saved; }
        return cur && a.some((x) => x.id === cur.id) ? cur : a[0] ?? null;
      });
    } catch {
      setAddresses((cur) => cur ?? []);
    }
  }, []);
  useFocusEffect(useCallback(() => { loadAddresses(); }, [loadAddresses]));

  // opened from a notification: show that booking
  useEffect(() => {
    const id = Number(params.booking);
    if (!id) return;
    getBooking(id).then((b) => { if (b) { setResult(b); setStep('trip'); } }).catch(() => {});
  }, [params.booking]);

  // "Isi worker ko phir bulao": prefill skill + address, ask the same worker first
  const rebookDone = useRef<string | null>(null);
  useEffect(() => {
    const id = Number(params.rebook);
    if (!id || !addresses || rebookDone.current === params.rebook) return;
    rebookDone.current = params.rebook ?? null;
    getBooking(id).then((b) => {
      if (!b) return;
      const sk = SKILLS.find((x) => x.code === b.skill);
      setDept(sk?.dept ?? null); setSkill(b.skill); setDate(null); setShift(null); setInstant(null); setNote('');
      setResult(null); setErr(null); setInfo(null);
      setPreferred(b.labour_id ? { id: b.labour_id, name: b.labour_name ?? null } : null);
      const saved = addresses.find((a) => a.id === b.address_id);
      setAddr(saved ?? {
        id: -1, user_id: b.user_id, label: t('address'), kind: 'other', address_line: b.address ?? '',
        landmark: null, lat: b.lat, lng: b.lng, is_default: false, created_at: b.created_at,
      });
      setStep('date');
      sheet.current?.snapToIndex(0);
    }).catch(() => {});
  }, [params.rebook, addresses]);

  // centre map on the chosen address (or booking location while on a trip)
  const focus = step === 'trip' && result ? { lat: result.lat, lng: result.lng } : addr ? { lat: addr.lat, lng: addr.lng } : null;
  useEffect(() => {
    if (!focus) return;
    cam.current?.easeTo({ center: [focus.lng, focus.lat - 0.004], zoom: 14.5, duration: 500 });
  }, [focus?.lat, focus?.lng]);

  // live status while the booking is in progress
  const refresh = useCallback(async (id: number) => {
    const b = (await getMyBookings()).find((x) => x.id === id);
    if (b) setResult(b);
  }, []);
  useEffect(() => {
    if (step !== 'trip' || !result) return;
    refresh(result.id).catch(() => {});
    if (!ACTIVE.includes(result.status)) return;
    const h = setInterval(() => refresh(result.id).catch(() => {}), 10000);
    return () => clearInterval(h);
  }, [step, result?.id, result?.status, refresh]);

  const skillObj = SKILLS.find((s) => s.code === skill);
  const days = nextDays(7);
  const prev = step === 'radius' && instant != null ? 'now' : BACK[step];
  const win: Win | null = instant != null ? instantWin(instant) : shift != null ? SHIFTS[shift] : null;
  const hours = instant != null ? instant : win ? shiftHours(win.start, win.end) : 0;
  const rate = skill ? rates[skill] : undefined;
  const est = rate ? rate * hours : null;
  const wider = result?.status === 'no_match' ? nextRadius(Number(result.radius_km ?? radius)) : null;

  function go(s: Step) {
    setErr(null);
    setStep(s);
  }

  function reset() {
    setDept(null); setSkill(null); setDate(null); setShift(null); setInstant(null); setNote(''); setResult(null); setErr(null);
    setPreferred(null); setInfo(null);
    setStep(addr ? 'dept' : 'addr');
  }

  async function confirm() {
    if (!skill || !win || !addr) return;
    const workDate = instant != null ? instantWin(instant).date : date;
    if (!workDate) return;
    setSaving(true);
    setErr(null);
    try {
      const s = instant != null ? instantWin(instant) : win;
      setMyRadius(radius).catch(() => {});
      const b = await createBooking({
        skill, work_date: workDate, start: s.start, end: s.end,
        lat: addr.lat, lng: addr.lng, address: addr.address_line, note: note.trim() || null,
        radius_km: radius, address_id: addr.id > 0 ? addr.id : null, preferred_labour: preferred?.id ?? null,
      });
      setResult(b);
      setStep('trip');
      sheet.current?.snapToIndex(0);
    } catch {
      setErr('save_error');
    } finally {
      setSaving(false);
    }
  }

  async function retryWider() {
    if (!wider || !result) return;
    setRetrying(true);
    setErr(null);
    try {
      const b = await retryBooking(result.id, wider);
      setRadius(wider);
      setMyRadius(wider).catch(() => {});
      setResult(b);
    } catch {
      setErr('save_error');
    } finally {
      setRetrying(false);
    }
  }

  // run a trip action, keep the sheet in sync
  async function tripAct(fn: () => Promise<Booking | void>, done?: string) {
    if (!result) return;
    setBusy(true); setErr(null); setInfo(null);
    try {
      const b = await fn();
      if (b) setResult(b);
      if (done) setInfo(done);
      refresh(result.id).catch(() => {});
    } catch { setErr('error'); } finally { setBusy(false); }
  }

  async function removeAddress(a: SavedAddress) {
    try { await deleteAddress(a.id); } catch { setErr('error'); }
    await loadAddresses();
  }

  function dayLabel(d: Date, i: number) {
    if (i === 0) return t('today');
    if (i === 1) return t('tomorrow');
    return `${t('wd_' + d.getDay())} ${d.getDate()}`;
  }

  const title: Record<Step, string> = {
    addr: t('where_need'), dept: t('which_work'), skill: t('which_worker'), date: t('which_day'), shift: t('which_time'), now: t('instant_sub'),
    radius: t('how_far'), confirm: skill ? t(skill) : '', trip: result ? t('trip_' + result.status) : '',
  };
  if (result?.status === 'no_match') title.trip = t('no_match');
  if (result && ['done', 'cancelled'].includes(result.status)) title.trip = t(result.status === 'done' ? 'bDone' : 'bCancelled');

  // sticky primary action at the bottom of the sheet
  const footer: { label: string; icon: string; onPress: () => void; loading?: boolean; disabled?: boolean } | null =
    step === 'addr' ? { label: t('new_address'), icon: 'plus', onPress: () => router.push('/user/address') }
    : step === 'radius' ? { label: t('next'), icon: 'arrow-right', onPress: () => go('confirm'), disabled: !(radius >= 1 && radius <= 50) }
    : step === 'confirm' ? { label: t('book_now'), icon: 'check', onPress: confirm, loading: saving }
    : step === 'trip' && wider ? { label: `${t('search_farther')} (${wider} km)`, icon: 'map-marker-radius', onPress: retryWider, loading: retrying }
    : step === 'trip' && result && !ACTIVE.includes(result.status) ? { label: t('new_booking'), icon: 'plus', onPress: reset }
    : null;

  const renderFooter = (p: BottomSheetFooterProps) =>
    footer && (
      <BottomSheetFooter {...p} bottomInset={0}>
        <View style={[styles.footer, { paddingBottom: insets.bottom + 8 }]}>
          <BigButton icon={footer.icon} loading={footer.loading} disabled={footer.disabled} onPress={footer.onPress}>{footer.label}</BigButton>
        </View>
      </BottomSheetFooter>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} attribution
        attributionPosition={{ top: insets.top + 8, left: 8 }} logo={false} compass={false}>
        <Camera ref={cam} initialViewState={{ center: [PUNE.lng, PUNE.lat], zoom: 13 }} />
        {focus && (step === 'radius' || step === 'confirm') && (
          <GeoJSONSource id="radius" data={circle(focus.lat, focus.lng, radius * 1000)}>
            <Layer id="radius-fill" type="fill" paint={{ 'fill-color': 'rgba(17,17,17,0.06)' }} />
            <Layer id="radius-line" type="line" paint={{ 'line-color': colors.primary, 'line-width': 1.5 }} />
          </GeoJSONSource>
        )}
        {focus && (
          <Marker lngLat={[focus.lng, focus.lat]} anchor="bottom">
            <MaterialCommunityIcons name="map-marker" size={44} color={colors.accent} />
          </Marker>
        )}
      </Map>

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Surface elevation={0} style={styles.pill}>
          <IconButton icon="clipboard-list-outline" accessibilityLabel={t('my_bookings')} onPress={() => router.push('/user/bookings')} />
          {headerRight()}
        </Surface>
      </View>

      <BottomSheet
        ref={sheet}
        index={0}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        footerComponent={renderFooter}
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={{ backgroundColor: colors.border, width: 44 }}
        keyboardBehavior="interactive"
      >
        <View style={styles.head}>
          {prev ? (
            <IconButton icon="arrow-left" size={28} style={styles.back} accessibilityLabel={t('back')} onPress={() => go(prev)} />
          ) : <View style={{ width: 8 }} />}
          <Text variant="headlineSmall" style={{ flex: 1 }} numberOfLines={1}>{title[step]}</Text>
        </View>

        <BottomSheetScrollView contentContainerStyle={[styles.body, { paddingBottom: footer ? 120 + insets.bottom : 24 + insets.bottom }]}
          keyboardShouldPersistTaps="handled">
          {step === 'addr' && (
            <>
              {addresses?.length === 0 && <Text variant="bodyLarge" style={{ color: colors.muted }}>{t('addr_empty')}</Text>}
              {addresses?.map((a) => (
                <IconCard key={a.id} size="small" icon={(KIND_ICON[a.kind] ?? 'map-marker-outline') as any} tint={colors.primary}
                  title={a.label} subtitle={[a.landmark, a.address_line].filter(Boolean).join(', ')} selected={addr?.id === a.id}
                  onPress={() => { setAddr(a); go('dept'); }}
                  right={
                    <View style={{ alignItems: 'flex-end' }}>
                      {a.is_default && <Text variant="labelMedium" style={{ color: colors.accent }}>{t('addr_default_tag')}</Text>}
                      <IconButton icon="delete-outline" size={22} accessibilityLabel={t('addr_delete')} onPress={() => removeAddress(a)} />
                    </View>
                  } />
              ))}
            </>
          )}

          {step === 'dept' && DEPARTMENTS.map((d) => (
            <IconCard key={d.code} icon={d.icon} tint={d.tint} title={t('dept_' + d.code)} onPress={() => { setDept(d.code); go('skill'); }} />
          ))}

          {step === 'skill' && SKILLS.filter((s) => s.dept === dept).map((s) => (
            <IconCard key={s.code} icon={s.icon} tint={s.tint} title={t(s.code)} onPress={() => { setSkill(s.code); go('date'); }} />
          ))}

          {step === 'date' && (
            <IconCard size="small" icon="lightning-bolt" tint={colors.accent} title={t('instant')} subtitle={t('instant_sub')}
              onPress={() => go('now')} />
          )}
          {step === 'date' && (
            <View style={styles.chips}>
              {days.map((d, i) => (
                <Chip key={i} mode="outlined" icon={i === 0 ? 'calendar-today' : 'calendar-blank-outline'} style={styles.chip} textStyle={styles.chipText}
                  onPress={() => { setInstant(null); setDate(ymd(d)); go('shift'); }}>{dayLabel(d, i)}</Chip>
              ))}
            </View>
          )}

          {step === 'shift' && SHIFTS.map((s, i) => (
            <IconCard key={s.key} icon={s.icon} title={t(s.key)} subtitle={`${s.start}-${s.end}`} onPress={() => { setShift(i); go('radius'); }} />
          ))}

          {step === 'now' && (
            <View style={styles.chips}>
              {INSTANT_HOURS.map((h) => (
                <Chip key={h} mode="outlined" icon="clock-fast" style={styles.chip} textStyle={styles.chipText}
                  onPress={() => { setShift(null); setInstant(h); go('radius'); }}>{`${h} ${t('hours')}`}</Chip>
              ))}
            </View>
          )}

          {step === 'radius' && <RadiusPicker value={radius} onChange={setRadius} />}

          {step === 'confirm' && win != null && (
            <>
              <View style={styles.row}>
                <View style={[styles.badge, { backgroundColor: (skillObj?.tint ?? colors.primary) + '22' }]}>
                  <MaterialCommunityIcons name={skillObj?.icon ?? 'tools'} size={36} color={skillObj?.tint ?? colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <IconLine icon="calendar-month-outline" variant="titleMedium">{(instant != null ? instantWin(instant).date : date) ?? ''}</IconLine>
                  <IconLine icon={win.icon as any} variant="titleMedium">
                    {`${t(win.key)} (${win.start}-${win.end})`}
                  </IconLine>
                </View>
              </View>
              {!!addr && <IconLine icon={(KIND_ICON[addr.kind] ?? 'map-marker-outline') as any}>{`${addr.label}: ${addr.address_line}`}</IconLine>}
              <IconLine icon="map-marker-radius">{`${radius} km ${t('tak')}`}</IconLine>
              {!!preferred && (
                <IconLine icon="account-heart-outline">{`${preferred.name ?? ''}  ${t('rebook_note')}`.trim()}</IconLine>
              )}
              <View style={styles.box}>
                <Text variant="headlineMedium">{est != null ? `Rs ${est}` : '-'}</Text>
                {rate != null && <Text style={{ color: colors.muted }}>{`Rs ${rate} x ${hours} ${t('hours')}`}</Text>}
                <IconLine icon="hand-coin-outline">{t('pay_cash')}</IconLine>
              </View>
              <TextInput mode="outlined" label={t('note')} left={<TextInput.Icon icon="note-text-outline" />} value={note} onChangeText={setNote} maxLength={200} />
            </>
          )}

          {step === 'trip' && result && (
            <>
              <StatusChip status={result.status} />
              {result.status === 'no_match' && <Text variant="bodyLarge" style={{ color: colors.muted }}>{t('no_match_sub')}</Text>}
              {!!result.labour_name && (
                <View style={styles.row}>
                  <View style={styles.avatar}>
                    <MaterialCommunityIcons name="account-hard-hat" size={32} color={colors.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="titleLarge">{result.labour_name}</Text>
                    <Stars value={result.labour_rating} />
                    {result.distance_km != null && (
                      <Text style={{ color: colors.muted }}>{`${Number(result.distance_km).toFixed(1)} km`}</Text>
                    )}
                  </View>
                  {['accepted', 'started'].includes(result.status) && !!result.labour_phone && (
                    <IconButton icon="phone" mode="contained" size={28} containerColor={colors.primary} iconColor={colors.onPrimary}
                      accessibilityLabel={t('call')} onPress={() => Linking.openURL(`tel:${result.labour_phone}`)} />
                  )}
                </View>
              )}
              {!!result.start_otp && ['assigned', 'accepted'].includes(result.status) && (
                <View style={styles.box}>
                  <Text style={{ color: colors.muted }}>{t('otp_tell')}</Text>
                  <Text style={styles.otp}>{result.start_otp}</Text>
                  {Number(result.otp_attempts ?? 0) >= 5 && (
                    <>
                      <Text style={{ color: colors.rejected }}>{t('otp_locked')}</Text>
                      <Chip mode="outlined" icon="lock-reset" disabled={busy} style={{ alignSelf: 'flex-start' }}
                        onPress={() => tripAct(async () => { await regenOtp(result.id); })}>{t('otp_new')}</Chip>
                    </>
                  )}
                </View>
              )}
              {noShowDue(result) && (
                <BigButton icon="account-alert-outline" mode="outlined" color={colors.rejected} loading={busy}
                  onPress={() => tripAct(() => reportNoShow(result.id), 'no_show_done')}>{t('no_show')}</BigButton>
              )}
              {info && <HelperText type="info">{t(info)}</HelperText>}
              {result.status === 'assigned' && <Text style={{ color: colors.muted }}>{t('wait_accept')}</Text>}
              <IconLine icon="calendar-month-outline">{`${result.work_date}  ${String(result.start_time).slice(0, 5)}-${String(result.end_time).slice(0, 5)}`}</IconLine>
              {!!result.address && <IconLine icon="map-marker-outline">{result.address}</IconLine>}
              {result.est_amount != null && <IconLine icon="cash">{`Rs ${result.est_amount}  ${t('pay_cash')}`}</IconLine>}
              <View style={styles.links}>
                {ACTIVE.includes(result.status) && (
                  <Chip mode="outlined" icon="refresh" onPress={() => refresh(result.id).catch(() => {})}>{t('refresh_status')}</Chip>
                )}
                <Chip mode="outlined" icon="clipboard-list-outline" onPress={() => router.push('/user/bookings')}>{t('my_bookings')}</Chip>
                {CANCELLABLE.includes(result.status) && (
                  <Chip mode="outlined" icon="cancel" textStyle={{ color: colors.rejected }} onPress={() => setCancelOpen(true)}>{t('cancel')}</Chip>
                )}
                {!!result.labour_id && (
                  <Chip mode="outlined" icon="flag-outline" onPress={() => setReportOpen(true)}>{t('report')}</Chip>
                )}
                <SupportLinks />
              </View>
            </>
          )}

          {err && <HelperText type="error">{t(err)}</HelperText>}
        </BottomSheetScrollView>
      </BottomSheet>

      <CancelSheet
        visible={cancelOpen}
        onDismiss={() => setCancelOpen(false)}
        onSubmit={async (reason) => {
          if (!result) return;
          setResult(await cancelBooking(result.id, reason));
          setCancelOpen(false);
          refresh(result.id).catch(() => {});
        }}
      />
      <ReportSheet
        visible={reportOpen}
        onDismiss={() => setReportOpen(false)}
        onSubmit={async (reason) => {
          if (!result) return;
          await reportIssue(result.id, reason);
          setReportOpen(false);
          setInfo('report_sent');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { position: 'absolute', right: 12 },
  pill: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: R + 8, borderWidth: 1, borderColor: colors.border },
  sheetBg: { backgroundColor: colors.surface, borderRadius: R + 8, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 4 },
  back: { margin: 0, marginRight: 4 },
  body: { paddingHorizontal: 16, paddingTop: 4, gap: 10 },
  footer: { paddingHorizontal: 16, paddingTop: 8, backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { paddingVertical: 6, paddingHorizontal: 4 },
  chipText: { fontSize: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  box: { backgroundColor: colors.card, borderRadius: R, padding: 16, gap: 4 },
  otp: { fontSize: 52, fontWeight: '800', letterSpacing: 14, color: colors.text },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
