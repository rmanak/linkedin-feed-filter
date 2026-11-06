/* Shared by the content script and the popup. */
(function (root) {
  'use strict';

  root.LF_DEFAULTS = Object.freeze({
    enabled: true,
    mode: 'hide', // 'hide' | 'placeholder' | 'debug'
    // The four requested categories.
    promoted: true,
    secondDegree: true, // 2nd-degree author, no social-context row (no reason given)
    secondDegreeContext: false, // 2nd-degree author surfaced by a connection ("X likes this", "Followed by X", ...)
    thirdDegree: true,
    followedBy: true,
    // Optional extras (spec §3.5 / §7). Off by default.
    recommended: false,
    socialActivity: false,
    rightRailAds: false,
  });

  root.LF_CATEGORIES = Object.freeze([
    { key: 'promoted', group: 'core', label: 'Promoted', hint: 'Ads in the feed', short: 'Promoted' },
    { key: 'secondDegree', group: 'core', label: '2nd-degree, no context', hint: '“• 2nd” author, no reason shown', short: '2nd' },
    { key: 'secondDegreeContext', group: 'core', label: '2nd-degree, via your network', hint: '“X likes this / commented …” above it', short: '2nd via network' },
    { key: 'thirdDegree', group: 'core', label: '3rd+-degree authors', hint: 'Author shows “• 3rd+”', short: '3rd+' },
    { key: 'followedBy', group: 'core', label: 'Followed by …', hint: 'Shown because a connection follows the author', short: 'Followed by' },
    { key: 'recommended', group: 'extra', label: 'Recommended for you', hint: 'People-suggestion modules', short: 'Recommended' },
    { key: 'socialActivity', group: 'extra', label: '… likes / commented', hint: 'Shown because a connection reacted', short: 'Activity' },
    { key: 'rightRailAds', group: 'extra', label: 'Right-rail ads', hint: 'Promoted card beside the feed', short: 'Rail ad' },
  ]);

  root.LF_SHORT = Object.freeze(
    Object.fromEntries(root.LF_CATEGORIES.map((c) => [c.key, c.short]))
  );
})(globalThis);
