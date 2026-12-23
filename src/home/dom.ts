type Child = Node | string | false | null | undefined;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'children' | 'dataset'>> & { [aria: `aria-${string}`]: string; data?: Record<string, string> };

/** Makes an element. Strings go in as text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {} as Props<K>, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'data') Object.assign(e.dataset, v);
    else if (k.startsWith('aria-')) e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of children) if (c) e.append(c);
  return e;
}
export const button = (text: string, onclick: () => void, className = '', ...more: Child[]) => el('button', { type: 'button', className, onclick }, el('span', {}, text), ...more);

const NS = 'http://www.w3.org/2000/svg';
export function svg(box: string, paths: { d: string; [k: string]: string }[], className = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', className);
  for (const p of paths) { const e = document.createElementNS(NS, 'path'); for (const [k, v] of Object.entries(p)) e.setAttribute(k, v); s.append(e); }
  return s;
}
/** One choice out of a few, as a row of buttons. */
export function choice<T extends string>(label: string, options: [T, string][], get: () => T, set: (v: T) => void) {
  const box = el('div', { className: 'choice', role: 'group', 'aria-label': label });
  const sync = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
  for (const [v, text] of options) box.append(button(text, () => { set(v); sync(); }));
  sync();
  return { box, sync };
}
