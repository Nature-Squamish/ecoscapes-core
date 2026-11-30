// In short: The words on a post's last page (Take this with you), and where
// they come from: the post's own closing:, else the portal's (portal.md
// closing:), else these. Field by field, so a post can change just one.

export type ClosingWords = {
  eyebrow: string; title: string; body: string; note: string; action: string; install: string;
  stories: string; about: string;
  /** Where the About button goes; no button without one. */
  about_link?: string;
};

/** The house words, for a portal that says none of its own. */
export const HOUSE_CLOSING: ClosingWords = {
  eyebrow: 'Keep going',
  title: 'Take this with you',
  body: 'What you just did here (stand still, look properly, notice what has changed, tell its story) works anywhere. Add this website to your home screen, and pick it back up the next time you have a story to share.',
  note: 'Keep an eye out for more posts. Each one tells a unique and changing story of this landscape.',
  action: 'Explore the map',
  install: 'Add to home',
  stories: 'More Stories',
  about: 'About Us',
};

/** The words a post's last page shows. */
export const closingWords = (portal?: Partial<ClosingWords>, post?: Partial<ClosingWords>): ClosingWords => ({ ...HOUSE_CLOSING, ...portal, ...post });
