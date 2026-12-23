// In short: A story's site add-on in the Story Director: the 360° photo that
// opens the story at a post, where sharing a photo ends it
// (story/<name>/site.md). Switched on beside the story's name; its settings
// kept with the draft. Where it is (the map clicked, the photo's own GPS, or
// another site's spot), the 360° photo (shrunk here to 4096 x 2048, with a
// 1200 x 600 card), which way is north, the view it opens on (the hero still
// is framed the same way), its words and its markers, set in a 360° viewer
// laid over the story. Download and Save to portal put it in the story's
// folder (siteFiles); without the photo and its words it says what's missing
// instead (siteMissing).
import { stringify } from 'yaml';
import { allFiles, putFile } from '../shared/story/local-media';
import { esc } from './state';

export type Marker = { yaw: number; pitch: number; title: string; body?: string; [k: string]: unknown };
export type Site = {
  on: boolean;
  title: string;
  place: string;
  intro: string;
  caption: string;
  /** The day it went up, YYYY-MM-DD; today if left empty. */
  installed: string;
  lat?: number;
  lng?: number;
  /** Where the drone was, from the photo's own GPS (or the site's site.md). */
  drone?: { lat: number; lng: number; altitude: number };
  /** Where true north is on the photo's own scale (site.md pano.north). */
  north: number;
  /** The view it opens on, as a bearing and a tilt. */
  yaw: number;
  pitch: number;
  /** The hero still's framing (bearing, tilt, vertical field of view). */
  hero: { yaw: number; pitch: number; vfov: number };
  markers: Marker[];
  /** The photo: 'kept' when added here (this browser), else where the portal has it. */
  photo?: string;
  /** Which kept photo is this site's (keptNames); none for one kept before each had its own. */
  keptAs?: string;
  /** The rest of a site.md opened here, kept as it was (the photo prompt). */
  extra?: Record<string, unknown>;
};
/** A site the portal has: its folder's name and its site.md's settings. */
export type PortalSite = { name: string; data: Record<string, any> };

const MEDIA = (name: string) => `/media/stories/${name}/`;
const PHOTO = 'pano.jpg', CARD = 'pano-card.jpg';
/** The names a site's kept photo and its card are under in this browser. In
 *  the story's folder they're always PHOTO and CARD. */
export const keptNames = (s: Pick<Site, 'keptAs'>): [string, string] => (s.keptAs ? [`pano-${s.keptAs}.jpg`, `pano-card-${s.keptAs}.jpg`] : [PHOTO, CARD]);
const deg = (r: number) => (r * 180) / Math.PI, rad = (d: number) => (d * Math.PI) / 180;
const turn = (d: number) => Math.round((((d % 360) + 360) % 360) * 10) / 10;
const r1 = (n: number) => Math.round(n * 10) / 10;
const today = () => new Date().toISOString().slice(0, 10);

export function emptySite(): Site {
  return { on: true, title: '', place: '', intro: '', caption: '', installed: '', north: 0, yaw: 0, pitch: 0, hero: { yaw: 0, pitch: 0, vfov: 75 }, markers: [] };
}

/** A site the portal has, as the Director keeps it. */
export function siteFrom(s: PortalSite, base: string): Site {
  const d = s.data, p = d.pano ?? {};
  const installed = d.installed instanceof Date ? d.installed.toISOString().slice(0, 10) : String(d.installed ?? '');
  return {
    on: true,
    title: d.title ?? '',
    place: d.place ?? '',
    intro: String(d.intro ?? '').trim(),
    caption: p.caption ?? '',
    installed,
    lat: d.lat,
    lng: d.lng,
    drone: p.drone,
    north: p.north ?? 0,
    yaw: p.startYaw ?? 0,
    pitch: p.startPitch ?? 0,
    hero: { yaw: d.hero?.yaw ?? p.startYaw ?? 0, pitch: d.hero?.pitch ?? p.startPitch ?? 0, vfov: d.hero?.vfov ?? 75 },
    markers: (p.markers ?? []).map((m: Marker) => ({ ...m })),
    photo: `${base.replace(/\/$/, '')}${MEDIA(s.name)}${PHOTO}`,
    extra: d,
  };
}

