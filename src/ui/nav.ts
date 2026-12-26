/** Moves between the buttons of a page with arrows or a stick. */

type Dir = 'left' | 'right' | 'up' | 'down';

const STOPS = 'button:not(:disabled), input:not(:disabled), a[href]';

const visible = (e: HTMLElement) => e.offsetParent !== null && !e.closest('[hidden]');

export function stops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(STOPS)].filter(visible);
}

export function focusFirst(root: HTMLElement): void {
  const all = stops(root);
  (all.find((e) => e.hasAttribute('data-first')) ?? all[0])?.focus({ preventScroll: true });
}

/** Returns true if something changed, for the sound. */
export function moveFocus(root: HTMLElement, dir: Dir): boolean {
  const all = stops(root);
  const now = document.activeElement as HTMLElement | null;
  if (!now || !all.includes(now)) {
    focusFirst(root);
    return all.length > 0;
  }
  if (now instanceof HTMLInputElement && now.type === 'range' && (dir === 'left' || dir === 'right')) {
    const was = now.value;
    if (dir === 'left') now.stepDown();
    else now.stepUp();
    now.dispatchEvent(new Event('input', { bubbles: true }));
    return now.value !== was;
  }
  const a = now.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const e of all) {
    if (e === now) continue;
    const b = e.getBoundingClientRect();
    const dx = b.left + b.width / 2 - ax;
    const dy = b.top + b.height / 2 - ay;
    // How far along the way we want to go, and how far off to the side. Overlapping edges count as straight on.
    const sideways = dir === 'left' || dir === 'right';
    const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
    const clear = sideways
      ? (dir === 'left' ? a.left - b.right : b.left - a.right) > -6
      : (dir === 'up' ? a.top - b.bottom : b.top - a.bottom) > -6;
    if (along <= 0 || !clear) continue;
    const gap = sideways ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const score = along + gap * 4 + Math.abs(sideways ? dy : dx) * 0.3;
    if (score < least) {
      least = score;
      best = e;
    }
  }
  best?.focus({ preventScroll: true });
  best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return !!best;
}
