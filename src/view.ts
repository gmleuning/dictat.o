import { ItemView, ViewStateResult, WorkspaceLeaf, setIcon } from "obsidian";
import type DictatPlugin from "./main";
import { abs, render, ParsedPage, Rendered } from "./clean";
import { apply } from "./look";
import { NAVER, WIKT, fill } from "./settings";

export const VIEW_TYPE = "dictat-view";

const HANGUL_ONLY = /^(?=.*\p{Script=Hangul})[\p{Script=Hangul}\s]+$/u;

/** Entry pages (main namespace) and Reconstruction: pages open here; everything else in the browser. */
export function opensHere(title: string) {
  const m = /^([^:]+):/.exec(title);
  if (!m) return true;
  if (/^Reconstruction$/i.test(m[1])) return true;
  // "w:", "Category:", "Appendix:", "Wiktionary:" … and interwiki prefixes
  return !/^(Special|Talk|User|User talk|Wiktionary|Wiktionary talk|File|File talk|MediaWiki|MediaWiki talk|Template|Template talk|Help|Help talk|Category|Category talk|Appendix|Appendix talk|Concordance|Concordance talk|Index|Index talk|Rhymes|Rhymes talk|Transwiki|Transwiki talk|Thesaurus|Thesaurus talk|Citations|Citations talk|Sign gloss|Sign gloss talk|Reconstruction talk|Module|Module talk|Gadget|Gadget talk|Gadget definition|Gadget definition talk|Topic|Media|WT|WS|T|MOD|CAT|AP|RC|Wikipedia|w|Project|[a-z]{2,3}(-[a-z]+)?)$/i.test(m[1]);
}

/** "/wiki/foo#Bar" or "/w/index.php?title=foo&action=edit&redlink=1" -> { title, hash } */
function wiktTarget(href: string): { title: string; hash: string } | null {
  let u: URL;
  try { u = new URL(abs(href)); } catch { return null; }
  if (u.host !== "en.wiktionary.org") return null;
  let title = "";
  if (u.pathname.startsWith("/wiki/")) title = decodeURIComponent(u.pathname.slice(6));
  else if (u.pathname === "/w/index.php") {
    const action = u.searchParams.get("action");
    if (action && !(action === "edit" && u.searchParams.has("redlink")) && action !== "view") return null;
    if (u.searchParams.has("oldid") || u.searchParams.has("diff")) return null;
    title = u.searchParams.get("title") || "";
  } else return null;
  title = title.replace(/_/g, " ").trim();
  if (!title) return null;
  return { title, hash: decodeURIComponent(u.hash.slice(1)) };
}

export class DictatView extends ItemView {
  plugin: DictatPlugin;
  title: string | null = null;
  page: ParsedPage | null = null;
  rendered: Rendered | null = null;
  back: string[] = [];
  fwd: string[] = [];
  token = 0;
  root: HTMLElement;
  input: HTMLInputElement;
  backBtn: HTMLElement;
  fwdBtn: HTMLElement;

  constructor(leaf: WorkspaceLeaf, plugin: DictatPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return this.title ? `${this.title} · Wiktionary` : "Wiktionary"; }
  getIcon() { return "book-a"; }

