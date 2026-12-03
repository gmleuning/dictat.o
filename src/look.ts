// Visual settings -> CSS variables and classes on a view's root element,
// plus the shared Google web fonts.
import { requestUrl } from "obsidian";
import { BODY_FONTS, DictatSettings } from "./settings";

const hexRe = /^#([0-9a-f]{6})$/i;
const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export function lum(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
function mix(a: string, b: string, t: number) { const A = rgb(a), B = rgb(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); }
export function readable(fg: string, bg: string, min = 4.5) {
  const toward = lum(bg) < 0.2 ? "#ffffff" : "#000000";
  for (let t = 0; t <= 1.0001; t += 0.05) { const c = mix(fg, toward, t); if (contrast(c, bg) >= min) return c; }
  return toward;
}
export const valid = (hex: string, fb: string) => (hexRe.test(hex || "") ? hex.toLowerCase() : fb);

const obsidianDark = () => document.body.classList.contains("theme-dark");

/** The background the accent is checked against (Obsidian's theme is approximated). */
export function effectiveBg(S: DictatSettings) {
  if (S.bg === "theme") return obsidianDark() ? "#1e1e1e" : "#ffffff";
  const bg = valid(S.bg, "#ffffff");
  if (lum(bg) >= 0.2 && S.autoDark && obsidianDark()) return "#17181a";
  return bg;
}

const customFont = (S: DictatSettings, v: string) => {
  if (typeof v !== "string" || !v.startsWith("custom:")) return null;
  const name = v.slice(7);
  return (S.customFonts || []).find((f) => f.name === name) || null;
};
const q = (name: string) => '"' + name.replace(/["\\]/g, "") + '"';

export function fontsURL(S: DictatSettings) {
  const fams: string[] = [];
  const body = BODY_FONTS[S.bodyFont];
  if (body && body.g) fams.push(body.g);
  const kind = S.cjkStyle === "serif" ? "Serif" : "Sans";
  for (const r of ["SC", "TC", "JP", "KR"]) fams.push(`Noto+${kind}+${r}:wght@400;500;700`);
  for (const slot of ["bodyFont", "koFont", "zhFont", "jaFont"] as const) {
    const f = customFont(S, S[slot]);
    if (f && f.source === "google" && f.spec && !fams.includes(f.spec)) fams.push(f.spec);
  }
  return "https://fonts.googleapis.com/css2?" + fams.map((f) => "family=" + f).join("&") + "&display=swap";
}

// Web fonts are registered through the FontFace API rather than a <link>:
// the Google Fonts stylesheet is fetched, each @font-face rule becomes a FontFace,
// and the browser downloads a face (one unicode-range slice) only when text needs it.
const FONTS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
let fontsWanted = "";
let faces: FontFace[] = [];

const descriptor = (block: string, name: string) => {
  const m = new RegExp("(?:^|;)\\s*" + name + "\\s*:\\s*([^;]+)", "i").exec(block);
  return m ? m[1].trim() : "";
};
function parseFaces(css: string): FontFace[] {
  const out: FontFace[] = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const block = m[1];
    const family = descriptor(block, "font-family").replace(/^['"]|['"]$/g, "");
    const src = descriptor(block, "src");
    if (!family || !src) continue;
    const d: FontFaceDescriptors = {};
    const style = descriptor(block, "font-style"), weight = descriptor(block, "font-weight");
    const range = descriptor(block, "unicode-range"), display = descriptor(block, "font-display");
    if (style) d.style = style;
    if (weight) d.weight = weight;
    if (range) d.unicodeRange = range;
    if (display) d.display = display as FontDisplay;
    out.push(new FontFace(family, src, d));
  }
  return out;
}

export async function ensureFonts(S: DictatSettings) {
  const href = S.webfonts ? fontsURL(S) : "";
  if (href === fontsWanted) return;
  fontsWanted = href;
  if (!href) { removeFonts(); return; }
  let css: string;
  try {
    // a modern-browser agent gets woff2 split by unicode-range; without one Google sends whole TTFs
    css = (await requestUrl({ url: href, headers: { "User-Agent": FONTS_UA } })).text;
  } catch (e) {
    if (fontsWanted === href) fontsWanted = ""; // offline: try again on the next change
    throw e;
  }
  if (fontsWanted !== href) return; // settings changed while fetching
  dropFaces();
  faces = parseFaces(css);
  for (const f of faces) document.fonts.add(f);
}
function dropFaces() {
  for (const f of faces) document.fonts.delete(f);
  faces = [];
}
export function removeFonts() {
  dropFaces();
  fontsWanted = "";
}

const OWN = /^wkc-(dark|theme|hant|cjk-serif|h2-\w+|hide-\w+|quotes-\w+|nyms-\w+)$/;
export function apply(S: DictatSettings, root: HTMLElement) {
  const themed = S.bg === "theme";
  const bg = effectiveBg(S);
  const dark = lum(bg) < 0.2;
  let accent = valid(S.accent, "#2c4a72");
  if (dark) accent = readable(accent, bg);
  const st = root.style;
  const cb = customFont(S, S.bodyFont);
  const body = cb ? { family: q(cb.name), fallback: 'Georgia, "Times New Roman", serif' } : (BODY_FONTS[S.bodyFont] || BODY_FONTS.literata);
  for (const [slot, v] of [["koFont", "--wkc-font-ko"], ["zhFont", "--wkc-font-zh"], ["jaFont", "--wkc-font-ja"]] as const) {
    const f = customFont(S, S[slot]);
    if (f) st.setProperty(v, q(f.name) + ","); else st.removeProperty(v);
  }
  if (themed) st.removeProperty("--wkc-bg"); else st.setProperty("--wkc-bg", bg);
  st.setProperty("--wkc-link", accent);
  st.setProperty("--wkc-font-body", [body.family, body.fallback, '"Noto Sans SC"', "sans-serif"].filter(Boolean).join(", "));
  st.setProperty("--wkc-size", String(Math.min(22, Math.max(13, +S.fontSize || 16))));
  st.setProperty("--wkc-lh", String(Math.min(2.2, Math.max(1.3, +S.lineHeight || 1.7))));
  st.setProperty("--wkc-width", Math.min(1100, Math.max(320, +S.width || 720)) + "px");
  st.setProperty("--wkc-box-char", Math.min(40, Math.max(18, +S.boxCharSize || 26)) + "px");
  for (const c of Array.from(root.classList)) if (OWN.test(c)) root.classList.remove(c);
  const add = (on: boolean, c: string) => { if (on) root.classList.add(c); };
  add(dark, "wkc-dark");
  add(themed, "wkc-theme");
  add(S.hantFont, "wkc-hant");
  add(S.cjkStyle === "serif", "wkc-cjk-serif");
  root.classList.add("wkc-h2-" + (["rule", "hairline", "none"].includes(S.h2Style) ? S.h2Style : "rule"));
  add(S.hideTranslations, "wkc-hide-translations");
  root.classList.add("wkc-quotes-" + (["open", "collapsed", "hidden"].includes(S.quoteMode) ? S.quoteMode : "open"));
  root.classList.add("wkc-nyms-" + (["open", "collapsed", "hidden"].includes(S.nymsMode) ? S.nymsMode : "open"));
  add(S.hideEtyTree, "wkc-hide-etytree");
  add(S.hideDescendants, "wkc-hide-descendants");
  add(S.hideAnagrams, "wkc-hide-anagrams");
}
