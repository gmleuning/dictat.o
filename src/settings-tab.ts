import { App, Modal, Notice, PluginSettingTab, Setting, requestUrl } from "obsidian";
import type DictatPlugin from "./main";
import { ACCENTS, BGS, BODY_FONTS, DEFAULTS, DictatSettings } from "./settings";
import { contrast, effectiveBg, valid } from "./look";

export class DictatSettingTab extends PluginSettingTab {
  plugin: DictatPlugin;
  constructor(app: App, plugin: DictatPlugin) { super(app, plugin); this.plugin = plugin; }

  private get S() { return this.plugin.settings; }
  private set(patch: Partial<DictatSettings>) { this.plugin.update(patch); }

  private toggle(el: HTMLElement, key: keyof DictatSettings, name: string, desc = "") {
    new Setting(el).setName(name).setDesc(desc).addToggle((t) => t.setValue(!!this.S[key]).onChange((v) => this.set({ [key]: v } as any)));
  }
  private choice(el: HTMLElement, key: keyof DictatSettings, name: string, opts: Record<string, string>, desc = "") {
    new Setting(el).setName(name).setDesc(desc).addDropdown((d) => d.addOptions(opts).setValue(String(this.S[key])).onChange((v) => this.set({ [key]: v } as any)));
  }
  private slider(el: HTMLElement, key: keyof DictatSettings, name: string, min: number, max: number, step: number, unit = "") {
    const s = new Setting(el).setName(name);
    const out = s.controlEl.createSpan({ cls: "dictat-out" });
    const show = (v: number) => out.setText(unit ? v + unit : v.toFixed(2));
    show(+this.S[key]);
    s.addSlider((sl) => sl.setLimits(min, max, step).setValue(+this.S[key]).onChange((v) => { show(v); this.set({ [key]: v } as any); }));
  }