  async onOpen() {
    const c = this.contentEl;
    c.empty();
    c.addClass("dictat-view");
    const nav = c.createDiv({ cls: "dictat-nav" });
    this.backBtn = nav.createDiv({ cls: "clickable-icon", attr: { "aria-label": "Back" } });
    setIcon(this.backBtn, "arrow-left");
    this.fwdBtn = nav.createDiv({ cls: "clickable-icon", attr: { "aria-label": "Forward" } });
    setIcon(this.fwdBtn, "arrow-right");
    this.input = nav.createEl("input", { type: "search", attr: { placeholder: "Look up a word…", spellcheck: "false" } });
    this.registerDomEvent(this.backBtn, "click", () => this.go(-1));
    this.registerDomEvent(this.fwdBtn, "click", () => this.go(1));
    this.registerDomEvent(this.input, "keydown", (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.isComposing) return;
      const v = this.input.value.trim();
      if (v) void this.openTarget(v);
    });
    this.root = c.createDiv({ cls: "wkc" });
    this.registerDomEvent(this.root, "click", (e) => this.onClick(e));
    this.registerEvent(this.app.workspace.on("css-change", () => this.applyLook()));
    this.addAction("globe", "Open on Wiktionary", () => {
      if (this.title) window.open(WIKT + "/wiki/" + encodeURIComponent(this.title.replace(/ /g, "_")));
    });
    this.addAction("refresh-cw", "Reload entry", () => {
      if (!this.title) return;
      this.plugin.cache.delete(this.title);
      void this.loadEntry(this.title, "");
    });
    this.applyLook();
    this.updateNav();
    if (!this.title) this.showEmpty();
  }

  getState() { return { title: this.title }; }

  async setState(state: any, result: ViewStateResult) {
    if (state && typeof state.title === "string" && state.title && state.title !== this.title) {
      await this.loadEntry(state.title, "");
    }
    return super.setState(state, result);
  }

  applyLook() { if (this.root) apply(this.plugin.settings, this.root); }

  /** settings changed: restyle, and rebuild the entry when the structure changed */
  refresh(structural: boolean) {
    this.applyLook();
    if (structural && this.page) {
      const top = this.contentEl.scrollTop;
      this.show(this.page, "");
      this.contentEl.scrollTop = top;
    }
  }

  /** Navigate to a title ("word" or "word#Section"), recording history. */
  async openTarget(target: string) {
    const i = target.indexOf("#");
    const title = (i >= 0 ? target.slice(0, i) : target).replace(/_/g, " ").trim();
    const hash = i >= 0 ? target.slice(i + 1) : "";
    if (!title) { if (hash && this.rendered) this.rendered.reveal(hash); return; }
    if (!opensHere(title)) { window.open(WIKT + "/wiki/" + encodeURIComponent(title.replace(/ /g, "_"))); return; }
    if (title === this.title && this.page) { if (hash) this.rendered && this.rendered.reveal(hash); return; }
    if (this.title) { this.back.push(this.title); this.fwd = []; }
    await this.loadEntry(title, hash);
  }

  private go(dir: -1 | 1) {
    const from = dir < 0 ? this.back : this.fwd;
    const to = dir < 0 ? this.fwd : this.back;
    const t = from.pop();
    if (!t) return;
    if (this.title) to.push(this.title);
    void this.loadEntry(t, "");
  }

  private updateNav() {
    if (!this.backBtn) return;
    this.backBtn.toggleClass("is-disabled", !this.back.length);
    this.fwdBtn.toggleClass("is-disabled", !this.fwd.length);
  }

  private setTitle(t: string) {
    this.title = t;
    if (this.input && document.activeElement !== this.input) this.input.value = t;
    // refresh the tab header
    (this.leaf as any).updateHeader?.();
    this.app.workspace.requestSaveLayout();
  }

  async loadEntry(title: string, hash: string) {
    const tok = ++this.token;
    this.setTitle(title);
    this.updateNav();
    if (!this.root) return;
    this.root.empty();
    this.root.createDiv({ cls: "wkc-page wkc-status", text: `Looking up “${title}”…` });
    try {
      const res = await this.plugin.fetchEntry(title);
      if (tok !== this.token) return;
      if (res.kind === "page") {
        this.setTitle(res.page.title);
        this.show(res.page, hash);
      } else this.showMissing(title, res.suggestions);
    } catch (err) {
      if (tok !== this.token) return;
      this.showError(title, err);
    }
  }

  private show(p: ParsedPage, hash: string) {
    this.page = p;
    this.rendered = render(p, this.plugin.settings);
    this.root.empty();
    this.root.append(this.rendered.page);
    this.contentEl.scrollTop = 0;
    if (hash) this.rendered.reveal(hash);
  }

  private showEmpty() {
    this.page = null; this.rendered = null;
    this.root.empty();
    const p = this.root.createDiv({ cls: "wkc-page wkc-status" });
    p.createEl("p", { text: "Type a word above, or select text in a note and run “dictat: Look up selection”." });
  }

  private showMissing(title: string, suggestions: string[]) {
    this.page = null; this.rendered = null;
    this.root.empty();
    const S = this.plugin.settings;
    const page = this.root.createDiv({ cls: "wkc-page" });
    const header = page.createEl("header", { cls: "wkc-header" });
    header.createEl("h1", { cls: "wkc-title", text: title });
    header.createEl("p", { cls: "wkc-tagline", text: "No Wiktionary entry by this exact name." });
    if (HANGUL_ONLY.test(title)) {
      const b = header.createEl("p", { cls: "wkc-banner" });
      b.appendText("Korean word · ");
      b.createEl("a", { href: fill(NAVER, title), text: "look up on Naver ↗" });
      if (S.naverMissing) window.open(fill(NAVER, title));
    }
    if (suggestions.length) {
      const nav = page.createEl("nav", { cls: "wkc-toc" });
      nav.createEl("h2", { text: "Did you mean" });
      const ul = nav.createEl("ul");
      for (const s of suggestions) ul.createEl("li").createEl("a", { href: "/wiki/" + encodeURIComponent(s.replace(/ /g, "_")), text: s });
    }
    const f = page.createEl("p", { cls: "wkc-tagline" });
    f.createEl("a", { href: `${WIKT}/w/index.php?search=${encodeURIComponent(title)}&fulltext=1`, text: "Search all of Wiktionary ↗" });
  }

  private showError(title: string, err: any) {
    this.page = null; this.rendered = null;
    this.root.empty();
    const page = this.root.createDiv({ cls: "wkc-page wkc-status" });
    page.createEl("p", { text: `Couldn't reach Wiktionary (${err && err.message ? err.message : err}).` });
    const retry = page.createEl("button", { text: "Try again" });
    retry.addEventListener("click", () => void this.loadEntry(title, ""));
  }

  private onClick(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest("a");
    if (!a || !this.root.contains(a)) return;
    const href = a.getAttribute("href");
    if (!href) return; // toggles handle themselves
    e.preventDefault();
    if (href.startsWith("#")) {
      if (this.rendered) this.rendered.reveal(decodeURIComponent(href.slice(1)));
      return;
    }
    const t = wiktTarget(href);
    if (t && opensHere(t.title)) {
      const target = t.title + (t.hash ? "#" + t.hash : "");
      if (e.ctrlKey || e.metaKey || e.button === 1) void this.plugin.lookup(target, true);
      else void this.openTarget(target);
      return;
    }
    window.open(abs(href));
  }
}
