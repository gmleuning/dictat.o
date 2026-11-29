# dictat for Obsidian 0.4

The dictat Chrome extension, ported to an Obsidian plugin. Look a word up and it opens in a panel as one quiet reading column, built from en.wiktionary.org. It uses the same tuning as the extension: colour, type, language order, which sections show, and how etymology, quotations and pronunciation are laid out.

## Install (manual)
1. `npm install`, then `npm run build` in this folder.
2. Copy `main.js`, `manifest.json` and `styles.css` to `<your vault>/.obsidian/plugins/dictat/`.
3. In Obsidian, go to Settings → Community plugins and turn on **dictat**.

For development, run `npm run dev` to rebuild on save.

## Use
- Click the ribbon icon (book), or run **dictat: Look up a word**. Suggestions appear as you type.
- Select a word in a note and run **dictat: Look up selection**, or right-click it and choose *Look up “…” on Wiktionary*.
- `obsidian://dictat?word=휴식` opens an entry from a link.
- In the panel: back and forward, a look-up box, links that stay in the panel (Ctrl/Cmd-click opens a new tab), and **Open on Wiktionary** and **Reload** in the view header.

## Compared with the extension
- **Same:** the cleaning and layout code (language sections, contents, etymology timelines, audio-only pronunciation with Forvo fallback, compact quotations, translation disclosures, CJK character boxes and inline term lists, Naver red links and banner), the stylesheet, and every setting.
- **New:** an "Obsidian theme" background (the default), which follows your theme and light/dark mode, plus an "Obsidian's text font" body-font choice and a setting for where lookups open.
- **Rebuilt:** Wiktionary's own scripts don't run inside Obsidian, so the plugin adds its own show/hide boxes, "more" switchers, and quotation/synonym pills.
- **Changed:**
  - Settings now live in the plugin's `data.json`, which syncs with your vault. The export/import buttons and the toolbar on/off switch are gone.
  - The "Original" layout switch is replaced by *Open on Wiktionary*.
  - A missing entry shows "Did you mean" suggestions. For a Hangul word it also opens Naver if that setting is on.

## Network
The plugin calls `en.wiktionary.org/w/api.php` (action=parse and opensearch) for each lookup. With *Load fonts from Google Fonts* on, it also loads the chosen fonts from fonts.googleapis.com. Turn that off to use only installed fonts. Audio and images load from upload.wikimedia.org.
