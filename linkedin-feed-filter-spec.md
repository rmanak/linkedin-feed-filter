# LinkedIn Feed Filter – DOM Spec for a Chrome Extension

Investigated live on `https://www.linkedin.com/feed/` on 2026-11-06 (logged-in, desktop Chrome, English UI).
Goal: hide four kinds of feed posts and let the feed keep scrolling and loading.

1. **Promoted**: ads, e.g. "Long Capture … Promoted"
2. **2nd-degree**: author shows `• 2nd` and a Follow button, e.g. Avery Morgan
3. **3rd-degree**: author shows `• 3rd+` and a Follow button, e.g. Jordan Patel
4. **Followed by**: header line "Followed by <connection>", e.g. Casey Lin ("Followed by Sam Rivera")

All four examples were checked against the live DOM, and each matched the category the user gave it.

---

## 1. Important context: the new LinkedIn "SDUI" markup

The feed is LinkedIn's newer server-driven UI. **The old selectors are gone**: `.feed-shared-update-v2`, `data-urn="urn:li:activity…"`, `.update-components-actor__*` and similar no longer exist.

- **Class names are obfuscated hashes** (e.g. `f49mft f49k8o …`) that change between builds. **Do not use class names.**
- `componentkey` attributes are mostly random UUIDs or base64 IDs. Only some have stable prefixes (see below).
- The stable hooks are `data-testid`, `role`, `aria-label`, element structure, and visible text.

## 2. Page structure

```
main#workspace                          <-- the SCROLL CONTAINER (not window/document!)
  ...
  section[aria-label="Primary content"]
    div[role="list"][data-testid="mainFeed"][data-component-type="LazyColumn"]   <-- FEED LIST (flex column, gap 4px)
      div[data-lazy-mount-id]           <-- ONE WRAPPER PER FEED ITEM (direct child of the list)
        div[data-display-contents="true"]   (display: contents)
          div#expanded<id>FeedType_…  [componentkey="expanded<id>FeedType_…"]
            div[role="listitem"][componentkey^="update-card-focus"]   <-- THE POST CARD
              div[componentkey="<id>"]
                h2 > span "Feed post"            <-- visually-hidden heading, on every post card
                (optional) header/social-context row:  "Followed by X" | "X likes this" | "X commented" | "Recommended for you"
                actor block (avatar, name, degree, headline, time, Follow button)
                body:  span[data-testid="expandable-text-box"]  (+ button[data-testid="expandable-text-button"] "…more")
                media / reactions / comment bar
```

Notes:

- The first few children of `mainFeed` are not posts: "Start a post" composer, an empty spacer, "Sort by: Top", and "New posts". None of them contain `h2` with "Feed post", so they are never matched.
- The last child is often an **empty `div`** (only `class`), which is a loading placeholder.
- New items are **appended** to `mainFeed` as you scroll (48 → 83 → 138 → 183 children observed). Earlier items were **not** unmounted while I scrolled, but still handle re-renders defensively.
- Window `scrollHeight` stays about 957 px. Scrolling happens in **`main#workspace`**.

### Item wrapper vs. card

- **Wrapper to hide:** the direct child of `[data-testid="mainFeed"]`.
- **Card to inspect:** `wrapper.querySelector('[role="listitem"]')`. A post card also has `h2` whose text contains `Feed post`.

## 3. Detection rules per category

Define the **header region** of a card as all elements that come *before* `[data-testid="expandable-text-box"]` in document order. If there is no text box (image- or video-only post), use the whole card. This keeps names and degrees of people in embedded comments or reshares from causing false matches.

Helper: `ownText(el)` is the concatenated **direct** text-node children of `el`, trimmed. Exact-equality matching on own text is far more reliable than `innerText.includes()`.

### 3.1 Promoted

DOM observed (Long Capture, Xylem, GenderCool, Calamigos Ranch, Waites, Odaseva, Intuit QuickBooks, Foxtrot Services, Intervisiehuis…):

```
actor block
  svg[role=img][aria-label="View company: Long Capture"]
  div[aria-label="Long Capture Verified"] > … span "Long Capture"
  span "2,886 followers"
  p > span "Promoted"            <-- the marker (own text exactly "Promoted")
button[aria-label="Open control menu for post by Long Capture"]
```

- **Rule:** some element in the header region has `ownText === "Promoted"`.
- Usually there is **no** `button[aria-label^="Follow "]`. Some ads (e.g. Intervisiehuis) do show a Follow button, so don't rely on that.
- The right-rail ad card (`Promoted` next to "1819 Innovation Hub"/"FINTRX") is **outside** `mainFeed`. Hiding it is optional and needs a separate rule, because it's not part of the feed list.

