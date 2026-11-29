import { Editor, Menu, Plugin, SuggestModal, WorkspaceLeaf, requestUrl, debounce } from "obsidian";
import { DEFAULTS, DictatSettings, STRUCTURAL, WIKT } from "./settings";
import { ensureFonts, removeFonts } from "./look";
import { ParsedPage } from "./clean";
import { DictatView, VIEW_TYPE } from "./view";
import { DictatSettingTab } from "./settings-tab";

export type Lookup = { kind: "page"; page: ParsedPage } | { kind: "missing"; suggestions: string[] };

const API = WIKT + "/w/api.php";
const HEADERS = { "Api-User-Agent": "dictat-obsidian/0.4 (Obsidian plugin)" };

export default class DictatPlugin extends Plugin {
  settings: DictatSettings;
  cache = new Map<string, ParsedPage>();

  async onload() {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new DictatView(leaf, this));
    this.addSettingTab(new DictatSettingTab(this.app, this));
    ensureFonts(this.settings);
    this.register(removeFonts);

    this.addRibbonIcon("book-a", "Look up on Wiktionary", () => new LookupModal(this).open());

    this.addCommand({ id: "look-up", name: "Look up a word", callback: () => new LookupModal(this).open() });
    this.addCommand({
      id: "look-up-selection",
      name: "Look up selection",
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        const sel = this.selectionWord(editor);
        if (!sel) return false;
        if (!checking) this.lookup(sel);
        return true;
      }
    });
    this.addCommand({ id: "open-view", name: "Open Wiktionary panel", callback: () => this.openView() });

    this.registerEvent(this.app.workspace.on("editor-menu", (menu: Menu, editor: Editor) => {
      const sel = this.selectionWord(editor);
      if (!sel) return;
      const label = sel.length > 24 ? sel.slice(0, 23) + "…" : sel;
      menu.addItem((i) => i.setTitle(`Look up “${label}” on Wiktionary`).setIcon("book-a").onClick(() => this.lookup(sel)));
    }));

    // obsidian://dictat?word=…
    this.registerObsidianProtocolHandler("dictat", (p) => { if (p.word) this.lookup(p.word); });
  }

  onunload() { /* views are detached by Obsidian; fonts removed via register() */ }

  private selectionWord(editor: Editor) {
    const s = editor.getSelection().trim();
    return s && s.length <= 80 && !s.includes("\n") ? s : "";
  }

  // ---------- settings ----------
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
  }
  private saveSoon = debounce(() => this.saveData(this.settings), 400, true);

  /** change settings: save, then restyle (and rebuild, when needed) every open entry */
  update(patch: Partial<DictatSettings>) {
    Object.assign(this.settings, patch);
    this.saveSoon();
    const structural = Object.keys(patch).some((k) => STRUCTURAL.includes(k as keyof DictatSettings));
    ensureFonts(this.settings);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof DictatView) leaf.view.refresh(structural);
    }
  }

  // ---------- opening ----------
  private newLeaf(): WorkspaceLeaf {
    const ws = this.app.workspace;
    if (this.settings.openIn === "right") return ws.getRightLeaf(false) || ws.getLeaf("tab");
    return ws.getLeaf(this.settings.openIn === "split" ? "split" : "tab");
  }

  async openView() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) { leaf = this.newLeaf(); await leaf.setViewState({ type: VIEW_TYPE, active: true }); }
    await ws.revealLeaf(leaf);
    await this.loadIfDeferred(leaf);
    return leaf;
  }

  private async loadIfDeferred(leaf: WorkspaceLeaf) {
    const deferredLeaf = leaf as WorkspaceLeaf & { loadIfDeferred?: () => Promise<void> };
    if (typeof deferredLeaf.loadIfDeferred === "function") await deferredLeaf.loadIfDeferred();
  }

  async lookup(target: string, fresh = false) {
    const ws = this.app.workspace;
    let leaf = fresh ? null : ws.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = fresh ? ws.getLeaf("tab") : this.newLeaf();
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await ws.revealLeaf(leaf);
    // Obsidian 1.7+ defers background tabs; make sure the real view exists
    await this.loadIfDeferred(leaf);
    if (leaf.view instanceof DictatView) await leaf.view.openTarget(target);
  }

  // ---------- Wiktionary ----------
  private async api(params: Record<string, string>) {
    const url = API + "?" + new URLSearchParams({ format: "json", formatversion: "2", ...params }).toString();
    const r = await requestUrl({ url, headers: HEADERS });
    return r.json;
  }

  private async parse(title: string): Promise<ParsedPage | null> {
    const hit = this.cache.get(title);
    if (hit) return hit;
    const j = await this.api({
      action: "parse", page: title, redirects: "1",
      prop: "text|categories|revid", disableeditsection: "1", disablelimitreport: "1"
    });
    if (j.error) {
      if (j.error.code === "missingtitle" || j.error.code === "invalidtitle") return null;
      throw new Error(j.error.info || j.error.code);
    }
    const p = j.parse;
    const page: ParsedPage = { title: p.title, html: p.text, revid: p.revid || null, categories: p.categories || [] };
    this.cache.set(title, page);
    if (p.title !== title) this.cache.set(p.title, page);
    while (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value);
    return page;
  }

  async suggest(q: string, limit = 8): Promise<string[]> {
    const j = await this.api({ action: "opensearch", search: q, limit: String(limit), namespace: "0|118", redirects: "resolve" });
    return Array.isArray(j) && Array.isArray(j[1]) ? j[1] : [];
  }

  async fetchEntry(title: string): Promise<Lookup> {
    const page = await this.parse(title);
    if (page) return { kind: "page", page };
    // a missing page with capitals -> the all-lowercase entry, if there is one
    const lower = title.toLowerCase();
    if (this.settings.lowercaseMissing && lower !== title && !title.includes(":")) {
      const lp = await this.parse(lower);
      if (lp) return { kind: "page", page: lp };
    }
    let suggestions: string[] = [];
    try { suggestions = (await this.suggest(title, 10)).filter((s) => s !== title); } catch (e) { /* offline */ }
    return { kind: "missing", suggestions };
  }
}

class LookupModal extends SuggestModal<string> {
  plugin: DictatPlugin;
  private last = "";
  private lastResult: string[] = [];

  constructor(plugin: DictatPlugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.setPlaceholder("Look up on Wiktionary…");
    this.setInstructions([{ command: "↵", purpose: "look up" }, { command: "esc", purpose: "dismiss" }]);
  }

  async getSuggestions(query: string): Promise<string[]> {
    const q = query.trim();
    if (!q) return [];
    if (q !== this.last) {
      this.last = q;
      await new Promise((r) => setTimeout(r, 180));
      if (q !== this.last) return [q, ...this.lastResult.filter((s) => s !== q)];
      try { this.lastResult = await this.plugin.suggest(q); } catch (e) { this.lastResult = []; }
    }
    return [q, ...this.lastResult.filter((s) => s !== q)];
  }

  renderSuggestion(item: string, el: HTMLElement) { el.setText(item); }
  onChooseSuggestion(item: string) { this.plugin.lookup(item); }
}
