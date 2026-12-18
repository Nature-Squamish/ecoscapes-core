// In short: Types for the values the build puts into the code (the portal folder, its tiles folder, its protected areas layer), and for the portal files it may fill in.
/** The portal folder this build is for, from the repo (astro.config.mjs). */
declare const __PORTAL_DIR__: string;
declare const __TILES_FOLDER__: string;
/** The id of the portal's protected areas layer (portal.md's protected:). */
declare const __PROTECTED_LAYER__: string;

/** The portal's first page, Home or the Map (shared/tools/portal-files.mjs). */
declare module '@portal-first-page' {
  const FirstPage: (props: Record<string, never>) => unknown;
  export default FirstPage;
}

// The portal's files that the build may make up or fill in with a default
// (shared/tools/portal-files.mjs): said here, as the example portal's own,
// which the types would otherwise come from, may be missing or only part of it.
/** The map's headings: layers.index.json's, with themes.json's words. */
declare module '@portal/themes.json' {
  const themes: { id: string; name: string; part?: string; description?: string; subthemes: { id: string; name: string }[] }[];
  export default themes;
}
declare module '@portal/outlines.json' {
  const outlines: { files: Record<string, object>; outlines: import('../shared/lib/layers').OutlineEntry[] };
  export default outlines;
}
/** Given its own type by the page that reads it, as are the next two. */
declare module '@portal/map-names.json' {
  const value: { names: unknown[] };
  export default value;
}
declare module '@portal/connections.json' {
  const connections: object;
  export default connections;
}
declare module '@portal/targets.json' {
  const targets: object[];
  export default targets;
}
declare module '@portal/sandbox-presets.json' {
  const presets: object[];
  export default presets;
}
// The boundaries thinned for the story pages (shared/tools/thin-boundaries.mjs), as text.
declare module '@portal/boundaries.geojson?raw&thin' {
  const text: string;
  export default text;
}
// The boundaries with the boundaries/ folders' files added (shared/tools/boundary-folders.mjs), as text.
declare module '@portal/boundaries.geojson?raw&all' {
  const text: string;
  export default text;
}
