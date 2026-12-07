import { listRecordings, deleteRecording } from './db.js';
import { icon, iconLabel, hydrateIcons } from './ui.js';

hydrateIcons();

const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

try { $('format').value = localStorage.format || 'opus128'; } catch {}
$('format').onchange = () => { try { localStorage.format = $('format').value; } catch {} };

$('start').onclick = async () => {
  $('error').textContent = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    await chrome.runtime.sendMessage({ type: 'record', streamId, title: tab.title, format: $('format').value });
  } catch (e) {
    $('error').textContent = `Can't record this tab: ${e.message}`;
  }
};
$('pause').onclick = () => send({ type: 'pause' });
$('stop').onclick = () => send({ type: 'stop' });

let lastState;
async function poll() {
  const s = (await send({ type: 'status' })) ?? { state: 'idle' };
  $('idle').hidden = s.state !== 'idle';
  $('active').hidden = s.state === 'idle';
  if (s.state !== 'idle') {
    $('recTitle').textContent = s.title;
    $('timer').textContent = fmt(s.elapsed / 1000);
    const db = 20 * Math.log10(s.level || 1e-6);
    $('level').style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
  }
  if (s.state === lastState) return;
  lastState = s.state;
  const paused = s.state === 'paused';
  $('recState').className = `tag ${paused ? 'tag-warning' : 'tag-danger'}`;
  $('recState').innerHTML = paused ? iconLabel('pause', 'Paused') : `<span class="pulse">${icon('record')}</span><span>Recording</span>`;
  $('pause').innerHTML = paused ? iconLabel('record', 'Resume') : iconLabel('pause', 'Pause');
  renderRecent();
}
setInterval(poll, 100);
poll();

async function renderRecent() {
  const recs = (await listRecordings()).sort((x, y) => y.created - x.created);
  $('recent').replaceChildren(...recs.map((r) => {
    const open = el('button', 'list-main');
    open.append(el('span', 'list-title', r.title), el('span', 'list-sub', `${new Date(r.created).toLocaleString()} · ${fmt(r.duration)}`));
    open.title = 'Open in editor';
    open.onclick = () => chrome.tabs.create({ url: `editor.html?id=${r.id}` });

    // Two-step delete: first click arms, second click deletes.
    const del = el('button', 'btn btn-ghost btn-sm btn-icon');
    del.innerHTML = icon('trash');
    del.title = 'Delete recording';
    del.setAttribute('aria-label', 'Delete recording');
    del.onclick = async () => {
      if (!del.classList.contains('btn-danger')) {
        del.className = 'btn btn-sm btn-danger';
        del.textContent = 'Delete?';
        return;
      }
      await deleteRecording(r.id);
      renderRecent();
    };
    const li = el('li', 'list-row');
    li.append(open, del);
    return li;
  }));
}

function el(tag, className = '', text = '') {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}
