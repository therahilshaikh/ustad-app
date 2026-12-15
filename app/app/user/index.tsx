import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { Chip, IconButton, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import {
  Booking, SavedAddress, cancelBooking, createBooking, deleteAddress, getAddresses, getBooking, getMe, getMyBookings, getRates,
  regenOtp, reportIssue, reportNoShow, retryBooking, setMyRadius,
} from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { lastSaved, MAP_STYLE } from '../../src/lib/geo';
import { DEPARTMENTS, SKILLS } from '../../src/lib/skills';
import {
  BigButton, KeyFact, ListRow, Notice, Panel, RadiusPicker, RowDivider, Screen, Section, Stars, StatusChip,
  CancelSheet, ReportSheet, SupportLinks, nextRadius,
} from '../../src/components';
import { SHIFTS, hm, shiftHours, ymd } from '../../src/screens/presets';
import { headerRight } from '../../src/screens/Header';
import { colors, radius as R, space } from '../../src/theme';

type Mode = 'form' | 'review' | 'trip';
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

/** Small, non-interactive map for checking a place. Never a screen background. */
function PlaceMap({ lat, lng, radiusKm }: { lat: number; lng: number; radiusKm?: number }) {
  const zoom = radiusKm ? Math.max(10, 14.5 - Math.log2(Math.max(1, radiusKm))) : 14.5;
  return (
    <View style={{ height: 160, borderRadius: R, overflow: 'hidden', backgroundColor: colors.card }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Map style={{ flex: 1 }} mapStyle={MAP_STYLE} logo={false} compass={false} attribution
        dragPan={false} touchZoom={false} touchRotate={false} doubleTapZoom={false} touchPitch={false}>
        <Camera initialViewState={{ center: [lng, lat], zoom }} />
        {radiusKm ? (
          <GeoJSONSource id="radius" data={circle(lat, lng, radiusKm * 1000)}>
            <Layer id="radius-fill" type="fill" paint={{ 'fill-color': 'rgba(0,0,0,0.06)' }} />
            <Layer id="radius-line" type="line" paint={{ 'line-color': colors.primary, 'line-width': 1.5 }} />
          </GeoJSONSource>
        ) : null}
        <Marker lngLat={[lng, lat]} anchor="bottom">
          <MaterialCommunityIcons name="map-marker" size={36} color={colors.text} />
        </Marker>
      </Map>
    </View>
  );
}

export default function Book() {
  useLang();
  const [mode, setMode] = useState<Mode>('form');
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [addr, setAddr] = useState<SavedAddress | null>(null);
  const [pickAddr, setPickAddr] = useState(false);
  const [dept, setDept] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [shift, setShift] = useState<number | null>(null);
  const [instant, setInstant] = useState<number | null>(null);
  const [now, setNow] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Booking | null>(null);
  const [radius, setRadius] = useState(5);
  const [editRadius, setEditRadius] = useState(false);
  const [rates, setRates] = useState<Record<string, number>>({});
  const [retrying, setRetrying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [preferred, setPreferred] = useState<{ id: string; name: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const params = useLocalSearchParams<{ booking?: string; rebook?: string }>();

  useEffect(() => {
    getMe().then((m) => { if (m.profile.default_radius_km) setRadius(m.profile.default_radius_km); }).catch(() => {});
    getRates().then((r) => setRates(Object.fromEntries(r.map((x) => [x.skill, x.hourly_rate])))).catch(() => {});
    // resume an in-flight booking
    getMyBookings().then((b) => {
      const live = b.find((x) => ACTIVE.includes(x.status));
      if (live) { setResult(live); setMode('trip'); }
    }).catch(() => {});
  }, []);

  const loadAddresses = useCallback(async () => {
    try {
      const a = await getAddresses();
      setAddresses(a);
      setAddr((cur) => {
        const saved = lastSaved.id != null ? a.find((x) => x.id === lastSaved.id) : undefined;
        if (saved) { lastSaved.id = null; setPickAddr(false); return saved; }
        if (cur && cur.id < 0) return cur; // rebook snapshot of a deleted address
        return cur && a.some((x) => x.id === cur.id) ? a.find((x) => x.id === cur.id)! : a.find((x) => x.is_default) ?? a[0] ?? null;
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
    getBooking(id).then((b) => { if (b) { setResult(b); setMode('trip'); } }).catch(() => {});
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
      setDept(sk?.dept ?? null); setSkill(b.skill); setDate(null); setShift(null); setInstant(null); setNow(false); setNote('');
      setResult(null); setErr(null); setInfo(null);
      setPreferred(b.labour_id ? { id: b.labour_id, name: b.labour_name ?? null } : null);
      const saved = addresses.find((a) => a.id === b.address_id);
      setAddr(saved ?? {
        id: -1, user_id: b.user_id, label: t('address'), kind: 'other', address_line: b.address ?? '',
        landmark: null, lat: b.lat, lng: b.lng, is_default: false, created_at: b.created_at,
      });
      setMode('form');
    }).catch(() => {});
  }, [params.rebook, addresses]);

  // live status while the booking is in progress
  const refresh = useCallback(async (id: number) => {
    const b = (await getMyBookings()).find((x) => x.id === id);
    if (b) setResult(b);
  }, []);
  const tripId = mode === 'trip' ? result?.id : undefined;
  const tripActive = !!result && ACTIVE.includes(result.status);
  useEffect(() => {
    if (tripId == null) return;
    let live = true;
    const tick = () => getMyBookings()
      .then((list) => { const b = list.find((x) => x.id === tripId); if (live && b) setResult(b); })
      .catch(() => {});
    tick();
    const h = tripActive ? setInterval(tick, 10000) : undefined;
    return () => { live = false; if (h) clearInterval(h); };
  }, [tripId, tripActive]);

  const days = nextDays(7);
  const win: Win | null = instant != null ? instantWin(instant) : shift != null ? SHIFTS[shift] : null;
  const workDate = instant != null ? instantWin(instant).date : date;
  const hours = instant != null ? instant : win ? shiftHours(win.start, win.end) : 0;
  const rate = skill ? rates[skill] : undefined;
  const est = rate ? rate * hours : null;
  const wider = result?.status === 'no_match' ? nextRadius(Number(result.radius_km ?? radius)) : null;
  const ready = !!addr && !!skill && !!win && !!workDate && radius >= 1 && radius <= 50;

  function reset() {
    setDept(null); setSkill(null); setDate(null); setShift(null); setInstant(null); setNow(false); setNote('');
    setResult(null); setErr(null); setPreferred(null); setInfo(null);
    setMode('form');
  }

  async function confirm() {
    if (!skill || !win || !addr || !workDate) return;
    setSaving(true);
    setErr(null);
    try {
      const s = instant != null ? instantWin(instant) : win;
      setMyRadius(radius).catch(() => {});
      const b = await createBooking({
        skill, work_date: instant != null ? instantWin(instant).date : workDate, start: s.start, end: s.end,
        lat: addr.lat, lng: addr.lng, address: addr.address_line, note: note.trim() || null,
        radius_km: radius, address_id: addr.id > 0 ? addr.id : null, preferred_labour: preferred?.id ?? null,
      });
      setResult(b);
      setMode('trip');
    } catch {
      // Not retried automatically: the booking may exist. Bookings screen shows the truth.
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

  const chip = (selected: boolean) => ({
    style: { backgroundColor: selected ? colors.primary : colors.card, minHeight: 48, justifyContent: 'center' as const },
    textStyle: { color: selected ? colors.onPrimary : colors.text, fontSize: 16 },
    selected, showSelectedCheck: false, accessibilityState: { selected },
  });

  const topBar = (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.s }}>
      <IconButton icon="clipboard-list-outline" accessibilityLabel={t('my_bookings')} onPress={() => router.push('/user/bookings')} />
      {headerRight()}
    </View>
  );
  const errorNote = err ? <Notice tone="error" text={t(err)} /> : null;
  const shiftText = win && workDate ? `${workDate}  ${t(win.key)} (${win.start}-${win.end})` : '';

  // ---------------------------------------------------------------- trip (booking details)
  if (mode === 'trip' && result) {
    const title = result.status === 'no_match' ? t('no_match')
      : ['done', 'cancelled'].includes(result.status) ? t(result.status === 'done' ? 'bDone' : 'bCancelled')
      : t('trip_' + result.status);
    const footer = wider
      ? <BigButton icon="map-marker-radius" loading={retrying} onPress={retryWider}>{`${t('search_farther')} (${wider} km)`}</BigButton>
      : !ACTIVE.includes(result.status) ? <BigButton icon="plus" onPress={reset}>{t('new_booking')}</BigButton> : undefined;
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
        {topBar}
        <Screen title={title} edges={[]} footer={footer}>
          <StatusChip status={result.status} />
          {result.status === 'no_match' && <Text variant="bodyLarge" style={{ color: colors.muted }}>{t('no_match_sub')}</Text>}
          {result.status === 'assigned' && <Text variant="bodyLarge" style={{ color: colors.muted }}>{t('wait_accept')}</Text>}
          <KeyFact label={t('which_time')} icon="clock-outline"
            value={`${String(result.start_time).slice(0, 5)}-${String(result.end_time).slice(0, 5)}`} />
          {!!result.start_otp && ['assigned', 'accepted'].includes(result.status) && (
            <Panel style={{ paddingVertical: space.m, gap: space.xs }}>
              <Text variant="bodyLarge" style={{ color: colors.muted }}>{t('otp_tell')}</Text>
              <Text style={{ fontSize: 40, fontWeight: '700', letterSpacing: 12, color: colors.text }} accessibilityLabel={result.start_otp.split('').join(' ')}>
                {result.start_otp}
              </Text>
              {Number(result.otp_attempts ?? 0) >= 5 && (
                <>
                  <Text variant="bodyLarge" style={{ color: colors.error }}>{t('otp_locked')}</Text>
                  <BigButton mode="outlined" icon="lock-reset" disabled={busy}
                    onPress={() => tripAct(async () => { await regenOtp(result.id); })}>{t('otp_new')}</BigButton>
                </>
              )}
            </Panel>
          )}
          {!!result.labour_name && (
            <Panel>
              <ListRow icon="account-hard-hat" title={result.labour_name}
                detail={result.distance_km != null ? `${Number(result.distance_km).toFixed(1)} km` : null}
                value={<Stars value={result.labour_rating} />} />
              {['accepted', 'started'].includes(result.status) && !!result.labour_phone && (
                <>
                  <RowDivider />
                  <ListRow icon="phone" title={t('call')} onPress={() => Linking.openURL(`tel:${result.labour_phone}`)} />
                </>
              )}
            </Panel>
          )}
          <Panel>
            <ListRow icon="calendar-month-outline" title={result.work_date} />
            {!!result.address && <><RowDivider /><ListRow icon="map-marker-outline" title={result.address} /></>}
            {result.est_amount != null && <><RowDivider /><ListRow icon="cash" title={`Rs ${result.est_amount}`} detail={t('pay_cash')} /></>}
          </Panel>
          <PlaceMap lat={result.lat} lng={result.lng} />
          {noShowDue(result) && (
            <BigButton icon="account-alert-outline" mode="outlined" color={colors.error} loading={busy}
              onPress={() => tripAct(() => reportNoShow(result.id), 'no_show_done')}>{t('no_show')}</BigButton>
          )}
          {info ? <Notice tone="success" text={t(info)} /> : null}
          {errorNote}
          <Panel>
            {ACTIVE.includes(result.status) && (
              <><ListRow icon="refresh" title={t('refresh_status')} onPress={() => refresh(result.id).catch(() => {})} /><RowDivider /></>
            )}
            <ListRow icon="clipboard-list-outline" title={t('my_bookings')} onPress={() => router.push('/user/bookings')} />
            {!!result.labour_id && (
              <><RowDivider /><ListRow icon="flag-outline" title={t('report')} onPress={() => setReportOpen(true)} /></>
            )}
            {CANCELLABLE.includes(result.status) && (
              <><RowDivider /><ListRow icon="cancel" title={t('cancel')} danger onPress={() => setCancelOpen(true)} /></>
            )}
          </Panel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><SupportLinks /></View>
        </Screen>
        <CancelSheet
          visible={cancelOpen}
          onDismiss={() => setCancelOpen(false)}
          onSubmit={async (reason) => {
            setResult(await cancelBooking(result.id, reason));
            setCancelOpen(false);
            refresh(result.id).catch(() => {});
          }}
        />
        <ReportSheet
          visible={reportOpen}
          onDismiss={() => setReportOpen(false)}
          onSubmit={async (reason) => {
            await reportIssue(result.id, reason);
            setReportOpen(false);
            setInfo('report_sent');
          }}
        />
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- review
  if (mode === 'review' && ready && addr && win) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s }}>
          <IconButton icon="arrow-left" accessibilityLabel={t('back')} onPress={() => { setErr(null); setMode('form'); }} />
        </View>
        <Screen title={t('review_title')} edges={[]}
          footer={<BigButton icon="check" loading={saving} disabled={saving} onPress={confirm}>{t('book_now')}</BigButton>}>
          <Panel>
            <ListRow icon="account-hard-hat" title={t(skill!)} />
            <RowDivider />
            <ListRow icon={(KIND_ICON[addr.kind] ?? 'map-marker-outline') as any} title={addr.label} detail={addr.address_line} />
            <RowDivider />
            <ListRow icon={win.icon as any} title={shiftText} />
            <RowDivider />
            <ListRow icon="map-marker-radius" title={`${radius} km ${t('tak')}`} />
            {!!preferred && (
              <><RowDivider /><ListRow icon="account-heart-outline" title={preferred.name ?? ''} detail={t('rebook_note')} /></>
            )}
          </Panel>
          <KeyFact label={t('estimate')} value={est != null ? `Rs ${est}` : '-'} />
          {rate != null && <Text variant="bodyLarge" style={{ color: colors.muted }}>{`Rs ${rate} x ${hours} ${t('hours')}  Â·  ${t('pay_cash')}`}</Text>}
          <PlaceMap lat={addr.lat} lng={addr.lng} radiusKm={radius} />
          <TextInput mode="outlined" label={t('note')} value={note} onChangeText={setNote} maxLength={200} />
          {errorNote}
        </Screen>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- form (address first)
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      {topBar}
      <Screen edges={[]}
        footer={<BigButton icon="arrow-right" disabled={!ready} onPress={() => { setErr(null); setMode('review'); }}>{t('review_booking')}</BigButton>}>
        <Section title={t('where_need')}>
          {addresses === null ? null : addresses.length === 0 && !addr ? (
            <Notice text={t('addr_empty')} action={<BigButton icon="plus" onPress={() => router.push('/user/address')}>{t('new_address')}</BigButton>} />
          ) : (
            <Panel>
              {addr && !pickAddr ? (
                <ListRow icon={(KIND_ICON[addr.kind] ?? 'map-marker-outline') as any} title={addr.label}
                  detail={[addr.landmark, addr.address_line].filter(Boolean).join(', ')}
                  value={t('change')} chevron onPress={() => setPickAddr(true)} />
              ) : (
                <>
                  {addresses.map((a) => (
                    <View key={a.id}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <View style={{ flex: 1 }}>
                          <ListRow icon={(addr?.id === a.id ? 'check-circle' : KIND_ICON[a.kind] ?? 'map-marker-outline') as any}
                            title={a.label} detail={[a.landmark, a.address_line].filter(Boolean).join(', ')}
                            value={a.is_default ? t('addr_default_tag') : undefined} chevron={false}
                            onPress={() => { setAddr(a); setPickAddr(false); }} />
                        </View>
                        <IconButton icon="delete-outline" accessibilityLabel={`${t('addr_delete')} ${a.label}`} onPress={() => removeAddress(a)} />
                      </View>
                      <RowDivider />
                    </View>
                  ))}
                  <ListRow icon="plus" title={t('new_address')} onPress={() => router.push('/user/address')} />
                </>
              )}
            </Panel>
          )}
        </Section>

        <Section title={t('which_worker')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {DEPARTMENTS.map((d) => (
              <Chip key={d.code} {...chip(dept === d.code)} icon={d.icon}
                onPress={() => { setDept(d.code); if (SKILLS.find((s) => s.code === skill)?.dept !== d.code) setSkill(null); }}>
                {t('dept_' + d.code)}
              </Chip>
            ))}
          </View>
          {dept ? (
            <Panel>
              {SKILLS.filter((s) => s.dept === dept).map((s, i) => (
                <View key={s.code}>
                  {i > 0 && <RowDivider />}
                  <ListRow icon={(skill === s.code ? 'check-circle' : s.icon) as any} title={t(s.code)}
                    value={rates[s.code] != null ? `Rs ${rates[s.code]}/${t('hr')}` : undefined} chevron={false}
                    onPress={() => setSkill(s.code)} />
                </View>
              ))}
            </Panel>
          ) : null}
        </Section>

        <Section title={t('which_time')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            <Chip {...chip(now)} icon="lightning-bolt" onPress={() => { setNow(true); setDate(null); setShift(null); }}>{t('instant')}</Chip>
            {days.map((d, i) => (
              <Chip key={i} {...chip(!now && date === ymd(d))}
                onPress={() => { setNow(false); setInstant(null); setDate(ymd(d)); }}>{dayLabel(d, i)}</Chip>
            ))}
          </View>
          {now ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {INSTANT_HOURS.map((h) => (
                <Chip key={h} {...chip(instant === h)} icon="clock-fast" onPress={() => { setShift(null); setInstant(h); }}>{`${h} ${t('hours')}`}</Chip>
              ))}
            </View>
          ) : date ? (
            <Panel>
              {SHIFTS.map((s, i) => (
                <View key={s.key}>
                  {i > 0 && <RowDivider />}
                  <ListRow icon={(shift === i ? 'check-circle' : s.icon) as any} title={t(s.key)} value={`${s.start}-${s.end}`}
                    chevron={false} onPress={() => setShift(i)} />
                </View>
              ))}
            </Panel>
          ) : null}
        </Section>

        <Section title={t('how_far')}>
          {editRadius ? <RadiusPicker value={radius} onChange={setRadius} /> : (
            <Panel><ListRow icon="map-marker-radius" title={`${radius} km ${t('tak')}`} value={t('change')} chevron onPress={() => setEditRadius(true)} /></Panel>
          )}
        </Section>
        {!!preferred && <Notice icon="account-heart-outline" text={`${preferred.name ?? ''}  ${t('rebook_note')}`.trim()} />}
        {errorNote}
      </Screen>
    </SafeAreaView>
  );
}
