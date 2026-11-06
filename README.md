# LinkedIn Feed Filter (Chrome extension, MV3)

Hides four kinds of posts from `linkedin.com/feed`, and infinite scroll keeps working:

| Toggle | Detected by (see `linkedin-feed-filter-spec.md` §3) |
|---|---|
| **Promoted** | header element whose own text is exactly `Promoted` |
| **2nd-degree, no context** (on) | first actor `div[aria-label]` ending in ` 2nd` (fallback: text `• 2nd`), and **no** social-context row above the author |
| **2nd-degree, via your network** (off) | same author check, but a row above the author says why it's shown: "X likes this", "X and Y like this", "X commented on this", "X reposted this", "Followed by X", … |
| **3rd+-degree** | first actor `div[aria-label]` ending in ` 3rd+` (fallback: text `• 3rd+`) |
| **Followed by** | header element whose own text is exactly `Followed by` |

Optional extras (off by default, experimental): *Recommended for you* modules, *"X likes / commented"* posts, right-rail ads.

## Install (unpacked)

1. Open `chrome://extensions`, then turn on **Developer mode** (top right).
2. Click **Load unpacked** and select this folder (the one containing `manifest.json`).
3. Reload any open LinkedIn tab. Click the toolbar icon (pin it) for toggles and stats.

After editing code, click **Reload** on the extension card and refresh the LinkedIn tab.

## Popup

- Master on/off switch and a toggle per category. Settings use `chrome.storage.sync` and apply live without a page reload.
- Live count of hidden posts on the current tab, overall and per category. The same count shows on the toolbar badge.
- **Mode**:
  - *Collapse*: posts vanish.
  - *Placeholder*: a thin "Hidden: Promoted · Long Capture (click to show)" bar. Click it to reveal the post.
  - *Debug*: matches stay visible with a red outline and a category label. Use this after LinkedIn ships UI changes to check that detection still works.

## How it works

- `src/classifier.js` is a pure DOM classifier. It is the spec §4 reference classifier, returning **all** matching tags so per-category toggles combine correctly (e.g. a post that is both "Followed by" and 2nd-degree).
- `src/content.js` runs one `MutationObserver` on the document. It maps each mutation to its feed-item wrapper (a direct child of `[data-testid="mainFeed"]`) and re-classifies only those wrappers, batched per animation frame before paint, so nothing flashes. It also handles the feed mounting late, being replaced on SPA navigation, and cards that mount empty and fill in later.
- **Hiding never uses `display:none`.** That stops LinkedIn's lazy loader (spec §5). Hidden wrappers stay in layout at 1px height, with `opacity:0` and a negative margin equal to the list's measured `row-gap + 1px`. The nodes are never removed, and LinkedIn's own "Hide post" is never clicked.
- State is stored in `data-lf-*` attributes, not classes, because React rewrites `className` on re-render.
- Permissions: `storage` only. The content script runs only on `https://www.linkedin.com/*` and does work only on `/feed*`.

## Development

```bash
npm install     # jsdom, for tests only
npm test        # classifier + content-script integration tests (jsdom fixtures modelled on the spec)
npm run icons   # regenerate icons (stdlib Python)
npm run zip     # package for the Chrome Web Store
```

## When LinkedIn changes the markup

Switch to **Debug** mode first. If nothing gets outlined, check these hooks in order (spec §8): `data-testid="mainFeed"`, `role="listitem"`, the `h2` "Feed post", `data-testid="expandable-text-box"`, the actor `aria-label` ending in the degree, and the "Open control menu for post by …" button (used only for the name in labels). All selectors and strings are in `src/classifier.js` (`SEL`, `TEXT`, regexes).

Detection relies on the English UI strings. Other UI languages need translated values in `TEXT` and the regexes.
