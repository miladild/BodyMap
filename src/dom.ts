// Small DOM and text helpers shared by the panels.
export type Kid = Node | string | null | undefined | false;
/** An element with a class and its children. All text goes in as text nodes. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
