// Settings shared by the view, the look and the settings tab.

export interface CustomFont { name: string; source: "google" | "local"; spec?: string }

export interface DictatSettings {
  // where lookups open
  openIn: "right" | "tab" | "split";
  // appearance
  accent: string;
  bg: string;               // "theme" (Obsidian's own colours) or a #hex
  autoDark: boolean;        // custom background: switch to dark when Obsidian is dark
  h2Style: "rule" | "hairline" | "none";
  // typography
  webfonts: boolean;
  bodyFont: string;         // built-in key, or "custom:<Family>"
  koFont: string;
  zhFont: string;
  jaFont: string;
  customFonts: CustomFont[];
  cjkStyle: "sans" | "serif";
  hantFont: boolean;
  fontSize: number;
  lineHeight: number;
  width: number;
  // layout
  preferred: string[];
  moveToTop: boolean;
  collapseAbove: number;
  toc: "always" | "multi" | "never";
  hideTranslations: boolean;
  hideEtyTree: boolean;
  hideDescendants: boolean;
  hideAnagrams: boolean;
  quoteMode: "open" | "collapsed" | "hidden";
  quoteStyle: "compact" | "full";
  nymsMode: "open" | "collapsed" | "hidden";
  // CJK
  boxCharSize: number;
  cjkRomanization: boolean;
  // missing pages
  lowercaseMissing: boolean;
  // Korean / Naver
  naverMissing: boolean;
  naverBanner: boolean;
  naverRedLinks: boolean;
  // pronunciation
  audioOnly: boolean;
  forvo: boolean;
  // etymology
  etyStyle: "timeline" | "original";
  abbrevPIE: boolean;
}

export const DEFAULTS: DictatSettings = {
  openIn: "right",
  accent: "#2c4a72",
  bg: "theme",
  autoDark: true,
  h2Style: "rule",
  webfonts: true,
  bodyFont: "literata",
  koFont: "default",
  zhFont: "default",
  jaFont: "default",
  customFonts: [],
  cjkStyle: "sans",
  hantFont: true,
  fontSize: 16,
  lineHeight: 1.7,
  width: 720,
  preferred: ["English", "Chinese", "Korean", "Japanese", "Translingual"],
  moveToTop: false,
  collapseAbove: 4,
  toc: "multi",
  hideTranslations: false,
  hideEtyTree: false,
  hideDescendants: false,
  hideAnagrams: false,
  quoteMode: "open",
  quoteStyle: "compact",
  nymsMode: "open",
  boxCharSize: 26,
  cjkRomanization: true,
  lowercaseMissing: true,
  naverMissing: true,
  naverBanner: true,
  naverRedLinks: true,
  audioOnly: true,
  forvo: true,
  etyStyle: "timeline",
  abbrevPIE: true
};

// Settings that change the page structure: a change re-renders open entries.
// (The rest only touch CSS variables and classes.)
export const STRUCTURAL: (keyof DictatSettings)[] = [
  "preferred", "moveToTop", "collapseAbove", "toc", "quoteStyle", "boxCharSize", "cjkRomanization",
  "naverBanner", "naverRedLinks", "audioOnly", "forvo", "etyStyle", "abbrevPIE"
];

export const WIKT = "https://en.wiktionary.org";
export const NAVER = "https://en.dict.naver.com/#/search?query=%s";
export const FORVO = "https://forvo.com/search/%s/";
export const fill = (tpl: string, q: string) => tpl.replace("%s", encodeURIComponent(q));

export const BODY_FONTS: Record<string, { label: string; family: string; g: string | null; fallback: string }> = {
  "literata":      { label: "Literata",       family: '"Literata"',       g: "Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400", fallback: 'Georgia, "Times New Roman", serif' },
  "source-serif":  { label: "Source Serif 4", family: '"Source Serif 4"', g: "Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400", fallback: "Georgia, serif" },
  "eb-garamond":   { label: "EB Garamond",    family: '"EB Garamond"',    g: "EB+Garamond:ital,wght@0,400;0,600;0,700;1,400", fallback: "Garamond, Georgia, serif" },
  "inter":         { label: "Inter",          family: '"Inter"',          g: "Inter:ital,wght@0,400;0,600;0,700;1,400", fallback: "system-ui, sans-serif" },
  "ibm-plex-sans": { label: "IBM Plex Sans",  family: '"IBM Plex Sans"',  g: "IBM+Plex+Sans:ital,wght@0,400;0,600;0,700;1,400", fallback: "system-ui, sans-serif" },
  "system-serif":  { label: "System serif",   family: "",                 g: null, fallback: 'ui-serif, Georgia, "Times New Roman", serif' },
  "system-sans":   { label: "System sans",    family: "",                 g: null, fallback: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  "obsidian":      { label: "Obsidian's text font", family: "var(--font-text)", g: null, fallback: "serif" }
};

export const ACCENTS: [string, string][] = [
  ["Ink", "#2c4a72"], ["Oxblood", "#8a2b2b"], ["Forest", "#2f5d3a"],
  ["Plum", "#5b3a6b"], ["Teal", "#1f5f66"], ["Graphite", "#3d4148"]
];
export const BGS: [string, string][] = [
  ["Obsidian theme", "theme"], ["White", "#ffffff"], ["Paper", "#fbf7ee"], ["Mist", "#f3f5f7"], ["Night", "#17181a"]
];