### 3.2 Followed by

DOM observed (Drew Carter, Casey Lin, Quinn Murphy, Unsloth AI, Elliot Berg…):

```
h2 "Feed post"
div > a > figure (small avatar of your connection)
p
  span "Followed by"                          <-- own text exactly "Followed by"
    a[aria-label="View Taylor Brooks's profile"] > span "Taylor Brooks"
button[aria-label="Open control menu for post by Drew Carter"]
button[aria-label="Hide post by Drew Carter"]
```

- **Rule:** an element in the header region has `ownText === "Followed by"`.
- Don't use `startsWith("Followed by")`. The "Recommended for you" people module contains lines such as "Followed by 3 connections", which would be a false match.
- A Followed-by post can be from a person (with `• 2nd` / `• 3rd+`) or from a **company** with no degree (e.g. "Followed by Sam Rivera → Unsloth AI"). Decide category precedence (see §4).

### 3.3 2nd-degree and 3.4 3rd+-degree authors

DOM observed (Avery Morgan, Jordan Patel, Robin K., Kai Chen, Milan Novak…):

```
a (author link)
  div
    div[aria-label="Drew Carter Premium Profile 2nd"]      <-- ACTOR LABEL, ends with degree
      … span "Drew Carter"
      p > span "• 2nd"                                      <-- degree text ("• 3rd+" for 3rd)
p > span "General Partner @ ExampleCo"
p > span "27m"
button[aria-label="Follow Drew Carter"] … span "Follow"     <-- Follow button
```

Observed actor `aria-label` formats (name + optional badges + degree):

- `"Avery Morgan … 2nd"`, `"Milan Novak  2nd"` (double space when no badge)
- `"Elliot Berg Premium Profile 2nd"`, `"Blake Turner Executive Top Voice Profile 2nd"`
- `"Jamie Rahman Verified Profile 3rd+"`, `"Nina Shah Premium Profile 3rd+"`
- Company actors have no degree: `"Unsloth AI Verified"`, `"Waites Premium"`, `"Calamigos Ranch "`

**Rules (use either; A is the primary, B is the fallback):**

