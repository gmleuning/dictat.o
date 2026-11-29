// @ts-nocheck -- ported as-is from the extension's clean.js (plain DOM code).
// dictat: rebuilds a Wiktionary entry (action=parse HTML) into a single quiet column.
// Every transform is optional: when a pattern isn't found, the content is left
// as Wiktionary rendered it and only the generic styles apply.
import { DictatSettings, FORVO, NAVER, WIKT } from "./settings";

export interface ParsedPage {
  title: string;
  html: string;
  revid: number | null;
  categories: { category: string; hidden?: boolean }[];
}

export interface Rendered {
  page: HTMLElement;
  /** open the language section holding #id (if collapsed) and scroll to it */
  reveal(id: string): boolean;
}

const D = document;
const $ = (s, el = D) => el.querySelector(s);
const $$ = (s, el = D) => Array.from(el.querySelectorAll(s));
const h = (tag, attrs = {}, ...kids) => {
  const el = D.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids) if (k != null && k !== false) el.append(k);
  return el;
};
/** a Wiktionary-relative URL made absolute */
export const abs = (href) => {
  if (!href) return href;
  try { return new URL(href, WIKT + "/wiki/").href; } catch (e) { return href; }
};
const WKC_FORVO = FORVO;
const WKC_NAVER = NAVER;

  const CJK_LANGS = new Set([
    "Chinese", "Mandarin", "Cantonese", "Hokkien", "Teochew", "Hakka", "Wu", "Min Nan", "Min Dong",
    "Gan", "Xiang", "Jin", "Dungan", "Literary Chinese", "Classical Chinese", "Old Chinese", "Middle Chinese",
    "Japanese", "Old Japanese", "Okinawan", "Korean", "Middle Korean", "Old Korean", "Jeju"
  ]);
  const KOREAN_LANGS = new Set(["Korean", "Middle Korean", "Old Korean", "Jeju"]);
  const NO_ETY = new Set([...CJK_LANGS].filter((l) => !/Japanese|Okinawan/.test(l)));
  const POS = new Set([
    "Noun", "Proper noun", "Verb", "Adjective", "Adverb", "Pronoun", "Preposition", "Postposition",
    "Conjunction", "Interjection", "Particle", "Numeral", "Number", "Determiner", "Article", "Classifier",
    "Counter", "Affix", "Prefix", "Suffix", "Infix", "Interfix", "Circumfix", "Phrase", "Proverb", "Idiom",
    "Prepositional phrase", "Contraction", "Symbol", "Letter", "Character", "Han character", "Hanzi", "Kanji",
    "Hanja", "Syllable", "Romanization", "Participle", "Root", "Abbreviation", "Initialism", "Acronym",
    "Definitions", "Ideophone", "Combining form", "Adnominal", "Diacritical mark", "Punctuation mark",
    "Ligature", "Predicative", "Converb", "Gerund", "Clitic"
  ]);
  const MAJOR = /^(Etymology|Pronunciation|Glyph origin|Alternative forms|Alternative scripts|Usage notes|References|Further reading|Anagrams)(\s+\d+)?$/;
  const HAN1 = /^\p{Script=Han}$/u;
  const HANGUL_ONLY = /^(?=.*\p{Script=Hangul})[\p{Script=Hangul}\s]+$/u;
  const CJK_SEL = ".Hani, .Hant, .Hans, .Jpan, .Kore, .Hang, [lang|='zh'], [lang|='ja'], [lang|='ko']";
  const fill = (tpl, q) => tpl.replace("%s", encodeURIComponent(q));

  // ---------- headings (old parser, current parser, Parsoid) ----------
  const H_SEL = "h1,h2,h3,h4,h5,h6";
  function hNode(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.classList.contains("mw-heading")) return el.querySelector(H_SEL);
    return /^H[1-6]$/.test(el.tagName) ? el : null;
  }
  const hLevel = (el) => { const n = hNode(el); return n ? +n.tagName[1] : 0; };
  const hText = (n) => (n.querySelector(".mw-headline") || n).textContent.trim();
  const hId = (n) => n.id || (n.querySelector(".mw-headline") || {}).id || "";
  const slug = (t) => t.toLowerCase().replace(/\s+\d+$/, "").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  function unwrapParsoidSections(po) {
    let s;
    while ((s = po.querySelector("section[data-mw-section-id]"))) s.replaceWith(...s.childNodes);
  }
  const scriptClasses = (el) => Array.from(el.classList).filter((c) => /^[A-Z][a-z]{3}(-[a-z]+)?$/.test(c)).join(" ");

  // =====================================================================
  // Etymology: "From A x, from B y (“gloss”), from C z. Related to … ." -> timeline
  // =====================================================================
  const ETY = (() => {
    const ABBR_BEFORE = /(?:\b(?:e\.g|i\.e|cf|c|ca|lit|esp|viz|vs|fl|approx|cent|sc|q\.v))$/i;
    const START = /^\s*(.*?)\bfrom\s+(?:(the\s+root\s+)|the\s+(verb|noun|adjective|adverb|stem|participle)\s+)?$/i;
    const LINK = /\bfrom\s+(the\s+root\s+)?$/i;
    const TAG_OK = /^(?:(?:ultimately|probably|possibly|perhaps|likely|maybe|in\s+turn|itself|either|or)\s+)*(?:(?:a|an)\s+)?(?:(?:learned|semi-learned|unadapted|orthographic|partial|early|late)\s+)?(?:borrowing|borrowed|inherited|derived|calque[d]?|via)?\s*$/i;
    const GLUE = /^\s*(?:,|,?\s*or|,?\s*and|\/|\+)?\s*$/i;
    const RELS = [
      [/^(?:it\s+is\s+|this\s+is\s+)?(?:also\s+)?related\s+to\b\s*/i, "Related"],
      [/^not\s+related\s+to\b\s*/i, "Not related"],
      [/^(?:ultimately\s+)?(?:an?\s+)?(?:(distant|piecewise|ultimate)\s+)?doublets?\s+(?:of|with)\s*/i, "Doublet"],
      [/^cognates?\b(?:\s+(?:with|include|are|of))?\s*:?\s*/i, "Cognates"],
      [/^compared?\b(?:\s+also)?(?:\s+(?:to|with))?\b\s*/i, "Compare"],
      [/^equivalent\s+to\b\s*/i, "Equivalent"],
      [/^(?:by\s+)?surface(?:-|\s)?analy[sz](?:ed|able|is)(?:\s+as)?,?\s*/i, "Surface analysis"],
      [/^akin\s+to\b\s*/i, "Akin"],
      [/^displaced\s+native\b\s*/i, "Displaced"],
      [/^more\s+at\b\s*/i, "More at"],
      [/^see\s+also\b\s*/i, "See also"],
      [/^(?:or\s+)?(?:(?:possibly|perhaps|probably|alternatively|also)\s+)+(?:derived\s+|borrowed\s+|inherited\s+)?from\s+/i, "Alternatively"]
    ];

    function tokens(p) {
      const out = [];
      const walk = (node) => {
        for (const n of node.childNodes) {
          if (n.nodeType === 3) { if (n.nodeValue) out.push({ t: "text", v: n.nodeValue }); continue; }
          if (n.nodeType !== 1) continue;
          const c = n.classList;
          if (c.contains("etyl")) out.push({ t: "lang", v: n.textContent.trim() });
          else if (c.contains("mention-gloss")) out.push({ t: "gloss", v: n.textContent.trim() });
          else if (c.contains("mention-gloss-paren") || c.contains("mention-gloss-double-quote") || c.contains("mention-gloss-separator") || c.contains("annotation-paren")) continue;
          else if (c.contains("tr") || c.contains("mention-tr")) out.push({ t: "tr", v: n.textContent.trim() });
          else if (n.tagName === "A" && /Appendix:Glossary/.test(n.getAttribute("href") || "")) out.push({ t: "text", v: n.textContent });
          else if (n.tagName === "A" && c.contains("extiw") && /wikipedia\.org|^\/wiki\/w:/.test(n.getAttribute("href") || "")) out.push({ t: "lang", v: n.textContent.trim(), wiki: true });
          else if (c.contains("mention") || (n.tagName === "I" && n.querySelector("a")) || n.tagName === "A") out.push({ t: "form", node: n });
          else if (n.tagName === "SUP" || c.contains("reference")) out.push({ t: "ref", node: n });
          else if (n.tagName === "SPAN" && !n.className && !n.getAttribute("lang")) walk(n);
          else if (n.tagName === "I" || n.tagName === "B" || n.tagName === "SPAN") out.push({ t: "form", node: n });
          else out.push({ t: "other", node: n });
        }
      };
      walk(p);
      const merged = [];
      for (const tk of out) {
        const last = merged[merged.length - 1];
        if (tk.t === "text" && last && last.t === "text") last.v += tk.v; else merged.push(tk);
      }
      return merged;
    }

    // split one text token at sentence ends -> [before, after] or null
    function sentenceSplit(v) {
      const re = /\.(?=\s+[A-Z“"(]|\s*$)/g;
      let m;
      while ((m = re.exec(v))) {
        if (ABBR_BEFORE.test(v.slice(0, m.index))) continue;
        return [v.slice(0, m.index), v.slice(m.index + 1)];
      }
      return null;
    }

    function parseChain(toks, ownLang) {
      const first = toks[0];
      if (!first || first.t !== "text") return null;
      const sm = START.exec(first.v);
      if (!sm) return null;
      const startTag = sm[1].trim();
      if (startTag && !TAG_OK.test(startTag)) return null;
      const steps = [];
      let cur = { lang: null, items: [], tag: (sm[2] ? "root" : sm[3] ? sm[3] : startTag).toLowerCase(), note: "" };
      steps.push(cur);
      let i = 1, rest = [];
      for (; i < toks.length; i++) {
        const tk = toks[i];
        if (tk.t === "text") {
          const semi = /;\s*(.*)$/s.exec(tk.v);
          if (semi && RELS.some(([re]) => re.test(semi[1]))) {
            const before = tk.v.slice(0, semi.index).replace(/^[\s,]+|[\s,]+$/g, "");
            if (before) { cur.note += (cur.note ? "; " : "") + before; }
            rest = [{ t: "text", v: semi[1].replace(/^./, (x) => x.toUpperCase()) }, ...toks.slice(i + 1)];
            break;
          }
          const sp = sentenceSplit(tk.v);
          const v = sp ? sp[0] : tk.v;
          const lm = LINK.exec(v);
          if (lm && !sp) {
            let pre = v.slice(0, lm.index).replace(/^[\s,;]+/, "").replace(/[\s,]+$/, "");
            if (/\b(also|alternatively|or)\b/i.test(pre)) {
              rest = [{ t: "text", v: pre.replace(/^./, (x) => x.toUpperCase()) + " from " }, ...toks.slice(i + 1)];
              break;
            }
            let tag = "";
            const parts = pre.split(/\s*;\s*/);
            const last = parts.pop();
            if (TAG_OK.test(last)) { tag = last.trim(); if (parts.length) cur.note += (cur.note ? "; " : "") + parts.join("; "); }
            else cur.note += (cur.note ? "; " : "") + pre;
            if (cur.note.length > 90) return null;
            cur = { lang: null, items: [], tag: (lm[1] ? (tag ? tag + " " : "") + "root" : tag).toLowerCase(), note: "" };
            steps.push(cur);
            continue;
          }
          if (!GLUE.test(v)) {
            let note = v.replace(/^[\s,;]+|[\s,;]+$/g, "");
            if (/^\(.*\)$/.test(note)) note = note.slice(1, -1);
            if (note) { cur.note += (cur.note ? "; " : "") + note; if (cur.note.length > 90) return null; }
          } else if (v.trim() && cur.items.length) cur.items.push({ sep: v.replace(/^\s+|\s+$/g, "").replace(/^,$/, ",") });
          if (sp) { rest = [{ t: "text", v: sp[1] }, ...toks.slice(i + 1)]; break; }
          continue;
        }
        if (tk.t === "lang") {
          if (!cur.lang && !cur.items.length) cur.lang = tk.v;
          else cur.items.push({ lang: tk.v });
        } else if (tk.t === "form") cur.items.push({ form: tk.node });
        else if (tk.t === "gloss") cur.items.push({ gloss: tk.v });
        else if (tk.t === "tr") cur.items.push({ tr: tk.v });
        else if (tk.t === "ref") cur.items.push({ ref: tk.node });
        else return null;
      }
      if (!steps[0].lang && ownLang && steps[0].items.some((x) => x.form)) steps[0].lang = ownLang;
      if (!steps[0].lang) return null;
      if (steps.some((s) => !s.items.some((x) => x.form) && !s.lang)) return null;
      if (!steps[0].items.some((x) => x.form)) return null;
      // steps without their own language continue the previous one
      for (let k = 1; k < steps.length; k++) if (!steps[k].lang) { steps[k].lang = steps[k - 1].lang; steps[k].cont = true; }
      return { steps, rest };
    }

    function sentences(toks) {
      const out = [];
      let cur = [];
      for (const tk of toks) {
        if (tk.t !== "text") { cur.push(tk); continue; }
        let v = tk.v, sp;
        while ((sp = sentenceSplit(v))) {
          if (sp[0].trim()) cur.push({ t: "text", v: sp[0] + "." });
          else if (cur.length) cur.push({ t: "text", v: "." });
          if (cur.some((x) => x.t !== "text" || x.v.trim() !== ".")) out.push(cur);
          cur = [];
          v = sp[1];
        }
        if (v) cur.push({ t: "text", v });
      }
      if (cur.some((x) => x.t !== "text" || x.v.trim())) out.push(cur);
      return out;
    }

    function classify(sent) {
      if (!sent.length || sent[0].t !== "text") return null;
      const txt = sent[0].v.replace(/^\s+/, "");
      for (const [re, label] of RELS) {
        const m = re.exec(txt);
        if (m) {
          const body = [{ t: "text", v: txt.slice(m[0].length) }, ...sent.slice(1)];
          // drop the final full stop
          const last = body[body.length - 1];
          if (last.t === "text") last.v = last.v.replace(/\.\s*$/, "");
          if (label === "Alternatively" || label === "Compare") {
            // show the alternative as its own small chain: a ← b ← c
            for (const tk of body) if (tk.t === "text" && /^[\s,;]*from\s*$/i.test(tk.v)) { tk.t = "sep"; tk.v = "←"; }
          }
          return { label, note: m[1] ? m[1].toLowerCase() : "", body };
        }
      }
      return null;
    }

    const langName = (v, S) => (S.abbrevPIE && v === "Proto-Indo-European" ? "PIE" : v);

    function renderItems(items, S, paren) {
      const frag = D.createDocumentFragment();
      let pendingTr = null;
      const flushTr = (gloss) => {
        if (pendingTr == null && gloss == null) return;
        const g = h("span", { class: "wkc-ety-gloss" });
        if (paren) g.append(" (");
        else g.append(" ");
        if (pendingTr != null) g.append(h("span", { class: "wkc-ety-tr", text: pendingTr }));
        if (pendingTr != null && gloss != null) g.append(", ");
        if (gloss != null) g.append("“" + gloss + "”");
        if (paren) g.append(")");
        frag.append(g);
        pendingTr = null;
      };
      for (const it of items) {
        if (it.tr != null) { if (pendingTr != null) flushTr(null); pendingTr = it.tr; continue; }
        if (it.gloss != null) { flushTr(it.gloss); continue; }
        flushTr(null);
        if (it.form) { const c = it.form.cloneNode(true); c.classList.add("wkc-ety-form"); frag.append(c); }
        else if (it.lang) frag.append(" ", h("span", { class: "wkc-ety-lang-inline", text: langName(it.lang, S) }), " ");
        else if (it.ref) frag.append(it.ref.cloneNode(true));
        else if (it.sep) frag.append(/^[,]$/.test(it.sep) ? ", " : " " + it.sep + " ");
        else if (it.text != null) frag.append(it.text);
      }
      flushTr(null);
      return frag;
    }

    // sentence tokens -> items (for relation rows and leftover prose)
    function sentItems(sent) {
      return sent.map((tk) => {
        if (tk.t === "text") return { text: tk.v };
        if (tk.t === "sep") return { sep: tk.v };
        if (tk.t === "lang") return { lang: tk.v };
        if (tk.t === "form") return { form: tk.node };
        if (tk.t === "gloss") return { gloss: tk.v };
        if (tk.t === "tr") return { tr: tk.v };
        return { ref: tk.node };
      });
    }

    function build(sub, S, ownLang) {
      const ps = Array.from(sub.children).filter((n) => n.tagName === "P");
      const p0 = ps[0];
      if (!p0) return;
      const toks0 = tokens(p0);
      let chain = parseChain(toks0, ownLang);
      let formed = null;
      if (!chain) {
        // "From estää (“to prevent”) + -e." -> a "Formed from" row
        const ss = sentences(toks0);
        const s0 = ss[0];
        if (!s0 || s0[0].t !== "text" || !/^\s*from\s+/i.test(s0[0].v)) return;
        if (!s0.some((x) => x.t === "text" && /\+/.test(x.v))) return;
        const body = [{ t: "text", v: s0[0].v.replace(/^\s*from\s+/i, "") }, ...s0.slice(1)];
        const last = body[body.length - 1];
        if (last.t === "text") last.v = last.v.replace(/\.\s*$/, "");
        formed = { label: "Formed from", note: "", body };
        chain = { steps: [], rest: ss.slice(1).flat() };
      }

      // merge consecutive steps in the same language
      const lines = [];
      for (const st of chain.steps) {
        const prev = lines[lines.length - 1];
        if (prev && (st.cont || st.lang === prev.lang)) prev.parts.push(st);
        else lines.push({ lang: st.lang, parts: [st] });
      }
      const ol = h("ol", { class: "wkc-ety-chain" });
      for (const ln of lines) {
        const forms = h("span", { class: "wkc-ety-forms" });
        ln.parts.forEach((st, k) => {
          if (k) forms.append(h("span", { class: "wkc-ety-arrow", text: " ← " }));
          if (st.tag) forms.append(h("span", { class: "wkc-ety-tag", text: st.tag + " " }));
          forms.append(renderItems(st.items, S, false));
          if (st.note) forms.append(h("span", { class: "wkc-ety-note", text: " (" + st.note + ")" }));
        });
        ol.append(h("li", {}, h("span", { class: "wkc-ety-lang", text: langName(ln.lang, S) }), forms));
      }

      // the rest of the first paragraph, then any following paragraphs that are
      // nothing but relation sentences ("Cognate with …")
      const rows = formed ? [formed] : [], prose = [];
      for (const s of sentences(chain.rest)) {
        const c = classify(s);
        if (c) rows.push(c); else prose.push(s);
      }
      const consumed = [p0];
      for (const p of ps.slice(1)) {
        const ss = sentences(tokens(p));
        const cs = ss.map(classify);
        if (ss.length && cs.every(Boolean)) { rows.push(...cs); consumed.push(p); }
      }

      const box = h("div", { class: "wkc-ety" }, chain.steps.length ? ol : null);
      if (rows.length) {
        const dl = h("dl", { class: "wkc-ety-rel" });
        for (const r of rows) {
          const dd = h("dd", {});
          const items = sentItems(r.body);
          const nForms = items.filter((x) => x.form).length;
          const content = renderItems(items, S, true);
          if (r.note) dd.append(h("span", { class: "wkc-ety-note", text: `${r.note} · ` }));
          if (r.label === "Cognates" && nForms > 6) {
            dd.append(h("details", { class: "wkc-ety-more" }, h("summary", { text: `${nForms} cognates` }), h("div", {}, content)));
          } else dd.append(content);
          dl.append(h("dt", { text: r.label }), dd);
        }
        box.append(dl);
      }
      for (const s of prose) box.append(h("p", { class: "wkc-ety-prose" }, renderItems(sentItems(s), S, true)));

      const tgl = h("button", { type: "button", class: "wkc-ety-toggle", text: "original text" });
      box.append(tgl);
      tgl.addEventListener("click", () => {
        const show = sub.classList.toggle("wkc-ety-show-orig");
        tgl.textContent = show ? "hide original" : "original text";
      });
      consumed.forEach((p) => p.classList.add("wkc-ety-orig"));
      p0.before(box);
    }
    return { build };
  })();

  // =====================================================================
  // Audio rows
  // =====================================================================
  const VARIETY = /^(Mandarin|Cantonese|Taishanese|Hakka|Hokkien|Teochew|Wu|Min Dong|Min Nan|Min Bei|Gan|Xiang|Jin|Dungan|Southern Min|Eastern Min|Northern Min)/;
  function audioRow(el) {
    // el: table.audiotable or a bare <audio>
    const audio = el.tagName === "AUDIO" ? el : $("audio", el);
    if (!audio) return null;
    let label = "";
    if (el.tagName === "TABLE" && el.rows[0] && el.rows[0].cells[0]) {
      label = el.rows[0].cells[0].textContent.trim().replace(/:\s*$/, "");
      const paren = /\(([^)]+)\)/.exec(label);
      label = paren ? paren[1] : label.replace(/^Audio\s*/i, "");
    }
    if (!label) {
      // Chinese pronunciation box: find the variety this audio sits under
      for (let li = el.closest("li"); li; li = li.parentElement && li.parentElement.closest("li")) {
        const m = VARIETY.exec(li.textContent.trim());
        if (m) { label = m[1]; break; }
      }
    }
    const player = h("audio", { controls: true, preload: "none" });
    for (const src of $$("source", audio)) player.append(h("source", { src: src.getAttribute("src"), type: src.getAttribute("type") }));
    if (!player.children.length) {
      const file = audio.getAttribute("src") ||
        (audio.dataset.mwtitle && "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(audio.dataset.mwtitle));
      if (!file) return null;
      player.src = file;
    }
    const fileLink = el.tagName === "TABLE" ? $("td.audiometa a, a[href*='/File:']", el) : null;
    return h("li", { class: "wkc-audio" },
      h("span", { class: "wkc-audio-label", text: label || "Audio" }), player,
      fileLink ? h("a", { class: "wkc-audio-file", href: abs(fileLink.getAttribute("href")), title: "File page", text: "file" }) : null);
  }
  function forvoRow(title) {
    return h("li", { class: "wkc-audio wkc-forvo" },
      h("span", { class: "wkc-audio-label", text: "Forvo" }),
      h("a", { href: fill(WKC_FORVO, title), target: "_blank", rel: "noopener", text: `Search pronunciations of “${title}” ↗` }));
  }

  // =====================================================================
  // Quotations: passage first, then "— Author, Title (date)", full source on demand
  // =====================================================================
  function compactQuote(cw) {
    const src = cw.querySelector(":scope > .cited-source");
    const body = cw.querySelector(":scope > dl");
    if (!src || !body || !body.querySelector(".e-quotation")) return;
    const full = src.textContent.replace(/\s+/g, " ").trim();
    const dm = /^([^,]*\d[^,]*),\s*/.exec(full);
    const date = dm ? dm[1].replace(/\s*\((?:date\s+)?(?:written|published|composed|recorded)[^)]*\)/i, "").trim() : "";
    const rest = dm ? full.slice(dm[0].length) : full;
    let title = "", quoted = false, at = -1;
    const qm = /“([^”]+)”/.exec(rest);
    const citeEl = src.querySelector("cite");
    if (qm) { title = qm[1]; quoted = true; at = qm.index; }
    else if (citeEl) { title = citeEl.textContent.replace(/\s+/g, " ").trim(); at = rest.indexOf(title); }
    title = title.replace(/\s*\[(?:…|\.\.\.)\]/g, "").replace(/[\s,:;]+$/, "");
    if (title.length > 70) { const cut = title.search(/[:;]/); if (cut > 10) title = title.slice(0, cut); }
    let author = at > 0 ? rest.slice(0, at).replace(/[\s,]+$/, "").replace(/,?\s+in$/, "") : "";
    if (author.length > 70 || /\d{4}/.test(author)) author = "";
    if (!title && !author) return;

    const fullBox = h("div", { class: "wkc-quote-full", hidden: true }, src);
    const more = h("button", { type: "button", class: "wkc-quote-more", text: "source" });
    more.addEventListener("click", () => { fullBox.hidden = !fullBox.hidden; more.classList.toggle("open", !fullBox.hidden); });
    const attr = h("div", { class: "wkc-quote-src" }, "— ",
      author ? author + (title ? ", " : "") : null,
      title ? (quoted ? "“" + title + "”" : h("cite", { text: title })) : null,
      date ? ` (${date})` : null, " ", more);
    cw.replaceChildren(h("div", { class: "wkc-quote-text" }, body), attr, fullBox);
    cw.classList.add("wkc-quote");
  }

// =====================================================================
// Parse, sanitize and fix URLs (the HTML is shown inside Obsidian, not on
// wiktionary.org, so protocol-relative and site-relative URLs need a host)
// =====================================================================
function parse(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, iframe, object, embed, link, meta, noscript, form").forEach((n) => n.remove());
  for (const el of Array.from(doc.body.querySelectorAll("*"))) {
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on")) { el.removeAttribute(a.name); continue; }
      if ((n === "href" || n === "src") && /^\s*javascript:/i.test(a.value)) { el.removeAttribute(a.name); continue; }
      if (n === "src" || n === "poster" || n === "resource") {
        if (/^\/\//.test(a.value)) el.setAttribute(a.name, "https:" + a.value);
        else if (/^\//.test(a.value)) el.setAttribute(a.name, WIKT + a.value);
      } else if (n === "srcset") {
        el.setAttribute(a.name, a.value.replace(/(^|,\s*)\/\//g, "$1https://"));
      } else if (n === "href" && /^\/\//.test(a.value)) {
        el.setAttribute(a.name, "https:" + a.value);
      }
    }
  }
  const src = doc.querySelector(".mw-parser-output") || doc.body;
  const po = D.importNode(src, true);
  if (po.tagName === "BODY") {
    const div = h("div", { class: "mw-parser-output" });
    div.append(...Array.from(po.childNodes));
    return div;
  }
  return po;
}

// =====================================================================
// Interactive bits Wiktionary's own scripts normally add
// =====================================================================
function behaviors(po) {
  // show/hide boxes (inflection tables, translations…): start closed
  for (const f of $$(".NavFrame", po)) {
    const head = $(":scope > .NavHead", f);
    if (!head) continue;
    const a = h("a", { role: "button", tabindex: "0", text: "show" });
    head.prepend(h("span", { class: "NavToggle" }, a));
    head.classList.add("wkc-clickable");
    head.addEventListener("click", (e) => {
      const link = e.target.closest("a");
      if (link && link !== a) return;
      e.preventDefault();
      const open = f.classList.toggle("wkc-open");
      a.textContent = open ? "hide" : "show";
    });
  }
  // "more / less" switchers (Chinese pronunciation, etc.)
  for (const sw of $$(".vsSwitcher", po)) {
    const a = h("a", { role: "button", tabindex: "0", class: "wkc-vs-toggle", text: "more ▾" });
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const open = sw.classList.toggle("wkc-open");
      a.textContent = open ? "less ▴" : "more ▾";
    });
    const slot = $(".vsToggleElement", sw);
    if (slot) slot.append(a); else sw.prepend(a);
  }
  // mw-collapsible tables and boxes
  for (const c of $$(".mw-collapsible", po)) {
    const a = h("a", { role: "button", tabindex: "0", class: "wkc-coll-toggle" });
    const label = () => { a.textContent = c.classList.contains("mw-collapsed") ? "show" : "hide"; };
    label();
    a.addEventListener("click", (e) => { e.preventDefault(); c.classList.toggle("mw-collapsed"); label(); });
    const slot = c.tagName === "TABLE" ? $("caption, tr:first-child > th:last-child, tr:first-child > td:last-child", c) : null;
    if (slot) slot.append(" ", a); else c.before(h("div", { class: "wkc-coll-bar" }, a));
  }
}

const NYM_LABEL = /^(synonym|antonym|hypernym|hyponym|meronym|holonym|troponym|comeronym|coordinate-term|parasynonym|imperfective|perfective|alternative-form|abbreviation)s?$/;
function senseToggles(po) {
  const firstBlock = (li) => Array.from(li.children).find((c) => /^(DL|UL|OL|DIV|TABLE)$/.test(c.tagName));
  const pill = (cls, text, targets) => {
    const a = h("a", { role: "button", tabindex: "0", text: text + " ▾" });
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const open = !targets[0].classList.contains("wkc-open");
      targets.forEach((t) => t.classList.toggle("wkc-open", open));
      a.textContent = text + (open ? " ▴" : " ▾");
    });
    return h("span", { class: cls }, a);
  };
  for (const li of $$(".wkc-senses li", po)) {
    const quotes = Array.from(li.children).filter((c) => c.tagName === "UL" && Array.from(c.children).some((x) => x.querySelector(":scope > .citation-whole")));
    const nyms = Array.from(li.children).filter((c) => c.tagName === "DL" && c.querySelector(":scope > dd > .nyms"));
    if (!quotes.length && !nyms.length) continue;
    const at = firstBlock(li);
    const add = (el) => { if (at) li.insertBefore(el, at); else li.append(el); li.insertBefore(D.createTextNode(" "), el); };
    if (nyms.length) {
      const kinds = [];
      for (const dl of nyms) {
        dl.classList.add("wkc-nyms-dl");
        for (const s of $$(".nyms", dl)) for (const c of s.classList) if (NYM_LABEL.test(c)) {
          const k = c.replace(/-/g, " ").replace(/s?$/, "s");
          if (!kinds.includes(k)) kinds.push(k);
        }
      }
      add(pill("nyms-toggle", kinds.length ? kinds.join(", ") : "related terms", nyms));
    }
    if (quotes.length) {
      quotes.forEach((u) => u.classList.add("wikt-quote-container"));
      const n = quotes.reduce((k, u) => k + u.children.length, 0);
      add(pill("HQToggle", n === 1 ? "quotation" : "quotations", quotes));
    }
  }
}

