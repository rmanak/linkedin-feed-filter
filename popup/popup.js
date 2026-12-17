'use strict';

const loadSettings = async () => globalThis.LF_RESOLVE(await chrome.storage.sync.get(null));
const CATEGORIES = globalThis.LF_CATEGORIES;
const MODE_HINTS = {
  hide: 'Matching posts collapse to nothing. The feed keeps loading as you scroll.',
  placeholder: 'Matching posts become a thin bar showing why they were hidden. Click a bar to reveal the post.',
  debug: 'Matching posts stay visible, outlined in red with their category. Useful after LinkedIn UI changes.',
};

const $ = (sel) => document.querySelector(sel);
const countEls = {};
let tabId = null;

function buildRows() {
  const tpl = $('#row');
  for (const cat of CATEGORIES) {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.querySelector('.label').textContent = cat.label;
    li.querySelector('.hint').textContent = cat.hint;
    const input = li.querySelector('input');
    input.id = cat.key;
    input.addEventListener('change', () => chrome.storage.sync.set({ [cat.key]: input.checked }));
    countEls[cat.key] = li.querySelector('.count');
    $(cat.group === 'core' ? '#core' : '#extra').appendChild(li);
  }
}

function render(s) {
  $('#enabled').checked = !!s.enabled;
  document.body.classList.toggle('off', !s.enabled);
  for (const cat of CATEGORIES) $('#' + cat.key).checked = !!s[cat.key];
  for (const r of document.querySelectorAll('input[name="mode"]')) r.checked = r.value === s.mode;
  $('#modeHint').textContent = MODE_HINTS[s.mode] || '';
  if (CATEGORIES.some((c) => c.group === 'extra' && s[c.key])) $('#extras').open = true;
}

function renderStats(stats) {
  const status = $('#status');
  const big = $('#hiddenCount');
  const text = $('#statusText');
  if (!stats) {
    status.classList.add('inactive');
    text.textContent = 'Open linkedin.com/feed in this tab to filter it.';
    for (const el of Object.values(countEls)) el.hidden = true;
    return;
  }
  if (!stats.onFeed || !stats.feedFound) {
    status.classList.add('inactive');
    text.textContent = stats.onFeed ? 'Waiting for the feed to load…' : 'Filtering runs on the LinkedIn feed page only.';
    for (const el of Object.values(countEls)) el.hidden = true;
    return;
  }
  status.classList.remove('inactive');
  const n = stats.hidden + stats.rail;
  big.textContent = String(n);
  const verb = !stats.enabled ? 'filtering is off' : stats.mode === 'debug' ? 'matched (debug, nothing hidden)' : 'hidden';
  text.textContent = `${verb} · ${stats.posts} posts loaded`;
  for (const [key, el] of Object.entries(countEls)) {
    const c = stats.byTag[key] || 0;
    el.hidden = c === 0;
    el.textContent = String(c);
  }
}

async function refreshStats() {
  if (tabId == null) return renderStats(null);
  try {
    const stats = await chrome.tabs.sendMessage(tabId, { type: 'lf:stats' });
    renderStats(stats || null);
  } catch (_) {
    renderStats(null); // no content script in this tab (not LinkedIn, or not reloaded since install)
  }
}

async function main() {
  buildRows();
  $('#enabled').addEventListener('change', (e) => chrome.storage.sync.set({ enabled: e.target.checked }));
  for (const r of document.querySelectorAll('input[name="mode"]')) {
    r.addEventListener('change', () => r.checked && chrome.storage.sync.set({ mode: r.value }));
  }

  render(await loadSettings());
  chrome.storage.onChanged.addListener(async (_c, area) => {
    if (area !== 'sync') return;
    render(await loadSettings());
    setTimeout(refreshStats, 50);
  });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab ? tab.id : null;
  refreshStats();
  setInterval(refreshStats, 1000);
}

main();
