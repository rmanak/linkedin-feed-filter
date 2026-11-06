/* LinkedIn Feed Filter – service worker. Shows the per-tab "hidden posts" count on the toolbar badge. */
'use strict';

chrome.action.setBadgeBackgroundColor({ color: '#475569' });
if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ color: '#ffffff' });

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'lf:count' || !sender.tab || sender.tab.id == null) return;
  const n = msg.count | 0;
  const text = n <= 0 ? '' : n > 999 ? '999+' : String(n);
  chrome.action.setBadgeText({ tabId: sender.tab.id, text }).catch(() => {});
});
