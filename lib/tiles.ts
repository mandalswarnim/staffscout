// Map tiles without a map library: which 256px tiles cover a view, and where a point lands in it.
// Tiles come from OpenStreetMap by default (light use, with attribution). For more traffic, set
// NEXT_PUBLIC_MAP_TILES to a provider's template, e.g. https://api.maptiler.com/maps/streets/{z}/{x}/{y}.png?key=...

export type Pt = { lat: number; lon: number };
export type Tile = { key: string; url: string; x: number; y: number };

const SIZE = 256;
export const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || "© OpenStreetMap contributors";

/** Web Mercator pixel position at a zoom level. */
export function world(p: Pt, z: number): { x: number; y: number } {
  const scale = SIZE * 2 ** z;
  const lat = Math.max(-85, Math.min(85, p.lat)) * (Math.PI / 180);
  return {
    x: ((p.lon + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * scale,
  };
}

export function unworld(x: number, y: number, z: number): Pt {
  const scale = SIZE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return { lon: (x / scale) * 360 - 180, lat: (180 / Math.PI) * Math.atan(Math.sinh(n)) };
}

/** A view of `w`×`h` pixels centred on `c`: its tiles, and a function placing points in it. */
export function view(c: Pt, z: number, w: number, h: number) {
  const mid = world(c, z);
  const left = mid.x - w / 2;
  const top = mid.y - h / 2;
  const max = 2 ** z;
  const tiles: Tile[] = [];
  for (let tx = Math.floor(left / SIZE); tx <= Math.floor((left + w) / SIZE); tx++) {
    for (let ty = Math.floor(top / SIZE); ty <= Math.floor((top + h) / SIZE); ty++) {
      if (ty < 0 || ty >= max) continue;
      const wx = ((tx % max) + max) % max;
      tiles.push({
        key: `${z}/${tx}/${ty}`,
        url: TILE_URL.replace("{z}", String(z)).replace("{x}", String(wx)).replace("{y}", String(ty)),
        x: Math.round(tx * SIZE - left),
        y: Math.round(ty * SIZE - top),
      });
    }
  }
  const place = (p: Pt) => {
    const at = world(p, z);
    return { x: Math.round(at.x - left), y: Math.round(at.y - top) };
  };
  return { tiles, place, size: SIZE };
}

/** The closest zoom (10–16) that fits every point in the view with some margin, and its centre. */
export function fit(points: Pt[], w: number, h: number, pad = 32): { centre: Pt; zoom: number } {
  if (!points.length) return { centre: { lat: 51.5074, lon: -0.1278 }, zoom: 11 };
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const centre = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: (Math.min(...lons) + Math.max(...lons)) / 2 };
  for (let z = 16; z > 10; z--) {
    const a = world({ lat: Math.max(...lats), lon: Math.min(...lons) }, z);
    const b = world({ lat: Math.min(...lats), lon: Math.max(...lons) }, z);
    if (b.x - a.x <= w - pad * 2 && b.y - a.y <= h - pad * 2) return { centre, zoom: z };
  }
  return { centre, zoom: 10 };
}
