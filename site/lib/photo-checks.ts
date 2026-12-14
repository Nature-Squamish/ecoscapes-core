// In short: That a photo was taken here, just now, before it can be sent.
// When: the camera's own note of when it took it (a JPEG's EXIF
// DateTimeOriginal), else the file's time, within the last few minutes. Where:
// the phone's location, close enough to the post. Neither is proof (a
// determined person can fake both), but together they stop the easy ways
// round: a photo from the camera roll, or one sent from home. The location
// is only compared here, never sent or kept; the site is told how far off,
// and (when it's sent) how long ago. The site holds the phone to its word,
// but it is the phone's word: a check that helps, not a lock.

/** How long ago a photo can have been taken, and still count as now. */
export const FRESH_MINUTES = 15;

/** A JPEG's DateTimeOriginal (or DateTime), as the camera's local time; null
 *  for anything else or a file without one. Reads only the first 128 KB. */
async function exifTime(file: Blob): Promise<Date | null> {
  const buf = new DataView(await file.slice(0, 128 * 1024).arrayBuffer());
  if (buf.byteLength < 4 || buf.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 < buf.byteLength) {
    const marker = buf.getUint16(p), size = buf.getUint16(p + 2);
    if (marker === 0xffe1 && buf.getUint32(p + 4) === 0x45786966) return tiffTime(buf, p + 10);
    if ((marker & 0xff00) !== 0xff00) return null;
    p += 2 + size;
  }
  return null;
}

function tiffTime(v: DataView, t: number): Date | null {
  if (t + 8 > v.byteLength) return null;
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o: number) => v.getUint16(t + o, le), u32 = (o: number) => v.getUint32(t + o, le);
  /** A tag's value in an IFD: an ASCII string's offset, or a pointer. */
  const find = (ifd: number, tag: number) => {
    if (t + ifd + 2 > v.byteLength) return null;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (t + e + 12 > v.byteLength) return null;
      if (u16(e) === tag) return { count: u32(e + 4), at: u32(e + 8) };
    }
    return null;
  };
  const text = (x: { count: number; at: number } | null) => {
    if (!x || t + x.at + x.count > v.byteLength) return null;
    let s = '';
    for (let i = 0; i < x.count - 1; i++) s += String.fromCharCode(v.getUint8(t + x.at + i));
    return s;
  };
  const ifd0 = u32(4);
  const exif = find(ifd0, 0x8769);
  const s = (exif && text(find(exif.at, 0x9003))) || text(find(ifd0, 0x0132));
  const m = s && /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/** When the photo was taken, as best the file says. */
export async function takenAt(file: File): Promise<Date> {
  return (await exifTime(file).catch(() => null)) ?? new Date(file.lastModified);
}

/** Metres between two points. */
export function metres(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** `taken`: when the photo was taken (ms), so how long ago can be worked
 *  out again at the moment it's sent, not only now. */
export type Check = { ok: true; away: number; taken: number } | { ok: false; why: string };

/** The longest the location is waited for, permission prompt and all:
 *  geolocation's own timeout only starts once permission is given, so an
 *  unanswered prompt would otherwise leave the check waiting for ever. */
const LOCATE_MS = 20_000;

/** Whether this photo can be sent from here: taken in the last few minutes,
 *  and the phone within `radius` metres of the post (give or take how sure
 *  the phone is of where it is). `anywhere`: the location not asked (dev). */
export async function checkPhoto(file: File, post: [number, number], radius: number, anywhere = false): Promise<Check> {
  const taken = (await takenAt(file)).getTime();
  const age = (Date.now() - taken) / 1000;
  if (age > FRESH_MINUTES * 60) return { ok: false, why: 'Only a photo taken here, just now, can be added. Take a new one with the camera.' };
  if (anywhere) return { ok: true, away: 0, taken };
  if (!('geolocation' in navigator)) return { ok: false, why: "This phone can't say where it is, so we can't check you're at the post." };
  const at = await new Promise<GeolocationPosition | GeolocationPositionError | null>((res) => {
    setTimeout(() => res(null), LOCATE_MS);
    navigator.geolocation.getCurrentPosition(res, res, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
  if (!at) return { ok: false, why: "We couldn't find where you are. Check the page is allowed your location, then try again." };
  if (!('coords' in at)) {
    return { ok: false, why: at.code === at.PERMISSION_DENIED
      ? "To add a photo, allow this page your location. It's only used to check you're at the post, and isn't kept."
      : "We couldn't find where you are. Try again in a moment, out in the open." };
  }
  const away = metres([at.coords.latitude, at.coords.longitude], post);
  if (away > radius + Math.min(at.coords.accuracy, 150)) {
    return { ok: false, why: `You need to be at the post to add a photo here. This phone is about ${away < 2000 ? `${Math.round(away / 10) * 10} m` : `${Math.round(away / 1000)} km`} away.` };
  }
  return { ok: true, away: Math.round(away), taken };
}
