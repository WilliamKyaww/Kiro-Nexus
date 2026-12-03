// Names and descriptions of the palettes (run 6). The colours are tokens in styles.css,
// keyed on [data-theme][data-palette]; a preview is an element with its own pair.
import type { Appearance } from "@nexus/schema";

export interface PaletteInfo<Id extends string> { id: Id; name: string; description: string }

export const LIGHT: Array<PaletteInfo<Appearance["light"]>> = [
  { id: "porcelain", name: "Porcelain", description: "Pale zinc shell, white work panel and an iris accent. The default." },
  { id: "linen", name: "Linen", description: "Warm sand shell, cream work panel and a deep teal accent." },
  { id: "mist", name: "Mist", description: "Blue-grey shell, pale blue work panel and an ocean-blue accent." },
];

export const DARK: Array<PaletteInfo<Appearance["dark"]>> = [
  { id: "graphite", name: "Graphite", description: "Neutral graphite layers with a soft iris accent. The default." },
  { id: "midnight", name: "Midnight", description: "Deep navy layers with an azure accent." },
  { id: "plum", name: "Plum", description: "Aubergine layers with an orchid accent." },
];