/** What the site still needs before it can be saved, said plainly. */
export function siteMissing(s: Site): string[] {
  const need: string[] = [];
  if (!s.photo) need.push('its 360° photo');
  if (s.lat === undefined || s.lng === undefined) need.push('where it is');
  if (!s.title.trim()) need.push('a title');
  if (!s.place.trim()) need.push('a place line');
  if (!s.intro.trim()) need.push('its opening words');
  if (!s.caption.trim()) need.push('a caption for the photo');
  return need;
}

/** The site's site.md: what the Director sets, over the rest of the one it opened. */
export function siteMd(s: Site, name: string): string {
  const x = structuredClone(s.extra ?? {}) as Record<string, any>;
  delete x.story;
  const at = MEDIA(name);
  const pano = {
    ...(x.pano ?? {}),
    src: `${at}${PHOTO}`,
    card: `${at}${CARD}`,
    caption: s.caption.trim(),
    north: r1(s.north),
    startYaw: turn(s.yaw),
    startPitch: r1(s.pitch),
    ...(s.drone ? { drone: s.drone } : {}),
    markers: s.markers.map((m) => ({ ...m, yaw: turn(m.yaw), pitch: r1(m.pitch), title: m.title.trim() || 'Untitled', ...(m.body?.trim() ? { body: m.body.trim() } : { body: undefined }) })),
  };
  if (!pano.markers.length) delete (pano as any).markers;
  const out = {
    title: s.title.trim(),
    ...(x.published !== undefined ? { published: x.published } : {}),
    place: s.place.trim(),
    installed: s.installed.trim() || today(),
    lat: s.lat,
    lng: s.lng,
    intro: s.intro.trim(),
    hero: { ...(x.hero ?? {}), src: `${at}hero.jpg`, yaw: turn(s.hero.yaw), pitch: r1(s.hero.pitch), vfov: r1(s.hero.vfov) },
    pano,
  };
  for (const k of ['title', 'published', 'place', 'installed', 'lat', 'lng', 'intro', 'hero', 'pano']) delete x[k];
  // YAML 1.1 so a date stays a word when read back.
  return `---\n${stringify({ ...out, ...x }, { version: '1.1', lineWidth: 80 })}---\n`;
}

/** The site's own files for its folder: site.md, and the photo and its card
 *  (kept here, or fetched from the portal). */
export async function siteFiles(s: Site, name: string): Promise<{ name: string; data: Uint8Array }[]> {
  const enc = new TextEncoder();
  const files = [{ name: 'site.md', data: enc.encode(siteMd(s, name)) }];
  const kept = await allFiles('site');
  for (const [i, f] of [PHOTO, CARD].entries()) {
    const here = s.photo === 'kept' ? kept.find((k) => k.name === keptNames(s)[i])?.blob : await fetch(s.photo!.replace(/[^/]+$/, f)).then((r) => (r.ok ? r.blob() : undefined), () => undefined);
    if (!here) throw new Error(`The site’s ${f === PHOTO ? '360° photo' : 'photo card'} couldn’t be found. Add the photo again.`);
    files.push({ name: f, data: new Uint8Array(await here.arrayBuffer()) });
  }
  return files;
}

/** The address last made for a kept photo, and which file it was of. */
let shownKept = { of: '', url: '' };
/** The photo's URL to show it from: kept in this browser, or the portal's.
 *  The same address while the file is the same, so it isn't loaded again. */
async function photoUrl(s: Site): Promise<string | null> {
  if (!s.photo) return null;
  if (s.photo !== 'kept') return s.photo;
  const name = keptNames(s)[0];
  const f = (await allFiles('site')).find((k) => k.name === name);
  if (!f) return null;
  const of = `${name}|${f.added}`;
  if (shownKept.of !== of) {
    if (shownKept.url) URL.revokeObjectURL(shownKept.url);
    shownKept = { of, url: URL.createObjectURL(f.blob) };
  }
  return shownKept.url;
}

// ---- The photo, made ready here ----

