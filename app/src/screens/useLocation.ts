import { useState } from 'react';
import * as Location from 'expo-location';

export type Loc = { lat: number; lng: number; address: string };

export function useMyLocation() {
  const [loc, setLoc] = useState<Loc | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function fetchLoc() {
    setBusy(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setError('loc_denied'); return; }
      const p = await Location.getCurrentPositionAsync({});
      let address = '';
      try {
        const [a] = await Location.reverseGeocodeAsync(p.coords);
        if (a) address = [a.name, a.district, a.city].filter(Boolean).join(', ');
      } catch {}
      setLoc({ lat: p.coords.latitude, lng: p.coords.longitude, address });
    } catch {
      setError('loc_error');
    } finally {
      setBusy(false);
    }
  }
  return { loc, busy, error, fetchLoc };
}