// =====================================================================
// Build
// =====================================================================
export function render(p: ParsedPage, S: DictatSettings): Rendered {
  try {
    const po = parse(p.html);
    behaviors(po);
    return build(po, p, S);
  } catch (err) {
    console.error("[dictat] transform failed; showing the entry as written.", err);
    const po = parse(p.html);
    behaviors(po);
    const page = h("div", { class: "wkc-page wkc-raw" },
      h("header", { class: "wkc-header" }, h("h1", { class: "wkc-title", text: p.title })), po);
    return { page, reveal: (id) => { const t = page.querySelector(`[id="${CSS.escape(id)}"]`); if (t) t.scrollIntoView(); return !!t; } };
  }
}

function build(po, p: ParsedPage, S: DictatSettings): Rendered {
  const title = p.title;
  const cats = (p.categories || []).filter((c) => !c.hidden).map((c) => ({
    href: WIKT + "/wiki/Category:" + encodeURIComponent(c.category),
    text: c.category.replace(/_/g, " ")
  }));
  const revid = p.revid;
  const pageName = encodeURIComponent(title.replace(/ /g, "_"));

  po.querySelectorAll(".mw-editsection, .printfooter, .minitoc, .sister-project, .sister-wikipedia, .maintenance-box, .request-box, .mw-empty-elt, #toc, .toc")
    .forEach((n) => n.remove());
  unwrapParsoidSections(po);

  // ----- language sections -----
  let sections = [];
  let cur = null;
  for (const n of Array.from(po.childNodes)) {
    if (n.nodeType === 1 && hLevel(n) === 2) {
      const hn = hNode(n);
      const lang = hText(hn);
      const sec = h("section", { class: "wkc-lang" + (CJK_LANGS.has(lang) ? " wkc-cjk" : ""), "data-lang": lang });
      po.insertBefore(sec, n);
      n.classList.add("wkc-sechead");
      sec.append(n);
      cur = { el: sec, lang, id: hId(hn), hn };
      sections.push(cur);
      continue;
    }
    if (cur) cur.el.append(n);
    else if (n.nodeType === 1) n.classList.add("wkc-preamble");
  }
  for (const s of sections) {
    let last = s.el.lastElementChild;
    while (last && last.tagName === "HR") { last.remove(); last = s.el.lastElementChild; }
  }

  // ----- sub-sections: each heading + the content up to the next heading -----
  for (const s of sections) {
    let sub = null;
    for (const n of Array.from(s.el.childNodes)) {
      if (n.nodeType === 1 && n.classList.contains("wkc-sechead")) continue;
      const lvl = n.nodeType === 1 ? hLevel(n) : 0;
      if (lvl >= 3) {
        const hn = hNode(n);
        const t = hText(hn);
        const major = MAJOR.test(t) || POS.has(t);
        hn.classList.add(major ? "wkc-h-major" : "wkc-h-minor");
        sub = h("div", { class: "wkc-sub", "data-sec": slug(t) });
        n.before(sub);
        sub.append(n);
        continue;
      }
      if (sub) sub.append(n);
    }
  }

  // ----- headword lines, sense lists -----
  for (const hw of $$("strong.headword", po)) {
    const line = hw.closest("p, .headword-line") || hw.parentElement;
    if (line) line.classList.add("wkc-headword");
  }
  for (const ol of $$(".wkc-lang > ol, .wkc-sub > ol", po)) ol.classList.add("wkc-senses");
  senseToggles(po);

  // ----- pronunciation: audio only (+ Forvo when there is none) -----
  if (S.audioOnly) {
    for (const sub of $$(".wkc-sub[data-sec='pronunciation']", po)) {
      const head = sub.firstElementChild;
      const body = Array.from(sub.childNodes).filter((n) => n !== head);
      const found = [];
      for (const n of body) {
        if (n.nodeType !== 1) continue;
        const tables = n.matches("table.audiotable") ? [n] : $$("table.audiotable", n);
        found.push(...tables);
        for (const a of $$("audio", n)) if (!a.closest("table.audiotable")) found.push(a);
      }
      const rows = found.map(audioRow).filter(Boolean);
      body.forEach((n) => n.remove());
      const list = h("ul", { class: "wkc-audio-list" }, ...rows);
      if (!rows.length && S.forvo) list.append(forvoRow(title));
      if (list.children.length) sub.append(list);
      else sub.remove();
    }
  }
  for (const tbl of $$("table.audiotable", po)) {
    const row = audioRow(tbl);
    if (row) tbl.replaceWith(h("ul", { class: "wkc-audio-list wkc-audio-inline" }, row));
  }
  if (!S.audioOnly) {
    for (const li of $$(".wkc-lang li", po)) {
      const f = li.firstChild;
      if (f && f.nodeType === 3) {
        const m = /^\s*(Rhymes|Hyphenation|Homophones?|Syllabification|Paronyms?):\s*/.exec(f.nodeValue);
        if (m) { f.nodeValue = f.nodeValue.slice(m[0].length); li.insertBefore(h("span", { class: "wkc-label", text: m[1] }), f); }
      }
    }
    for (const a of $$("a[href*='International_Phonetic_Alphabet']", po)) {
      a.classList.add("wkc-label");
      const sup = a.nextElementSibling;
      if (sup && sup.tagName === "SUP" && /key/.test(sup.textContent)) sup.classList.add("wkc-ipa-key");
      const after = (sup && sup.classList.contains("wkc-ipa-key") ? sup : a).nextSibling;
      if (after && after.nodeType === 3) after.nodeValue = after.nodeValue.replace(/^\s*:\s*/, "");
    }
  }

  // ----- translations: fold every sense table into one disclosure -----
  for (const sub of $$(".wkc-sub[data-sec='translations']", po)) {
    const head = sub.firstElementChild;
    const body = Array.from(sub.childNodes).filter((n) => n !== head);
    const frames = body.filter((n) => n.nodeType === 1 && n.matches(".NavFrame, .pseudo"));
    if (!frames.length) continue;
    const inner = h("div", { class: "wkc-details-body" });
    body.forEach((n) => inner.append(n));
    sub.append(h("details", { class: "wkc-details wkc-trans" },
      h("summary", { text: `Show translations · ${frames.length} ${frames.length === 1 ? "sense" : "senses"}` }), inner));
  }

  // ----- figures: sound clips become audio rows; image tables lose table styling -----
  for (const fig of $$("figure", po)) {
    const audio = $("audio", fig);
    if (!audio || $("img, video", fig)) continue;
    const row = audioRow(audio);
    if (!row) continue;
    const cap = $("figcaption", fig);
    if (cap) row.append(h("span", { class: "wkc-audio-caption" }, ...cap.childNodes));
    fig.replaceWith(h("ul", { class: "wkc-audio-list" }, row));
  }
  for (const t of $$("table", po)) if ($("img, video", t)) t.classList.add("wkc-plain");

  // ----- show/hide boxes: runs become one list -----
  for (const head of $$(".NavHead", po)) {
    for (const n of Array.from(head.childNodes)) {
      if (n.nodeType === 3) { n.nodeValue = n.nodeValue.replace(/^[\s ]+/, ""); if (n.nodeValue) break; }
      else if (!n.classList || !n.classList.contains("NavToggle")) break;
    }
  }
  const isSkip = (n) => n && (n.tagName === "LINK" || n.tagName === "STYLE");
  const unitFrame = (n) => {
    if (!n || n.nodeType !== 1) return null;
    if (n.classList.contains("NavFrame")) return n;
    if (n.tagName !== "DIV" || n.className) return null;
    const kids = Array.from(n.children).filter((k) => !isSkip(k));
    return kids.length === 1 && kids[0].classList.contains("NavFrame") ? kids[0] : null;
  };
  for (const f of $$(".NavFrame", po)) {
    if (f.closest(".wkc-navgroup, .wkc-trans") || f.parentElement.closest(".NavFrame")) continue;
    const first = f.parentElement.tagName === "DIV" && !f.parentElement.className && unitFrame(f.parentElement) === f ? f.parentElement : f;
    const run = [first];
    let n = first.nextElementSibling;
    while (n && (isSkip(n) || unitFrame(n))) { if (!isSkip(n)) run.push(n); n = n.nextElementSibling; }
    if (run.length < 2) continue;
    const g = h("div", { class: "wkc-navgroup" });
    first.before(g);
    for (const u of run) g.append(unitFrame(u));
    for (const u of run) if (u !== unitFrame(u) && !u.querySelector(".NavFrame")) u.remove();
  }

  // ----- quotations -----
  if (S.quoteStyle === "compact") {
    for (const cw of $$(".wkc-lang .citation-whole", po)) {
      try { compactQuote(cw); } catch (e) { /* leave as written */ }
    }
  }

  // ----- etymology timeline (every language except Chinese and Korean) -----
  if (S.etyStyle === "timeline") {
    for (const s of sections) {
      if (NO_ETY.has(s.lang)) continue;
      for (const sub of $$(".wkc-sub[data-sec='etymology']", s.el)) {
        try { ETY.build(sub, S, s.lang); } catch (e) { console.warn("[dictat] etymology skipped", e); }
      }
    }
  }

  // ----- character boxes (zh-forms, "Hanja in this term", ja-kanjitab) -----
  for (const s of sections) {
    if (!s.el.classList.contains("wkc-cjk")) continue;
    for (const t of $$("table", s.el)) {
      if (t.closest(".wkc-box, .NavFrame, .mw-collapsible, .zhpron")) continue;
      const charLinks = $$("a", t).filter((a) => HAN1.test(a.textContent.trim()));
      const rows = t.rows ? t.rows.length : 0;
      if (!charLinks.length || rows > 8) continue;
      const floated = t.classList.contains("floatright") || /float\s*:\s*right/.test(t.getAttribute("style") || "");
      if (!(/in this term/i.test(t.textContent) || floated)) continue;
      t.classList.add("wkc-box");
      t.removeAttribute("style");
      charLinks.forEach((a) => a.classList.add("wkc-box-char"));
      for (const th of $$("th[colspan], td[colspan]", t)) if (/in this term/i.test(th.textContent)) th.classList.add("wkc-box-label");
    }
  }

  // ----- CJK term lists: short items flow inline, separated by dots -----
  for (const s of sections) {
    if (!s.el.classList.contains("wkc-cjk")) continue;
    for (const ul of $$("ul", s.el)) {
      if (ul.closest(".wkc-senses, .NavFrame, table, .zhpron, .wkc-audio-list")) continue;
      const lis = Array.from(ul.children).filter((c) => c.tagName === "LI");
      if (lis.length < 2) continue;
      const ok = lis.every((li) => !li.querySelector("ul, ol, dl, table") && li.textContent.trim().length <= 32 && li.querySelector(CJK_SEL));
      if (!ok) continue;
      ul.classList.add("wkc-inline");
      if (!S.cjkRomanization) {
        for (const li of lis) {
          const keep = li.querySelector(CJK_SEL);
          const top = keep && Array.from(li.childNodes).find((c) => c === keep || (c.nodeType === 1 && c.contains(keep)));
          if (top) li.replaceChildren(top);
        }
      }
    }
  }

  // ----- Naver: red links to Hangul titles -----
  if (S.naverRedLinks) {
    for (const a of $$("a.new", po)) {
      let t = null;
      try { t = new URL(abs(a.getAttribute("href"))).searchParams.get("title"); } catch (e) { /* ignore */ }
      if (t && HANGUL_ONLY.test(t.replace(/_/g, " "))) {
        const q = t.replace(/_/g, " ");
        a.setAttribute("href", fill(WKC_NAVER, q));
        a.classList.add("wkc-naver-link");
        a.title = `${q} on Naver Dictionary`;
      }
    }
  }

  // ----- wide tables scroll inside the column -----
  for (const t of $$("table", po)) {
    if (t.classList.contains("wkc-box") || t.classList.contains("wkc-plain") || t.parentElement.closest("table") || t.parentElement.classList.contains("wkc-scroll")) continue;
    const wrap = h("div", { class: "wkc-scroll" });
    t.replaceWith(wrap);
    wrap.append(t);
  }

  // ----- preferred languages first -----
  if (S.moveToTop && sections.length > 1) {
    const order = S.preferred.map((pr) => sections.find((s) => s.lang === pr)).filter(Boolean);
    const restS = sections.filter((s) => !order.includes(s));
    const mark = D.createComment("wkc");
    sections[0].el.before(mark);
    for (const s of order) mark.before(s.el);
    mark.remove();
    sections = order.concat(restS);
  }

  // ----- page shell -----
  const hw0 = $(".wkc-lang strong.headword", po);
  const h1 = h("h1", { class: "wkc-title" },
    h("span", { lang: hw0 ? hw0.getAttribute("lang") : null, class: hw0 ? scriptClasses(hw0) : null, text: title }));
  const header = h("header", { class: "wkc-header" },
    h1, h("p", { class: "wkc-tagline" }, "From ", h("a", { href: WIKT + "/wiki/" + pageName, text: "Wiktionary" }), ", the free dictionary"));
  const hat = $$(":scope > .wkc-preamble", po).filter((n) => n.tagName !== "STYLE" && n.textContent.trim());
  if (hat.length) header.append(h("div", { class: "wkc-hatnotes" }, ...hat));

  if (S.naverBanner && HANGUL_ONLY.test(title) && !sections.some((s) => KOREAN_LANGS.has(s.lang))) {
    header.append(h("p", { class: "wkc-banner" }, "No Korean entry on Wiktionary · ",
      h("a", { href: fill(WKC_NAVER, title), text: "look up on Naver ↗" })));
  }

  // which languages start open
  const pref = new Set(S.preferred);
  const collapseSome = sections.length > S.collapseAbove;
  const anyPreferred = sections.some((s) => pref.has(s.lang));
  sections.forEach((s, i) => { s.startOpen = !collapseSome || (anyPreferred ? pref.has(s.lang) : i === 0); });
  const someHidden = sections.some((s) => !s.startOpen);

  // Contents: open languages, plus the hidden ones behind "N more languages"
  let toc = null;
  const tocItems = new Map();
  const wantToc = someHidden || (S.toc === "always" ? sections.length >= 1 : S.toc === "multi" ? sections.length > 1 : false);
  if (wantToc) {
    const order = [...S.preferred.map((pr) => sections.find((s) => s.lang === pr)).filter(Boolean)];
    for (const s of sections) if (!order.includes(s)) order.push(s);
    const compact = sections.length > 6;
    const mk = (s) => { const li = h("li", {}, h("a", { href: "#" + s.id, text: s.lang })); tocItems.set(s, li); return li; };
    const openList = h(compact ? "ul" : "ol", { class: "wkc-toc-open-list" }, ...order.filter((s) => s.startOpen).map(mk));
    toc = h("nav", { class: "wkc-toc" + (compact ? " wkc-toc-compact" : ""), "aria-label": "Contents" },
      h("h2", { text: `Contents · ${sections.length} ${sections.length === 1 ? "language" : "languages"}` }), openList);
    const hidden = order.filter((s) => !s.startOpen);
    if (hidden.length) {
      toc.append(h("details", { class: "wkc-toc-more" },
        h("summary", { text: `${hidden.length} more ${hidden.length === 1 ? "language" : "languages"}` }),
        h("ul", {}, ...hidden.map(mk))));
    }
  }
  let catBox = null;
  if (cats.length) {
    catBox = h("details", { class: "wkc-details wkc-cats" }, h("summary", { text: "Categories" }),
      h("div", { class: "wkc-details-body" }, h("ul", {}, ...cats.map((c) => h("li", {}, h("a", { href: c.href, text: c.text }))))));
  }
  const footer = h("footer", { class: "wkc-footer" },
    h("p", {},
      revid ? "Retrieved from " : null,
      revid ? h("a", { href: `${WIKT}/w/index.php?title=${pageName}&oldid=${revid}`, text: `revision ${revid}` }) : null,
      revid ? " · " : null,
      "Text available under ", h("a", { href: "https://creativecommons.org/licenses/by-sa/4.0/", text: "CC BY-SA 4.0" }),
      "; additional terms may apply."),
    h("p", {},
      h("a", { href: `${WIKT}/wiki/${pageName}`, text: "Open on Wiktionary" }), " · ",
      h("a", { href: `${WIKT}/w/index.php?title=${pageName}&action=edit`, text: "Edit" }), " · ",
      h("a", { href: `${WIKT}/w/index.php?title=${pageName}&action=history`, text: "History" }), " · ",
      h("a", { href: `${WIKT}/wiki/Talk:${pageName}`, text: "Discussion" })));

  const page = h("div", { class: "wkc-page" }, header, toc, po, catBox, footer);

  // ----- language sections: open / hidden -----
  sections.forEach((s) => {
    const btn = h("button", { type: "button", class: "wkc-toggle", title: "Hide this language" });
    const inner = s.hn.querySelector(".mw-headline") || s.hn;
    btn.append(...inner.childNodes);
    inner.append(btn);
    const li = tocItems.get(s);
    const set = (open) => {
      s.el.classList.toggle("wkc-collapsed", !open);
      if (li) li.classList.toggle("wkc-toc-open", open);
    };
    if (li) li.dataset.lang = s.lang;
    btn.addEventListener("click", () => set(false));
    s.open = () => {
      set(true);
      // a picked language joins the open list in Contents
      const openList = toc && toc.querySelector(".wkc-toc-open-list");
      if (li && openList && !openList.contains(li)) {
        openList.append(li);
        const more = toc.querySelector(".wkc-toc-more");
        const left = more && more.querySelectorAll("li").length;
        if (more && !left) more.remove();
        else if (more) more.querySelector("summary").textContent = `${left} more ${left === 1 ? "language" : "languages"}`;
      }
    };
    set(s.startOpen);
  });

  const reveal = (id) => {
    const target = id && page.querySelector(`[id="${CSS.escape(id)}"]`);
    if (!target) return false;
    const s = sections.find((x) => x.el.contains(target));
    if (s && s.el.classList.contains("wkc-collapsed")) s.open();
    (s && s.id === id ? s.el : target).scrollIntoView({ block: "start" });
    return true;
  };
  return { page, reveal };
}