/** Where a DJI drone's photo says it was taken: its EXIF GPS. */
function gpsOf(buf: ArrayBuffer): { lat: number; lng: number; altitude: number } | null {
  const v = new DataView(buf);
  if (v.getUint16(0) !== 0xffd8) return null;
  let o = 2;
  while (o + 4 < v.byteLength) {
    const mark = v.getUint16(o), len = v.getUint16(o + 2);
    if (mark === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return tiffGps(v, o + 10);
    if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return null;
    o += 2 + len;
  }
  return null;
}
function tiffGps(v: DataView, t: number) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (p: number) => v.getUint16(t + p, le), u32 = (p: number) => v.getUint32(t + p, le);
  const entries = (ifd: number) => Array.from({ length: u16(ifd) }, (_, i) => ifd + 2 + i * 12);
  const gpsAt = entries(u32(4)).find((e) => u16(e) === 0x8825);
  if (gpsAt === undefined) return null;
  const tags: Record<number, number> = {};
  for (const e of entries(u32(gpsAt + 8))) tags[u16(e)] = e;
  const rat = (p: number) => u32(p) / (u32(p + 4) || 1);
  const dms = (tag: number) => (tags[tag] === undefined ? NaN : ((p) => rat(p) + rat(p + 8) / 60 + rat(p + 16) / 3600)(u32(tags[tag] + 8)));
  const ref = (tag: number) => (tags[tag] === undefined ? '' : String.fromCharCode(v.getUint8(t + tags[tag] + 8)));
  let lat = dms(2), lng = dms(4);
  if (!isFinite(lat) || !isFinite(lng)) return null;
  if (ref(1) === 'S') lat = -lat;
  if (ref(3) === 'W') lng = -lng;
  const alt = tags[6] === undefined ? 0 : rat(u32(tags[6] + 8)) * (tags[5] !== undefined && v.getUint8(t + tags[5] + 8) === 1 ? -1 : 1);
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, altitude: r1(alt) };
}

async function jpegOf(src: ImageBitmap, w: number, h: number, q: number): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  try {
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('the browser couldn’t make the photo'))), 'image/jpeg', q));
  } finally {
    c.width = c.height = 0;
  }
}

/** The stitched 360° photo made ready for phones: 4096 x 2048, and a
 *  1200 x 600 card for the list of sites. Its GPS read first. */
async function preparePano(f: File): Promise<{ keptAs: string; gps: ReturnType<typeof gpsOf>; warn?: string }> {
  const gps = gpsOf(await f.slice(0, 256 * 1024).arrayBuffer());
  const bmp = await createImageBitmap(f);
  try {
    const ratio = bmp.width / bmp.height;
    // A name of its own, so it never takes the place of another site's.
    const keptAs = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const [photo, card] = keptNames({ keptAs });
    await putFile('site', photo, await jpegOf(bmp, 4096, 2048, 0.86));
    await putFile('site', card, await jpegOf(bmp, 1200, 600, 0.82));
    return { keptAs, gps, ...(Math.abs(ratio - 2) > 0.05 ? { warn: `This photo is ${bmp.width} x ${bmp.height}. A 360° photo is twice as wide as it is tall, so it will look stretched.` } : {}) };
  } finally {
    bmp.close();
  }
}

// ---- The part of the Director ----

type Opts = {
  /** The form's place, the viewer's place over the story, and the bar under it. */
  form: HTMLElement;
  view: HTMLElement;
  /** The sites the portal has, and the site's own base URL. */
  sites: PortalSite[];
  base: string;
  /** Changed: kept with the draft. */
  changed(): void;
  note(html: string): void;
  /** The map clicked to place the site: on, or off. */
  pinMode(on: boolean, at: [number, number] | null): void;
};

