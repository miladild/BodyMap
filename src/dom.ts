// Small DOM and text helpers shared by the panels.
import type { Source } from './info/schema';

export type Kid = Node | string | null | undefined | false;
/** An element with a class and its children. All text goes in as text nodes. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
export const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;
export const sourceLink = (s: Source, label: string) => { const a = h('a', '', label); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.title = `${s.title}. ${s.ref}`; return a; };