- **A:** the first `div[aria-label]` in the header region whose label matches `/\s(2nd|3rd\+)$/`. `2nd` → category 2, `3rd+` → category 3.
- **B:** an element in the header region with `ownText` matching `/^•\s*2nd$/` or `/^•\s*3rd\+$/`.
- Confirming signal: `button[aria-label^="Follow "]` is present (you don't follow them). Use it to confirm, not to detect.
- 1st-degree authors would show `• 1st` and no Follow button. None appeared in this session, but the same rule extends if needed.

### 3.5 Other variants seen (not requested, but worth knowing)

| Header text (own text) | Example | Notes |
|---|---|---|
| `"<Name> likes this"` | "Lee Zhang likes this → Morgan Lee • 2nd" | Social-context row. The author is often 2nd/3rd, so it gets caught by rules 3.3/3.4. |
| `"<Name> commented"` | "Dana Fischer commented → Chris Holloway • 3rd+" | Same as above. |
| `"Recommended for you"` | People-suggestion module (3 people + "Show more") | Still has `h2 "Feed post"`; no `expandable-text-box`. Good candidate for a 5th toggle. |
| Company post with only `likes this` | "Sky Park likes this → Grow Therapy" | No degree, not promoted; it is **not** caught by any of the 4 rules. |

## 4. Reference classifier (tested live)

This is the logic I ran on the page. On 180+ loaded items it classified all of the user's examples correctly and left the composer, sort bar, and "Recommended for you" module alone.

```js
const ownText = el =>
  [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.nodeValue).join('').trim();

function classify(wrapper) {
  const card = wrapper.querySelector('[role="listitem"]');
  if (!card) return null;
  const h2 = card.querySelector('h2');
  if (!h2 || !/Feed post/.test(h2.textContent)) return null;

  const body = card.querySelector('[data-testid="expandable-text-box"]');
  const all = [...card.querySelectorAll('*')];
  const head = body ? all.slice(0, all.indexOf(body)) : all;
  const texts = head.map(ownText);

  if (texts.includes('Promoted'))    return 'promoted';
  if (texts.includes('Followed by')) return 'followedBy';

  const actor = head.find(e => e.tagName === 'DIV' &&
                 /\s(2nd|3rd\+)$/.test(e.getAttribute('aria-label') || ''));
  if (actor) return /3rd\+$/.test(actor.getAttribute('aria-label')) ? 'thirdDegree' : 'secondDegree';

  if (texts.some(t => /^•\s*3rd\+$/.test(t))) return 'thirdDegree';
  if (texts.some(t => /^•\s*2nd$/.test(t)))   return 'secondDegree';
  return null;
}
```

Precedence used: Promoted > Followed by > degree. A post can be both "Followed by" and "2nd". With per-category toggles, compute **all** matching tags and hide the post if *any* enabled tag matches. Returning only the first match is not enough.

## 5. How to hide: critical findings about infinite scroll

I tested three hiding methods live:

| Method | Visual result | Infinite scroll |
|---|---|---|
| `wrapper.style.display = 'none'` | Clean | **BROKEN.** No new posts load (stuck at 48 items even with real wheel scrolling). |
| Wrapper `height: 0; overflow: hidden` | Clean | **BROKEN.** Same as above. |
| Card (`[role=listitem]`) `height: 1px` | Large blank gaps remain | Works |
| **Wrapper `height: 1px; overflow: hidden; opacity: 0; margin-bottom: -5px`** | **Clean, no visible gaps** | **Works** (153 → 183 items while hiding) |

LazyColumn appears to trigger the next page load from item visibility (IntersectionObserver-style). Elements with zero size or `display: none` never "intersect", so loading stalls. **Keep every hidden wrapper in the layout with at least 1px of height.**

Recommended CSS (apply via a class so it's easy to toggle off):

```css
[data-testid="mainFeed"] > .lf-hidden {
  display: block !important;
  height: 1px !important;
  overflow: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  margin-bottom: -5px !important;   /* cancels the list's 4px flex gap + the 1px */
}
```

Do not remove the nodes from the DOM. React will re-render or throw, and it also breaks loading.
Do not click LinkedIn's own "Hide post" (`button[aria-label^="Hide post by"]`). That sends feedback to LinkedIn and is slow.

## 6. Observing changes

- Feed root: `document.querySelector('[data-testid="mainFeed"]')`. It may not exist at `document_idle` and can be replaced on SPA navigation. Observe `document.body` (or `main#workspace`) with a `MutationObserver({childList: true, subtree: true})`, re-resolve `mainFeed` when it's missing, and debounce processing (~100–200 ms) or use `requestAnimationFrame`.
- Wrappers may first mount **empty** and fill in later, and the card text can arrive after the wrapper. Re-classify a wrapper whenever its subtree changes. Mark processed wrappers with a data attribute (e.g. `data-lf-checked`), but re-check if `classify()` returned `null` and the card was incomplete (no `h2` yet).
- LinkedIn is a SPA (`/feed/` ↔ `/in/…`, `/jobs/` …). Run only when `location.pathname.startsWith('/feed')`, and watch URL changes (patch `history.pushState` or poll `location.href`).
- Content script: `matches: ["https://www.linkedin.com/*"]`, `run_at: "document_idle"`, and inject the CSS above.

## 7. Suggested extension features

- Popup or options page with four toggles (Promoted, 2nd, 3rd+, Followed by), plus optional ones ("Recommended for you", "X likes/commented this", right-rail ads). Store them in `chrome.storage.sync` and apply live through `storage.onChanged`.
- Counter badge showing how many posts were hidden.
- Optional "show placeholder" mode: instead of collapsing, render a thin bar like "Hidden: Promoted (Long Capture)" with a click-to-reveal. That also keeps the item visible for the scroll trigger.
- Debug mode: outline matched items in red instead of hiding them, with a `title` showing the category, so selectors can be verified after LinkedIn UI changes.

## 8. Fragility and maintenance notes

- **Language:** detection uses English strings ("Promoted", "Followed by", "Feed post", "2nd", "3rd+", "Follow "). Other UI languages need a string table.
- If LinkedIn changes again, check these first: `data-testid="mainFeed"`, `role="listitem"`, `h2 "Feed post"`, `data-testid="expandable-text-box"`, actor `aria-label` ending in the degree, and the scroll container `main#workspace`.
- The `componentkey="update-card-focus…"` prefix on the card is a useful secondary hook, but it's undocumented.
- `margin-bottom: -5px` assumes the list's `gap: 4px`. If gaps appear, read `getComputedStyle(mainFeed).rowGap` at runtime and set the margin to `-(gap + 1px)`.
