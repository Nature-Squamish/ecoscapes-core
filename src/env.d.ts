/** The portal folder this build is for, from the repo (astro.config.mjs). */
declare const __PORTAL_DIR__: string;
declare const __TILES_FOLDER__: string;

/** The portal's first page, Home or the Map (shared/tools/portal-files.mjs). */
declare module '@portal-first-page' {
  const FirstPage: (props: Record<string, never>) => unknown;
  export default FirstPage;
}
