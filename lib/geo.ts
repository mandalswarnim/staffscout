// Places, postcodes and distances. Lookups use postcodes.io (free, no key, Ordnance Survey data).

export type Point = { lat: number; lon: number };

export const LONDON: Point = { lat: 51.5074, lon: -0.1278 };

// Areas people text ("security in Shoreditch"), with their postcode district for job boards
// and a centre point for the venue store.
export const AREAS: Record<string, Point & { outcode: string }> = {
  shoreditch: { outcode: "EC2A", lat: 51.5265, lon: -0.0786 },
  soho: { outcode: "W1D", lat: 51.5136, lon: -0.1365 },
  mayfair: { outcode: "W1K", lat: 51.51, lon: -0.1474 },
  westminster: { outcode: "SW1", lat: 51.4975, lon: -0.1357 },
  kensington: { outcode: "W8", lat: 51.501, lon: -0.193 },
  camden: { outcode: "NW1", lat: 51.539, lon: -0.1426 },
  southwark: { outcode: "SE1", lat: 51.5035, lon: -0.096 },
  "canary wharf": { outcode: "E14", lat: 51.5054, lon: -0.0235 },
  city: { outcode: "EC2", lat: 51.5155, lon: -0.0922 },
  islington: { outcode: "N1", lat: 51.5362, lon: -0.1031 },
  "covent garden": { outcode: "WC2", lat: 51.5117, lon: -0.124 },
  marylebone: { outcode: "W1U", lat: 51.5203, lon: -0.1537 },
  paddington: { outcode: "W2", lat: 51.5154, lon: -0.1755 },
  hackney: { outcode: "E8", lat: 51.545, lon: -0.0553 },
  brixton: { outcode: "SW9", lat: 51.4613, lon: -0.1156 },
  greenwich: { outcode: "SE10", lat: 51.4826, lon: -0.0077 },
  stratford: { outcode: "E15", lat: 51.5416, lon: -0.0034 },
};

const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

/** "w1f8jb" → "W1F 8JB"; undefined when it isn't a full UK postcode. */
export function cleanPostcode(text?: string): string | undefined {
  const m = text?.match(POSTCODE);
  return m ? `${m[1]} ${m[2]}`.toUpperCase() : undefined;
}
export const outcodeOf = (postcode?: string) => cleanPostcode(postcode)?.split(" ")[0];

export function km(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function postcodesIo(path: string, body?: unknown, timeoutMs = 8000): Promise<any> {
  try {
    const res = await fetch(`https://api.postcodes.io${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? ((await res.json()) as any).result : null;
  } catch {
    return null;
  }
}

/** Full postcodes → point and district, 100 per request. Unknown postcodes are left out. */
export async function geocode(postcodes: string[]): Promise<Map<string, Point & { outcode: string }>> {
  const out = new Map<string, Point & { outcode: string }>();
  const unique = [...new Set(postcodes.map(cleanPostcode).filter(Boolean) as string[])];
  for (let i = 0; i < unique.length; i += 100) {
    const result = await postcodesIo("/postcodes", { postcodes: unique.slice(i, i + 100) });
    for (const r of result ?? []) {
      if (r.result) out.set(cleanPostcode(r.query)!, { lat: r.result.latitude, lon: r.result.longitude, outcode: r.result.outcode });
    }
  }
  return out;
}

/** Points → nearest postcode district (within 2km), 100 per request. */
export async function districts(points: Point[]): Promise<(string | undefined)[]> {
  const out: (string | undefined)[] = [];
  for (let i = 0; i < points.length; i += 100) {
    const batch = points.slice(i, i + 100);
    const result = await postcodesIo("/postcodes", {
      geolocations: batch.map((p) => ({ latitude: p.lat, longitude: p.lon, radius: 2000, limit: 1 })),
    });
    batch.forEach((_, j) => out.push(result?.[j]?.result?.[0]?.outcode));
  }
  return out;
}

/** The centre of an area someone texted: a known area, a postcode district, or a place name. */
export async function placeCentre(area: string, timeoutMs = 2500): Promise<Point | null> {
  const name = area.split(",")[0].trim().toLowerCase();
  if (!name || name === "london") return null;
  if (AREAS[name]) return AREAS[name];
  if (OUTCODE.test(name)) {
    const r = await postcodesIo(`/outcodes/${encodeURIComponent(name)}`, undefined, timeoutMs);
    return r ? { lat: r.latitude, lon: r.longitude } : null;
  }
  const places = await postcodesIo(`/places?q=${encodeURIComponent(name)}&limit=5`, undefined, timeoutMs);
  // Prefer a place inside Greater London.
  const p = (places ?? []).find((x: any) => km(LONDON, { lat: x.latitude, lon: x.longitude }) < 35);
  return p ? { lat: p.latitude, lon: p.longitude } : null;
}
