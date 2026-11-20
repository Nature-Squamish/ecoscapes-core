// In short: The colour ramps the Sandbox can paint a score in.
/** The colour ramps the Data Sandbox can draw one score in: five stops, low
 *  score to high, as 0..255 RGB. Each starts close to the ground's own dark,
 *  so a poor fit recedes into the basemap and a good one stands out of it;
 *  the brightest stop is also the best places' pins. The two-score key keeps
 *  its own nine colours. */
export type Palette = { id: string; name: string; stops: [number, number, number][] };

export const PALETTES: Palette[] = [
  { id: 'ember', name: 'Ember', stops: [[44, 24, 22], [112, 28, 28], [190, 54, 26], [240, 122, 32], [255, 216, 124]] },
  { id: 'gold', name: 'Gold', stops: [[45, 35, 24], [111, 71, 18], [180, 110, 15], [233, 158, 31], [255, 221, 128]] },
  { id: 'glacier', name: 'Glacier', stops: [[8, 0, 29], [21, 10, 78], [37, 22, 125], [42, 44, 163], [75, 87, 191]] },
  { id: 'fireweed', name: 'Fireweed', stops: [[124, 18, 163], [158, 83, 191], [184, 114, 223], [193, 159, 232], [212, 204, 237]] },
  { id: 'lupin', name: 'Lupin', stops: [[92, 64, 140], [122, 92, 172], [150, 122, 200], [180, 158, 222], [214, 202, 240]] },
  { id: 'forrest', name: 'Forrest', stops: [[2, 15, 4], [16, 73, 17], [47, 122, 38], [91, 163, 68], [144, 182, 121]] },
  { id: 'clear', name: 'Clear sight', stops: [[52, 22, 70], [62, 82, 140], [34, 144, 140], [96, 200, 98], [248, 228, 48]] },
  { id: 'jungle', name: 'Jungle', stops: [[19, 34, 18], [66, 76, 28], [128, 121, 34], [200, 130, 30], [243, 115, 33]] },
];

/** Sets of colours that tell apart, for a layer of categories drawn in
 *  something other than its own colours (/map/'s legend, a story's map:
 *  line): the first Okabe and Ito's, kind to colour-blind eyes. */
export const COLOUR_SETS: { id: string; name: string; colours: string[] }[] = [
  { id: 'distinct', name: 'Distinct', colours: ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#0072b2', '#d55e00', '#cc79a7', '#ffffff', '#999999'] },
  { id: 'bold', name: 'Bold', colours: ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac'] },
  { id: 'soft', name: 'Soft', colours: ['#8dd3c7', '#ffffb3', '#bebada', '#fb8072', '#80b1d3', '#fdb462', '#b3de69', '#fccde5', '#d9d9d9', '#bc80bd', '#ccebc5', '#ffed6f'] },
];

/** A layer's look written inverted: its scheme run the other way, high to
 *  low (a set's colours in reverse order). In a story's map: line it's the
 *  scheme's id with this after it, "glacier-inverted". */
export const INVERTED = '-inverted';
/** A look as its scheme's id and whether it runs the other way. */
export const splitLook = (look: string) =>
  look.endsWith(INVERTED) ? { id: look.slice(0, -INVERTED.length), inverted: true } : { id: look, inverted: false };

export const paletteById = (id: string | null) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

export const rgb = (c: number[]) => `rgb(${c.map(Math.round).join(',')})`;
