const MENU_ID = 'inspect-c2pa-provenance';
const CHECKER_BASE = 'https://c2pacheck.pages.dev/';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Check C2PA & AI Provenance',
    contexts: ['image'],
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === MENU_ID && info.srcUrl) {
    const targetUrl = `${CHECKER_BASE}?url=${encodeURIComponent(info.srcUrl)}`;
    chrome.tabs.create({ url: targetUrl });
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: CHECKER_BASE });
});
