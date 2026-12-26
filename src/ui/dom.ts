/** Makes text safe to put in HTML. Names come from other people when playing online. */
export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function make(className: string, html = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  return el;
}

export function pick<T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Nothing matches ${selector}`);
  return el;
}

/** Changes a page only when it is different, so it is cheap to call on every frame. */
export function setHtml(el: HTMLElement, html: string): void {
  const last = shown.get(el);
  if (last === html) return;
  shown.set(el, html);
  el.innerHTML = html;
}
const shown = new WeakMap<HTMLElement, string>();