export function createSite(o: Opts) {
  let s: Site | undefined;
  let open = false, placing = false;
  let viewer: any = null, shownPhoto: string | null = null, makingViewer: Promise<void> | null = null;
  let sel = -1;
  const changed = () => o.changed();

  const field = (label: string, f: string, v: string | number | undefined, more = '') =>
    `<label class="field"><span>${label}</span><input type="text" data-s="${f}" value="${esc(String(v ?? ''))}" ${more}/></label>`;
  const area = (label: string, f: string, v: string, rows = 4) =>
    `<label class="field"><span>${label}</span><textarea data-s="${f}" rows="${rows}" spellcheck="true">${esc(v)}</textarea></label>`;

  function draw() {
    if (!s) return;
    const need = siteMissing(s);
    const others = o.sites.filter((x) => typeof x.data.lat === 'number');
    o.form.innerHTML =
      `<div class="f-head"><span class="f-kind">Site opening</span></div>` +
      (need.length ? `<div class="f-note warn">Before it can be saved as a site, it needs ${esc(list(need))}.</div>` : '<div class="f-note">Ready. Download or Save includes the site’s words and 360° photo.</div>') +
      `<section class="f-sec"><h3>360° photo</h3>` +
      `<p class="say">${s.photo ? 'Shown over the story. Drag it to look around.' : 'Add the stitched 360° photo from the drone. It’s made smaller here, ready for phones.'}</p>` +
      `<div class="btns"><label class="pill"><input type="file" accept="image/jpeg,image/png,image/webp" data-s="photo" hidden />${s.photo ? 'Change the photo' : 'Add the photo'}</label>` +
      (s.photo ? `<button type="button" class="pill" data-s="look">${open ? 'Back to the story' : 'Show the photo'}</button>` : '') +
      `</div></section>` +
      `<section class="f-sec"><h3>Where it is</h3>` +
      `<div class="two">${field('Latitude', 'lat', s.lat, 'inputmode="decimal"')}${field('Longitude', 'lng', s.lng, 'inputmode="decimal"')}</div>` +
      `<div class="btns" style="margin-top:10px"><button type="button" class="pill" data-s="place" aria-pressed="${placing}">${placing ? 'Done' : 'Click the map'}</button>` +
      (s.drone ? `<button type="button" class="pill" data-s="gps">Where the drone was</button>` : '') +
      `</div>` +
      (others.length ? `<label class="field"><span>Or the same spot as</span><select data-s="same"><option value="">Pick a site…</option>${others.map((x) => `<option value="${esc(x.name)}">${esc(x.data.title ?? x.name)}</option>`).join('')}</select></label>` : '') +
      (s.drone ? `<p class="hint">The drone was at ${s.drone.lat}, ${s.drone.lng}, ${s.drone.altitude} m up. A story card that shows this photo flies there.</p>` : '') +
      `</section>` +
      `<section class="f-sec"><h3>Words</h3>` +
      field('Title', 'title', s.title, 'spellcheck="true"') +
      field('Place line', 'place', s.place, 'placeholder="Sea-to-Sky · Squamish, BC" spellcheck="true"') +
      area('Opening words', 'intro', s.intro) +
      field('Photo caption', 'caption', s.caption, 'placeholder="A full turn from …" spellcheck="true"') +
      field('Put up on', 'installed', s.installed, `placeholder="${today()}"`) +
      `</section>` +
      `<section class="f-sec"><h3>Opening view</h3>` +
      `<p class="say">Facing <b>${turn(s.yaw)}°</b>, tilted <b>${r1(s.pitch)}°</b>. North is at <b>${r1(s.north)}</b> on the photo.</p>` +
      `<p class="hint">Show the photo, turn it, then use the buttons under it: one sets the way it opens (and frames the still behind the opening words), one says which way is north. Set north first: moving it later turns every marker with it.</p>` +
      field('North on the photo', 'north', r1(s.north), 'inputmode="decimal"') +
      `</section>` +
      `<section class="f-sec"><h3>Markers</h3>` +
      (s.markers.length ? '' : '<p class="hint">Turn the photo to a feature and use Add a marker under it. Each one opens when the view comes round to it.</p>') +
      s.markers.map((m, k) =>
        `<div class="lyr site-mk${k === sel ? ' sel' : ''}" data-k="${k}"><div class="lyr-top"><input type="text" data-m="title" value="${esc(m.title)}" placeholder="What it is" aria-label="What it is" spellcheck="true" />` +
        `<button type="button" class="pill" data-m="go" title="Turn the photo to it">Show</button><button type="button" class="pill" data-m="drop" title="Remove it">Remove</button></div>` +
        `<label class="field"><span>A line about it</span><input type="text" data-m="body" value="${esc(m.body ?? '')}" spellcheck="true" /></label>` +
        `<p class="hint">At ${turn(m.yaw)}°, ${r1(m.pitch)}° up.</p></div>`).join('') +
      `</section>`;
  }
  const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  // ---- The viewer, over the story ----
  const bar = o.view.querySelector<HTMLElement>('.site-bar')!, mount = o.view.querySelector<HTMLElement>('.site-psv')!;
  const dots = o.view.querySelector<HTMLElement>('.site-dots')!;
  async function showView(on: boolean) {
    open = on && !!s?.photo;
    o.view.hidden = !open;
    if (open) await ensureViewer();
    draw();
  }
  async function ensureViewer() {
    if (!s) return;
    const url = await photoUrl(s);
    if (!url) return;
    if (makingViewer) await makingViewer;
    if (viewer && shownPhoto === url) return;
    makingViewer = (async () => {
      const [{ Viewer }] = await Promise.all([import('@photo-sphere-viewer/core'), import('@photo-sphere-viewer/core/index.css')]);
      if (viewer) {
        await viewer.setPanorama(url, { showLoader: false, transition: false });
      } else {
        viewer = new Viewer({
          container: mount,
          panorama: url,
          navbar: false,
          defaultYaw: rad(s!.yaw),
          defaultPitch: rad(s!.pitch),
          defaultZoomLvl: 0,
          minFov: 32,
          maxFov: 95,
          loadingTxt: '',
          sphereCorrection: { pan: rad(s!.north) },
        });
        viewer.addEventListener('position-updated', placeDots);
        viewer.addEventListener('zoom-updated', placeDots);
        viewer.addEventListener('size-updated', placeDots);
        viewer.addEventListener('ready', placeDots, { once: true });
      }
      shownPhoto = url;
    })();
    await makingViewer;
    makingViewer = null;
  }
  const here = () => {
    const p = viewer.getPosition();
    return { yaw: turn(deg(p.yaw)), pitch: r1(deg(p.pitch)), vfov: r1(Number(viewer.state?.vFov ?? 75)) };
  };
  function placeDots() {
    if (!viewer || !s) return;
    dots.innerHTML = s.markers.map((m, k) => {
      const c = viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw: rad(m.yaw), pitch: rad(m.pitch) });
      const ahead = viewer.dataHelper.isPointVisible?.(viewer.dataHelper.sphericalCoordsToVector3({ yaw: rad(m.yaw), pitch: rad(m.pitch) })) ?? true;
      return ahead && c ? `<button type="button" class="site-dot${k === sel ? ' sel' : ''}" data-k="${k}" style="transform:translate(${c.x}px, ${c.y}px)"><i></i><span>${esc(m.title || 'Untitled')}</span></button>` : '';
    }).join('');
    const p = here();
    bar.querySelector('.site-at')!.textContent = `Facing ${p.yaw}°, tilted ${p.pitch}°`;
  }
  dots.addEventListener('click', (e) => {
    const k = Number((e.target as HTMLElement).closest<HTMLElement>('.site-dot')?.dataset.k ?? -1);
    if (k < 0) return;
    sel = k;
    draw();
    placeDots();
    o.form.querySelector<HTMLInputElement>(`.site-mk[data-k="${k}"] [data-m="title"]`)?.focus();
  });
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
    if (!b || !s || !viewer) return;
    const p = here();
    if (b.dataset.v === 'open') {
      s.yaw = p.yaw;
      s.pitch = p.pitch;
      s.hero = { yaw: p.yaw, pitch: p.pitch, vfov: p.vfov };
      o.note(`It opens facing ${p.yaw}° now, and the still behind its words is framed the same way.`);
    } else if (b.dataset.v === 'north') {
      // North on the photo’s own scale moves by where the view faces (PSV
      // shows the photo turned back by it: bearing = photo yaw - north); every
      // bearing set already moves with it, so each stays on its feature.
      const d = p.yaw > 180 ? p.yaw - 360 : p.yaw;
      s.north = turn(s.north + d);
      s.yaw -= d;
      s.hero.yaw -= d;
      for (const m of s.markers) m.yaw -= d;
      viewer.setOption('sphereCorrection', { pan: rad(s.north) });
      viewer.rotate({ yaw: 0, pitch: rad(p.pitch) });
      o.note('North set. Everything else turned with it.');
    } else if (b.dataset.v === 'mark') {
      s.markers.push({ yaw: p.yaw, pitch: p.pitch, title: '' });
      sel = s.markers.length - 1;
      draw();
      o.form.querySelector<HTMLInputElement>(`.site-mk[data-k="${sel}"] [data-m="title"]`)?.focus();
    } else if (b.dataset.v === 'close') return void showView(false);
    changed();
    draw();
    placeDots();
  });

  // ---- The form ----
  o.form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (!s) return;
    const f = t.dataset.s, m = t.dataset.m;
    if (f && ['title', 'place', 'intro', 'caption', 'installed'].includes(f)) (s as any)[f] = t.value;
    else if (f === 'lat' || f === 'lng' || f === 'north') {
      const n = parseFloat(t.value);
      if (f === 'north') {
        if (!isFinite(n)) return;
        s.north = n;
        viewer?.setOption('sphereCorrection', { pan: rad(n) });
      } else s[f] = isFinite(n) ? n : undefined;
    } else if (m) {
      const k = Number(t.closest<HTMLElement>('.site-mk')?.dataset.k);
      if (s.markers[k]) (s.markers[k] as any)[m] = t.value;
      placeDots();
    } else return;
    changed();
  });
  // The note on what's missing, kept true once a field is left.
  o.form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.s === 'photo') return void addPhoto(t.files?.[0]);
    if (t.dataset.s === 'same' && s) {
      const x = o.sites.find((q) => q.name === t.value);
      if (x) ((s.lat = x.data.lat), (s.lng = x.data.lng), changed());
    }
    draw();
  });
  o.form.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b || !s) return;
    if (b.dataset.s === 'look') return void showView(!open);
    if (b.dataset.s === 'place') return void place(!placing);
    if (b.dataset.s === 'gps' && s.drone) return void ((s.lat = s.drone.lat), (s.lng = s.drone.lng), changed(), draw());
    const k = Number(b.closest<HTMLElement>('.site-mk')?.dataset.k);
    if (b.dataset.m === 'drop') (s.markers.splice(k, 1), (sel = -1), changed(), draw(), placeDots());
    if (b.dataset.m === 'go' && s.markers[k]) {
      sel = k;
      void showView(true).then(() => viewer?.animate({ yaw: rad(s!.markers[k].yaw), pitch: rad(s!.markers[k].pitch), speed: '4rpm' }));
    }
  });
  async function addPhoto(f?: File) {
    if (!f || !s) return;
    o.note('Getting the photo ready…');
    const at = s;
    try {
      const got = await preparePano(f);
      // Another story (and so another site) opened meanwhile: not put on that one.
      if (s !== at) return o.note('You opened another story, so that photo wasn’t added.');
      s.photo = 'kept';
      s.keptAs = got.keptAs;
      if (got.gps) {
        s.drone = got.gps;
        if (s.lat === undefined || s.lng === undefined) ((s.lat = got.gps.lat), (s.lng = got.gps.lng));
      }
      changed();
      o.note(got.warn ? esc(got.warn) : got.gps ? 'Photo added. Its GPS says where the drone was, so the site is placed there too.' : 'Photo added. It had no GPS, so click the map to say where it is.');
      await showView(true);
    } catch (err) {
      o.note(`The photo couldn’t be added: ${esc((err as Error).message || 'the browser couldn’t read it')}.`);
    }
  }
  function place(on: boolean) {
    placing = on;
    if (on) void showView(false);
    o.pinMode(on, s && s.lat !== undefined && s.lng !== undefined ? [s.lng, s.lat] : null);
    draw();
  }

  return {
    /** The site as kept with the draft (undefined: never switched on). */
    get: () => s,
    set(next: Site | undefined) {
      s = next;
      sel = -1;
      if (placing) place(false);
      if (open) void showView(!!s?.on);
      draw();
    },
    /** Switched on or off: on, the portal's own site for this story if it has one. */
    switched(on: boolean, name: string) {
      if (!s) {
        const there = o.sites.find((x) => x.name === name);
        s = there ? siteFrom(there, o.base) : emptySite();
      }
      s.on = on;
      if (!on) (showView(false), placing && place(false));
      changed();
      draw();
    },
    /** The site's page shown in the panel (and the photo over the story, if it has one). */
    show(on: boolean) {
      if (on) (draw(), void showView(!!s?.photo));
      else (placing && place(false), void showView(false));
    },
    placing: () => placing,
    pinFrom(at: [number, number], done: boolean) {
      if (!s || !done) return;
      s.lng = at[0];
      s.lat = at[1];
      changed();
      draw();
    },
    /** The portal has a site by this name. */
    has: (name: string) => o.sites.some((x) => x.name === name),
  };
}
export type SiteUi = ReturnType<typeof createSite>;
