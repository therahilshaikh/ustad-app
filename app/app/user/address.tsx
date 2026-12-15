import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { Checkbox, Chip, FAB, HelperText, IconButton, List, Searchbar, Surface, Text, TextInput } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, CameraRef, Map, UserLocation, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { AddressKind, getAddresses, upsertAddress } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { lastSaved, MAP_STYLE, Place, placeText, PUNE, reversePlace, searchPlaces } from '../../src/lib/geo';
import { BigButton } from '../../src/components';
import { colors, radius } from '../../src/theme';

const KINDS: { kind: AddressKind; key: string; icon: string }[] = [
  { kind: 'home', key: 'lbl_home', icon: 'home-outline' },
  { kind: 'work', key: 'lbl_work', icon: 'storefront-outline' },
  { kind: 'other', key: 'lbl_other', icon: 'map-marker-outline' },
];
const ZOOM = 16;

export default function AddressPicker() {
  useLang();
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraRef>(null);
  const [center, setCenter] = useState(PUNE);
  const [place, setPlace] = useState<Place | null>(null);
  const [finding, setFinding] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [kind, setKind] = useState<AddressKind>('work');
  const [name, setName] = useState('');
  const [landmark, setLandmark] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [first, setFirst] = useState(false);
  // Starts busy: the screen locates the user silently on mount.
  const [locBusy, setLocBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const revAbort = useRef<AbortController | null>(null);

  const goTo = useCallback((lat: number, lng: number) => {
    cam.current?.easeTo({ center: [lng, lat], zoom: ZOOM, duration: 400 });
  }, []);

  /** Moves the camera to the device location; resolves to an error key or null. */
  const locate = useCallback(async (): Promise<string | null> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return 'loc_denied';
      const p = await Location.getCurrentPositionAsync({});
      goTo(p.coords.latitude, p.coords.longitude);
      return null;
    } catch {
      return 'loc_error';
    }
  }, [goTo]);

  async function myLocation() {
    setLocBusy(true);
    const e = await locate();
    if (e) setErr(e);
    setLocBusy(false);
  }

  useEffect(() => {
    let live = true;
    getAddresses().then((a) => { if (live && a.length === 0) { setFirst(true); setIsDefault(true); } }).catch(() => {});
    // Silent on mount: errors only surface when the user taps the button.
    locate().then(() => { if (live) setLocBusy(false); });
    return () => { live = false; };
  }, [locate]);

  // Short queries never show results, so stale results need no clearing in the effect.
  const shownResults = q.trim().length < 3 ? null : results;

  // debounced Photon search
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) return;
    const ac = new AbortController();
    const h = setTimeout(() => {
      searchPlaces(text, center, ac.signal).then(setResults).catch(() => {});
    }, 350);
    return () => { clearTimeout(h); ac.abort(); };
    // center only biases results; don't re-search on every pan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function onRegion(e: NativeSyntheticEvent<ViewStateChangeEvent>) {
    const [lng, lat] = e.nativeEvent.center;
    const r = { latitude: lat, longitude: lng };
    setCenter({ lat, lng });
    revAbort.current?.abort();
    const ac = new AbortController();
    revAbort.current = ac;
    setFinding(true);
    try {
      const p = await reversePlace(r.latitude, r.longitude, ac.signal);
      if (!ac.signal.aborted) setPlace(p ?? { lat: r.latitude, lng: r.longitude, title: `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`, line: '' });
    } catch {
      if (!ac.signal.aborted) setPlace({ lat: r.latitude, lng: r.longitude, title: `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`, line: '' });
    } finally {
      if (!ac.signal.aborted) setFinding(false);
    }
  }

  function pick(p: Place) {
    Keyboard.dismiss();
    setResults(null);
    setQ(p.title);
    goTo(p.lat, p.lng);
  }

  async function save() {
    if (!place) return;
    setSaving(true);
    setErr(null);
    try {
      const label = name.trim() || t(KINDS.find((k) => k.kind === kind)!.key);
      const a = await upsertAddress({
        label, kind, address_line: placeText(place), landmark: landmark.trim() || null,
        lat: center.lat, lng: center.lng, is_default: isDefault || first,
      });
      lastSaved.id = a?.id ?? null;
      router.back();
    } catch {
      setErr('save_error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1 }}>
        <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} onRegionDidChange={onRegion}
          attribution attributionPosition={{ bottom: 8, left: 8 }} logo={false} compass={false}>
          <Camera ref={cam} initialViewState={{ center: [PUNE.lng, PUNE.lat], zoom: ZOOM }} />
          <UserLocation />
        </Map>
        {/* fixed center pin: tip sits on the map center */}
        <View pointerEvents="none" style={styles.pinWrap}>
          <MaterialCommunityIcons name="map-marker" size={48} color={colors.primary} style={{ marginBottom: 48 }} />
        </View>

        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.searchRow}>
            <IconButton icon="arrow-left" mode="contained" containerColor={colors.surface} iconColor={colors.text}
              accessibilityLabel={t('back')} onPress={() => router.back()} />
            <Searchbar style={styles.search} placeholder={t('addr_search')} value={q} onChangeText={setQ}
              inputStyle={{ fontSize: 16 }} elevation={0} />
          </View>
          {shownResults && (
            <Surface elevation={0} style={styles.results}>
              {shownResults.length === 0
                ? <List.Item title={t('addr_no_results')} left={(p) => <List.Icon {...p} icon="map-search-outline" />} />
                : shownResults.map((r, i) => (
                  <List.Item key={i} title={r.title} description={r.line} titleNumberOfLines={1} descriptionNumberOfLines={1}
                    left={(p) => <List.Icon {...p} icon="map-marker-outline" />} onPress={() => pick(r)} />
                ))}
            </Surface>
          )}
        </View>

        <FAB icon="crosshairs-gps" label={t('my_location')} loading={locBusy} onPress={() => myLocation()}
          style={styles.fab} color={colors.text} customSize={48} />
      </View>

      <Surface elevation={0} style={[styles.panel, { paddingBottom: insets.bottom + 12 }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
          <Text variant="titleLarge" numberOfLines={2}>
            {finding ? t('addr_finding') : place ? place.title : t('addr_move_pin')}
          </Text>
          {!finding && !!place?.line && <Text variant="bodyMedium" style={{ color: colors.muted }} numberOfLines={2}>{place.line}</Text>}
          <Text variant="titleMedium" style={{ marginTop: 6 }}>{t('addr_label')}</Text>
          <View style={styles.chips}>
            {KINDS.map((k) => (
              <Chip key={k.kind} icon={k.icon} selected={kind === k.kind} showSelectedOverlay mode="outlined"
                style={kind === k.kind ? styles.chipOn : undefined} textStyle={{ fontSize: 16 }}
                onPress={() => setKind(k.kind)}>{t(k.key)}</Chip>
            ))}
          </View>
          <TextInput mode="outlined" label={t('addr_name')} value={name} onChangeText={setName} maxLength={40} />
          <TextInput mode="outlined" label={t('addr_landmark')} value={landmark} onChangeText={setLandmark} maxLength={80} />
          {!first && (
            <Checkbox.Item label={t('addr_default')} status={isDefault ? 'checked' : 'unchecked'}
              onPress={() => setIsDefault(!isDefault)} position="leading" style={{ paddingHorizontal: 0 }} />
          )}
          {err && <HelperText type="error">{t(err)}</HelperText>}
          <BigButton icon="check" loading={saving} disabled={!place || finding || saving} onPress={save}>{t('addr_save')}</BigButton>
        </ScrollView>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  pinWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 12, gap: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  search: { flex: 1, backgroundColor: colors.surface, borderRadius: radius, borderWidth: 1, borderColor: colors.border },
  results: { backgroundColor: colors.surface, borderRadius: radius, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  fab: { position: 'absolute', right: 16, bottom: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  panel: {
    maxHeight: '55%', backgroundColor: colors.surface, borderTopLeftRadius: radius + 8, borderTopRightRadius: radius + 8,
    borderTopWidth: 1, borderColor: colors.border, padding: 16, marginTop: -16,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipOn: { borderColor: colors.primary, borderWidth: 1.5 },
});
