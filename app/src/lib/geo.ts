// Photon geocoder (komoot): free, no key. https://photon.komoot.io
const PHOTON = 'https://photon.komoot.io';

// OpenFreeMap vector style (free, no key). Attribution (OpenFreeMap / OpenStreetMap contributors) is in the style.
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export type Place = { lat: number; lng: number; title: string; line: string };
export const PUNE = { lat: 18.5204, lng: 73.8567 };

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
};

function toPlace(f: Feature): Place {
  const p = f.properties;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const title = p.name || street || p.district || p.city || '';
  const line = [p.name ? street : '', p.locality, p.district, p.city, p.state]
    .filter((x, i, a) => !!x && x !== title && a.indexOf(x) === i)
    .join(', ');
  return { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], title, line };
}

export async function searchPlaces(q: string, near?: { lat: number; lng: number }, signal?: AbortSignal): Promise<Place[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : '';
  const r = await fetch(`${PHOTON}/api/?q=${encodeURIComponent(q)}${bias}&limit=6`, { signal });
  if (!r.ok) return [];
  const j = (await r.json()) as { features?: Feature[] };
  return (j.features ?? []).map(toPlace);
}

export async function reversePlace(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const r = await fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lng}`, { signal });
  if (!r.ok) return null;
  const j = (await r.json()) as { features?: Feature[] };
  const f = j.features?.[0];
  return f ? { ...toPlace(f), lat, lng } : null;
}

export const placeText = (p: Place) => [p.title, p.line].filter(Boolean).join(', ');

/** Id of the address saved last on the address screen; booking flow selects it on return. */
export const lastSaved: { id: number | null } = { id: null };
