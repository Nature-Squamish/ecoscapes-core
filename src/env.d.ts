// In short: Types for the values the build puts into the code (the portal folder, its tiles folder, its protected areas layer).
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
