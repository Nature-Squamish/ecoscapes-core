// In short: Builds every file address in one place, so the site works at the top of a
// domain or under a folder, and big map files come from the tile host.
const root = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Prefix a site-absolute path with the configured base, so the same content
 *  works at the domain root and under a GitHub Pages project path. */
export const asset = (p: string) => `${root}/${p.replace(/^\//, '')}`;

const tilesBase = (import.meta.env.PUBLIC_TILES_BASE ?? '').replace(/\/$/, '');
/** Which upload of the map files this build goes with: a hash of
 *  what <portal>/layers.index.json says is in the bucket (astro.config.mjs), added to every
 *  address on the tile host. A file replaced there keeps its name, and is
 *  cached for a day by browsers and the host's edge; with this, a build made
 *  after an upload asks for it at an address nothing has cached, so a page
 *  never reads an old file with the new build's settings for it. */
const tilesVersion = (import.meta.env.PUBLIC_TILES_VERSION ?? '') as string;
/** A file on the tile host. Only the layers' and outlines' files carry the
 *  version: they keep their names when replaced. The base map, terrain and
 *  fonts get a new name when they change (a new base map, a new file), so
 *  they keep one address -- and their cached copies -- whatever is uploaded. */
const onHost = (path: string, versioned = false) => `${tilesBase}/${path}${versioned && tilesVersion ? `?v=${tilesVersion}` : ''}`;

/** Where this version's layer files sit on the tile host: their own folder
 *  (portal.md's tiles: folder, v2/; v1's, at values/, were taken off on 31
 *  Oct 2026). The basemap, terrain
 *  and fonts sit at the top. Keep in step with npm run layer -- upload. */
export const VALUES_ON_HOST = `${__TILES_FOLDER__}values/`;
/** The outline files (shared/tools/build-outlines.py), beside them. */
export const OUTLINES_ON_HOST = `${__TILES_FOLDER__}outlines/`;

/** A map file (a /tiles/... .pmtiles, or a Data Sandbox layer's .sample.webp): from the tile host when
 *  PUBLIC_TILES_BASE is set -- the R2 bucket, at the same path less /tiles,
 *  layers under VALUES_ON_HOST (npm run layer -- upload) -- or from
 *  public/tiles on this site when not, as in dev. Too big for GitHub Pages;
 *  the fonts stay on the site. */
export const tile = (p: string) => {
  if (!tilesBase || !p.startsWith('/tiles/')) return asset(p);
  const rest = p.slice('/tiles/'.length);
  if (rest.startsWith('values/')) return onHost(`${VALUES_ON_HOST}${rest.slice('values/'.length)}`, true);
  if (rest.startsWith('outlines/')) return onHost(`${OUTLINES_ON_HOST}${rest.slice('outlines/'.length)}`, true);
  return onHost(rest);
};

type WallData = { dir: string; full?: string; ext: string; dates: string[] };

/** Every tile on the closing panel's wall, oldest first -- the dates are the
 *  filenames, so sorting them as strings is sorting them chronologically. */
export const wallTiles = (wall: WallData) =>
  [...wall.dates].sort().map((date) => ({
    date,
    src: `${wall.dir}/${date}.${wall.ext}`,
    full: wall.full ? `${wall.full}/${date}.${wall.ext}` : `${wall.dir}/${date}.${wall.ext}`,
  }));

/** Every URL a location needs in order to work offline. */
export const locationAssets = (loc: {
  data: {
    pano: { src: string; card?: string };
    wall?: WallData;
  };
}) => {
  const { pano, wall } = loc.data;
  const urls = [asset(pano.src)];
  if (pano.card) urls.push(asset(pano.card));
  if (wall) {
    for (const tile of wallTiles(wall)) {
      urls.push(asset(tile.src));
      if (tile.full !== tile.src) urls.push(asset(tile.full));
    }
  }
  return urls;
};
