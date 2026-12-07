// Relays between the popup and the offscreen recorder, and reflects recording state on the toolbar icon.
const icon = (name) => ({ 16: `icons/${name}16.png`, 32: `icons/${name}32.png` });

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  if (msg.type === 'record') {
    ensureOffscreen().then(() => {
      chrome.runtime.sendMessage({ ...msg, type: 'start' }).catch(() => {});
      respond(true);
    });
    return true;
  }
  if (msg.type === 'state') {
    chrome.action.setBadgeText({ text: { recording: 'REC', paused: 'II' }[msg.state] ?? '' });
    chrome.action.setBadgeBackgroundColor({ color: msg.state === 'paused' ? '#f59e0b' : '#ef4444' });
    chrome.action.setIcon({ path: icon(msg.state === 'idle' ? 'idle' : 'rec') });
  }
  if (msg.type === 'saved') {
    chrome.tabs.create({ url: `editor.html?id=${msg.id}` });
    chrome.offscreen.closeDocument().catch(() => {});
  }
});

async function ensureOffscreen() {
  const existing = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (!existing.length) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Recording tab audio',
    });
  }
}
