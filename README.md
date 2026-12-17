# LinkedIn Feed Filter (Chrome extension, MV3)

Hides posts you didn't ask for from `linkedin.com/feed`, and infinite scroll keeps working:

| Toggle | Default | Detected by (see `linkedin-feed-filter-spec_V2.md` §9) |
|---|---|---|
| **Promoted** | hide | element above the post text whose own text is exactly `Promoted` |
| **Not connected** | hide | the author row (first `[role="group"]`) has a **Follow**, **Connect** or **Join** button, and nothing above it says a connection engaged with the post |
| **Not connected, via network** | keep | same button, but a row above the author says "X likes this", "X finds this funny", "X commented on this", "X reposted this", … |
| **Followed by** | hide | row above the author whose own text is exactly `Followed by` |

LinkedIn removed the connection degree (`• 2nd`, `• 3rd+`) from feed cards in late 2026, so the old 2nd and 3rd+ toggles are now one. An author with no button is a 1st-degree connection or someone you already follow; the feed can't tell these apart, so both are kept. If the degree markers come back, they still count as "not connected".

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

- `src/classifier.js` is a pure DOM classifier. It returns **all** matching tags, so the toggles combine correctly (e.g. a promoted post that also has a Follow button).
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

Switch to **Debug** mode first. If nothing gets outlined, open DevTools on the feed: the console warns when the author row or the Follow button can't be found. For a full listing, pick this extension in the console's context dropdown (it says "top" by default) and run `__lfTable()`, which prints every post's name, state, tags and button.

Then check the hooks in order (spec V2 §9.8): `data-testid="mainFeed"`, `role="listitem"`, the `h2` "Feed post", `data-testid="expandable-text-box"`, `role="group"` around the author row, the `role="button"` inside it with an `aria-hidden` "Follow" label, and the "X likes this" row above it. All selectors and strings are in `src/classifier.js` (`SEL`, `TEXT`, `RELATIONSHIP`, `SOCIAL_RE`).

Detection relies on the English UI strings. Other UI languages need translated values there.