  display() {
    const el = this.containerEl;
    el.empty();
    el.addClass("dictat-settings");

    this.choice(el, "openIn", "Open lookups in", { right: "Right sidebar", tab: "New tab", split: "Split pane" });

    // ---------- colour ----------
    new Setting(el).setName("Colour").setHeading();
    const accentDesc = () => {
      const c = contrast(valid(this.S.accent, "#2c4a72"), effectiveBg(this.S));
      return `${c.toFixed(1)}:1 on this background` + (c < 4.5 ? " · hard to read (aim for 4.5+); dark backgrounds are lightened automatically" : "");
    };
    const accent = new Setting(el).setName("Accent (links)").setDesc(accentDesc());
    const presets = Object.fromEntries([["", "Custom"], ...ACCENTS.map(([n, hex]) => [hex, n])]);
    accent.addDropdown((d) => d.addOptions(presets).setValue(ACCENTS.some(([, x]) => x === this.S.accent) ? this.S.accent : "")
      .onChange((v) => { if (v) { this.set({ accent: v }); this.display(); } }));
    accent.addColorPicker((c) => c.setValue(valid(this.S.accent, "#2c4a72")).onChange((v) => { this.set({ accent: v }); accent.setDesc(accentDesc()); }));

    const bg = new Setting(el).setName("Background").setDesc("“Obsidian theme” uses your theme's colours and follows light/dark mode.");
    const bgPresets = Object.fromEntries([...BGS.map(([n, v]) => [v, n]), ["", "Custom"]]);
    bg.addDropdown((d) => d.addOptions(bgPresets).setValue(BGS.some(([, x]) => x === this.S.bg) ? this.S.bg : "")
      .onChange((v) => { if (v) this.set({ bg: v }); this.display(); }));
    if (this.S.bg !== "theme") {
      bg.addColorPicker((c) => c.setValue(valid(this.S.bg, "#ffffff")).onChange((v) => { this.set({ bg: v }); accent.setDesc(accentDesc()); }));
      this.toggle(el, "autoDark", "Switch to dark when Obsidian is in dark mode");
    }
    this.choice(el, "h2Style", "Language headings", { rule: "Heavy rule", hairline: "Hairline", none: "None" });

    // ---------- type ----------
    new Setting(el).setName("Type").setHeading();
    const custom = this.S.customFonts || [];
    const customOpts = Object.fromEntries(custom.map((f) => ["custom:" + f.name, f.name + (f.source === "local" ? " (installed)" : " (Google)")]));
    const bodyOpts = { ...Object.fromEntries(Object.entries(BODY_FONTS).map(([k, f]) => [k, f.label])), ...customOpts };
    const cjkOpts = { default: "Default (Noto, per setting below)", ...customOpts };
    const pick = (opts: Record<string, string>, v: string, fb: string) => (v in opts ? v : fb);
    new Setting(el).setName("Body font").addDropdown((d) => d.addOptions(bodyOpts).setValue(pick(bodyOpts, this.S.bodyFont, "literata")).onChange((v) => this.set({ bodyFont: v })));
    this.choice(el, "cjkStyle", "Chinese, Japanese, Korean (default)", { sans: "Noto Sans", serif: "Noto Serif" });
    for (const [key, name] of [["koFont", "Korean font"], ["zhFont", "Chinese font"], ["jaFont", "Japanese font"]] as const) {
      new Setting(el).setName(name).addDropdown((d) => d.addOptions(cjkOpts).setValue(pick(cjkOpts, this.S[key], "default")).onChange((v) => this.set({ [key]: v } as any)));
    }

    // your fonts
    for (const f of custom) {
      new Setting(el).setName(f.name).setDesc(f.source === "local" ? "Installed on this computer" : "Google Fonts").setClass("dictat-font-row")
        .addExtraButton((b) => b.setIcon("trash").setTooltip("Remove").onClick(() => {
          const patch: Partial<DictatSettings> = { customFonts: custom.filter((x) => x.name !== f.name) };
          for (const k of ["bodyFont", "koFont", "zhFont", "jaFont"] as const) if (this.S[k] === "custom:" + f.name) (patch as any)[k] = k === "bodyFont" ? "literata" : "default";
          this.set(patch); this.display();
        }));
    }
    let name = "", source: "google" | "local" = "google";
    new Setting(el).setName("Add a font").setDesc("Any family from fonts.google.com, or the name of a font installed on this computer.")
      .addText((t) => t.setPlaceholder("Family name").onChange((v) => (name = v)))
      .addDropdown((d) => d.addOptions({ google: "Google Fonts", local: "On this computer" }).setValue(source).onChange((v) => (source = v as any)))
      .addButton((b) => b.setButtonText("Add").onClick(async () => {
        const n = name.trim().replace(/["\\]/g, "");
        if (!n) return;
        if (custom.some((f) => f.name.toLowerCase() === n.toLowerCase())) { new Notice(`${n} is already in your fonts.`); return; }
        const entry: any = { name: n, source };
        if (source === "google") {
          const spec = await googleSpec(n);
          if (!spec) { new Notice(`Google Fonts has no family called “${n}”.`); return; }
          entry.spec = spec;
        }
        this.set({ customFonts: [...custom, entry] });
        new Notice(`Added ${n}. Pick it in one of the font menus.`);
        this.display();
      }));

    this.toggle(el, "hantFont", "Taiwan-standard glyphs (TC) for traditional Chinese");
    this.toggle(el, "webfonts", "Load fonts from Google Fonts", "Off: only fonts installed on this computer are used. On: Google sees which fonts are requested (not which words).");
    this.slider(el, "fontSize", "Text size", 13, 22, 1, "px");
    this.slider(el, "lineHeight", "Line spacing", 1.3, 2.2, 0.05);
    this.slider(el, "width", "Column width", 320, 1100, 10, "px");
    this.slider(el, "boxCharSize", "Character box size", 18, 40, 1, "px");

    // ---------- languages ----------
    new Setting(el).setName("Languages").setHeading();
    new Setting(el).setName("Languages that start open").setDesc("One per line, as Wiktionary names them (e.g. Korean, Middle Korean, Translingual).")
      .addTextArea((t) => {
        t.setValue((this.S.preferred || []).join("\n")).onChange((v) => this.set({ preferred: v.split("\n").map((x) => x.trim()).filter(Boolean) }));
        t.inputEl.rows = 5;
      });
    this.toggle(el, "moveToTop", "Move these languages to the top, in this order");
    new Setting(el).setName("Hide the other languages when a page has more than").setDesc("Hidden languages can be opened from Contents.")
      .addText((t) => { t.inputEl.type = "number"; t.inputEl.min = "0"; t.setValue(String(this.S.collapseAbove)).onChange((v) => { const n = parseInt(v, 10); if (!isNaN(n) && n >= 0) this.set({ collapseAbove: n }); }); });
    this.choice(el, "toc", "Contents box", { multi: "Two or more languages", always: "Always", never: "Never" });

    // ---------- sections ----------
    new Setting(el).setName("Sections").setHeading();
    this.toggle(el, "hideTranslations", "Hide translations");
    this.toggle(el, "hideEtyTree", "Hide etymology trees");
    this.toggle(el, "hideDescendants", "Hide descendants");
    this.toggle(el, "hideAnagrams", "Hide anagrams");
    this.choice(el, "quoteMode", "Quotations", { open: "Open", collapsed: "Collapsed", hidden: "Hidden" });
    this.choice(el, "quoteStyle", "Quotation layout", { compact: "Compact", full: "As written" }, "Compact: the passage, then “— Author, Title (date)”; the full source opens from “source ▾”.");
    this.choice(el, "nymsMode", "Synonyms, antonyms, hyponyms under senses", { open: "Open", collapsed: "Collapsed", hidden: "Hidden" });
    this.choice(el, "etyStyle", "Etymology", { timeline: "Timeline", original: "As written" }, "Used for every language except Chinese and Korean.");
    this.toggle(el, "abbrevPIE", "Shorten Proto-Indo-European to PIE");
    this.toggle(el, "audioOnly", "Pronunciation: audio only", "Drops IPA, rhymes and romanization tables.");
    this.toggle(el, "forvo", "No audio: link to a Forvo search instead");
    this.toggle(el, "lowercaseMissing", "Missing entry with capitals: go to the lowercase entry", "E.g. Serendipity → serendipity.");
    this.toggle(el, "cjkRomanization", "Keep romanizations in Chinese/Japanese/Korean term lists");

    // ---------- Naver ----------
    new Setting(el).setName("Korean · Naver").setDesc("Uses en.dict.naver.com (Korean–English).").setHeading();
    this.toggle(el, "naverMissing", "Hangul word with no Wiktionary entry: open Naver in the browser");
    this.toggle(el, "naverRedLinks", "Red links to Hangul words point to Naver");
    this.toggle(el, "naverBanner", "Hangul page with no Korean entry: show a Naver link");

    new Setting(el).addButton((b) => b.setButtonText("Reset to defaults").setWarning().onClick(() => {
      new ConfirmModal(this.app, "Reset all settings to their defaults? Your added fonts are kept.", "Reset", () => {
        this.set({ ...DEFAULTS, customFonts: this.S.customFonts || [] });
        this.display();
      }).open();
    }));
  }
}

async function googleSpec(name: string) {
  const fam = name.trim().replace(/\s+/g, "+");
  for (const spec of [`${fam}:ital,wght@0,400;0,600;0,700;1,400`, `${fam}:wght@400;700`, fam]) {
    try {
      const r = await requestUrl({ url: "https://fonts.googleapis.com/css2?family=" + spec + "&display=swap", throw: false });
      if (r.status === 200) return spec;
    } catch { return null; }
  }
  return null;
}

class ConfirmModal extends Modal {
  constructor(app: App, private message: string, private action: string, private onConfirm: () => void) { super(app); }
  onOpen() {
    this.contentEl.createEl("p", { text: this.message });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => b.setButtonText(this.action).setWarning().onClick(() => { this.close(); this.onConfirm(); }));
  }
  onClose() { this.contentEl.empty(); }
}
