// Shared UI helpers: one icon set, and a segmented control that mirrors a <select>.

const PATHS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
  stop: '<rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" stroke="none"/>',
  record: '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5M8 11h6"/>',
  fitSel: '<path d="M7 4H4v16h3M17 4h3v16h-3"/><path d="M9 12h6"/>',
  fitAll: '<path d="M3 12h18"/><path d="m7 8-4 4 4 4M17 8l4 4-4 4"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  select: '<path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3"/>',
};

export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

// Swap <i data-icon="name"></i> placeholders for inline SVGs.
export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll('i[data-icon]')) el.outerHTML = icon(el.dataset.icon);
}

// Button content: icon + label, the one pattern every button uses.
export const iconLabel = (name, label) => `${icon(name)}<span>${label}</span>`;

// Replace a <select> with a segmented control. The select stays (hidden) as the source of truth,
// so existing code and saved settings keep using select.value and its change/input events.
export function segmented(select) {
  const group = document.createElement('div');
  group.className = 'segmented';
  group.setAttribute('role', 'radiogroup');
  if (select.title) group.setAttribute('aria-label', select.title);
  const buttons = [...select.options].map((opt) => {
    const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: opt.textContent });
    btn.setAttribute('role', 'radio');
    btn.onclick = () => {
      if (select.value === opt.value) return;
      select.value = opt.value;
      select.dispatchEvent(new Event('input'));
      select.dispatchEvent(new Event('change'));
    };
    return btn;
  });
  const sync = () => buttons.forEach((btn, i) => btn.setAttribute('aria-checked', String(select.options[i].selected)));
  select.addEventListener('change', sync);
  sync();
  group.append(...buttons);
  select.hidden = true;
  select.after(group);
}
