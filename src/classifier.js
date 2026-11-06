/*
 * LinkedIn Feed Filter – post classifier.
 * Pure DOM logic (no chrome.* APIs) so it can be unit-tested and pasted into DevTools.
 * Implements spec §3/§4: works on LinkedIn's SDUI markup, never on obfuscated class names.
 */
(function (root) {
  'use strict';

  const SEL = Object.freeze({
    feed: '[data-testid="mainFeed"]',
    card: '[role="listitem"]',
    body: '[data-testid="expandable-text-box"]',
    menuButton: 'button[aria-label^="Open control menu for post by "]',
  });
  const MENU_PREFIX = 'Open control menu for post by ';

  const TEXT = Object.freeze({
    feedPost: /Feed post/,
    promoted: 'Promoted',
    followedBy: 'Followed by', // exact: "Followed by 3 connections" must NOT match
    recommended: 'Recommended for you',
  });

  // Actor label, e.g. "Drew Carter Premium Profile 2nd". "1st" is accepted too, so the FIRST
  // actor label in the header decides the degree. Otherwise, in a reshare with no commentary,
  // a 1st-degree resharer would pick up the reshared author's "3rd+".
  const ACTOR_LABEL_RE = /\s(1st|2nd|3rd\+)$/;
  const DEGREE_TEXT_RE = /^•\s*(1st|2nd|3rd\+)$/;
  // Social-context row above the actor, i.e. a connection's activity that surfaced the post.
  // Own text only, so the linked names drop out: "<a>Rohan Mehta</a> likes this" -> "likes this",
  // "<a>A</a> and <a>B</a> like this" -> "and  like this".
  const SOCIAL_RE = new RegExp(
    '(?:^|\\s)(?:' +
      '(?:likes?|loves?|celebrates?|supports?|appreciates?) this' +
      '|finds? this (?:insightful|funny|interesting|curious|helpful)' +
      '|(?:commented|replied|reposted)(?: on this| this| to a comment| to this)?' +
      '|shared this' +
    ')$'
  );

  /** Concatenated direct text-node children, trimmed. */
  function ownText(el) {
    let s = '';
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) s += n.nodeValue;
    }
    return s.trim();
  }

  /** All card elements before the post body (document order); whole card if there is no body. */
  function headerRegion(card) {
    const all = card.querySelectorAll('*');
    const body = card.querySelector(SEL.body);
    if (!body) return Array.from(all);
    const head = [];
    for (const el of all) {
      if (el === body) break;
      head.push(el);
    }
    return head;
  }

  /**
   * Classify one feed item wrapper (a direct child of [data-testid="mainFeed"]).
   * @returns {null | {tags: string[], degree: string|null, name: string, context: string}}
   *   null when the wrapper is not (yet) a post card: composer, sort bar, spacer, or a card still mounting.
   */
  function classify(wrapper) {
    const card = wrapper.matches(SEL.card) ? wrapper : wrapper.querySelector(SEL.card);
    if (!card) return null;
    const h2 = card.querySelector('h2');
    if (!h2 || !TEXT.feedPost.test(h2.textContent)) return null;

    let promoted = false;
    let followedBy = false;
    let recommended = false;
    let social = false;
    let context = '';
    let labelDegree = null;
    let textDegree = null;
    let actorLabel = null;

    for (const el of headerRegion(card)) {
      if (actorLabel === null && el.tagName === 'DIV') {
        const label = el.getAttribute('aria-label');
        if (label) {
          const m = ACTOR_LABEL_RE.exec(label);
          if (m) {
            actorLabel = label;
            labelDegree = m[1];
          }
        }
      }
      const t = ownText(el);
      if (!t) continue;
      if (t === TEXT.promoted) promoted = true;
      else if (t === TEXT.followedBy) followedBy = true;
      else if (t === TEXT.recommended) recommended = true;
      else if (actorLabel === null && !social && SOCIAL_RE.test(t)) {
        // only above the actor block
        social = true;
        context = el.textContent.replace(/\s+/g, ' ').trim();
      }
      if (textDegree === null) {
        const m = DEGREE_TEXT_RE.exec(t);
        if (m) textDegree = m[1];
      }
    }

    const degree = labelDegree || textDegree; // rule A, then fallback rule B
    const tags = [];
    if (promoted) tags.push('promoted');
    if (followedBy) tags.push('followedBy');
    // 2nd-degree is split by whether LinkedIn says WHY the post is shown (a connection's activity
    // or "Followed by <connection>") or shows it with no reason at all.
    if (degree === '2nd') tags.push(social || followedBy ? 'secondDegreeContext' : 'secondDegree');
    else if (degree === '3rd+') tags.push('thirdDegree');
    if (recommended) tags.push('recommended');
    if (social) tags.push('socialActivity');

    let name = '';
    const menu = card.querySelector(SEL.menuButton);
    if (menu) name = menu.getAttribute('aria-label').slice(MENU_PREFIX.length).trim();
    else if (actorLabel) name = actorLabel.replace(ACTOR_LABEL_RE, '').trim();

    if (!context && followedBy) context = 'Followed by …';
    return { tags, degree, name, context };
  }

  const api = Object.freeze({ classify, ownText, headerRegion, SEL, TEXT });
  root.LF_CLASSIFIER = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
