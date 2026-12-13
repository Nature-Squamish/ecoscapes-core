// In short: Reads a typed or pasted latitude and longitude.

/** A place as [lng, lat], from text such as "49.95, -123.15",
 *  "49.95° N 123.15° W" or "N 49° 57' 3\" W 123° 9'". Latitude first unless
 *  the letters say otherwise. `limit` ([[west, south], [east, north]]) puts
 *  right a longitude typed without its minus sign. Null if it isn't a place. */
export function parseCoords(text: string, limit?: [number[], number[]]): [number, number] | null {
  const t = text.trim().toUpperCase().replace(/[′’]/g, "'").replace(/''|[″”]/g, '"').replace(/[º˚]/g, '°');
  const prefixed = /^[NSEW]/.test(t);
  const body = String.raw`(-?\d+(?:\.\d+)?)\s*°?(?:\s*(\d+(?:\.\d+)?)\s*')?(?:\s*(\d+(?:\.\d+)?)\s*")?`;
  const one = new RegExp(prefixed ? String.raw`([NSEW])\s*${body}` : String.raw`${body}(?:\s*([NSEW]))?`, 'g');
  const found = [...t.matchAll(one)];
  if (found.length !== 2 || t.replace(one, '').replace(/[\s,;/]/g, '')) return null;
  const [a, b] = found.map((m) => {
    const [deg, min, sec] = prefixed ? m.slice(2) : m.slice(1, 4);
    const letter = prefixed ? m[1] : m[4];
    const value = Math.abs(Number(deg)) + Number(min ?? 0) / 60 + Number(sec ?? 0) / 3600;
    return { value: deg.startsWith('-') || letter === 'S' || letter === 'W' ? -value : value, letter };
  });
  const lngFirst = a.letter ? 'EW'.includes(a.letter) : Math.abs(a.value) > 90;
  let [lat, lng] = lngFirst ? [b.value, a.value] : [a.value, b.value];
  if (limit && !a.letter && !b.letter) {
    const [[w], [e]] = limit;
    if ((lng < w || lng > e) && -lng >= w && -lng <= e) lng = -lng;
  }
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;
}
