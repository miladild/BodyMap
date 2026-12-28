// Area b: the facts of the selected muscle, fascia or bone, in the column beside the figure (#card in src/index.html).
// This file fills and closes it; main.ts lights the part up and moves the camera (FigureHooks). The layers, the connections and the
// lines in it are drawn by src/muscle/panel.ts, the nerves by src/nerve/panel.ts, the training guide by src/train/index.ts.
import { h, slug } from '../dom';
import { leftPart, rowParts } from '../muscle/rows';
import { connections, layerStack, lineList, type CardData, type LineRow, type PanelHooks, type Station } from '../muscle/panel';
import { onSheet } from './layout';
import type { Views } from '../history';
import type { AppState, Explore } from '../state';
import type { Line, Part, Row, SideChoice } from '../types';

/** What the figure does for the facts. */
export interface FigureHooks {
  explore(sel: Part[], main: Part[]): Explore;      // chosen in amber, what it touches in blue, the rest faded; sel: both sides, main: the one looked at
  leave(back: boolean): boolean;                    // the highlight goes; back: the camera returns, unless the reader has moved it
  preview(ps: Part[]): void;                        // an entry of the lists is pointed at
  frame(main: Part[], sel: Set<number>): void;      // the camera goes there
  hide(r: Row, side: SideChoice): void; isolate(r: Row, side: SideChoice): void; fade(): void; // each switches on and off
  focus(p: Part, side: SideChoice): void; peelTo(p: Part, side: SideChoice): void; beneath(p: Part, side: SideChoice): void;
}
export interface FactsHooks {
  S: AppState; canvas: HTMLElement; figure: FigureHooks; views(): Views | null;
  text(p: Part): string;                            // what it does, in a sentence or two
  group(p: Part): string;                           // the name of the muscle group it is listed under
  linesOf(p: Part): Line[];                         // the lines through it
  station(l: Line, p: Part): number | null;         // the station of the line it stands at
  stationPart(l: Line, i: number): Part | null;
  shortName(station: string): string;
  role(p: Part): string;                            // what it has to do with the exercise on the figure
  nerves(p: Part): Node[];                   // its nerve supply
  guide(p: Part, acts: HTMLElement): void;          // how to train it: adds a button to acts, and its text after them
  selectLine(l: Line): void;
  front(on: boolean): void;                         // it lies over the open place now, or no longer
  opens(): void;                                    // before it opens: what it takes the place of goes
  showFacts(): boolean;                             // on a narrow page: scroll to it. True when it had to
  scrollBack(to: HTMLElement): void;
  announce(text: string): void;
}
export interface OpenOptions { side?: SideChoice; hop?: boolean; back?: boolean; keep?: string } // hop: from inside the facts; back: not noted for "Back to"; keep: the control that keeps the focus
export interface Facts {
  open(p: Part, from?: HTMLElement | null, o?: OpenOptions): void; // from: gets the focus back
  close(): void;                      // by the reader: the figure is as before, the focus goes back
  hide(): void;                       // something else is shown: only the column is freed
  isOpen(): boolean; part(): Part | null;
  sync(): void;                       // hidden, isolated or faded elsewhere: the buttons say so
  role(text: string): void;           // '' takes it away
}

export const partName = (p: Part) => p.grp === 'b' ? p.n : p.row;
export const sideOf = (p: Part): SideChoice => p.s === 'C' ? 'B' : p.s;
export const sideWord = (p: Part) => p.s === 'R' ? 'right' : p.s === 'L' ? 'left' : '';

export function createFacts(hooks: FactsHooks): Facts {
  const { S, canvas, figure } = hooks, el = document.querySelector<HTMLElement>('#card')!, $ = <E extends HTMLElement = HTMLElement>(s: string) => el.querySelector(s) as E;
  const title = $('h3'), backB = $<HTMLButtonElement>('.cback'), acts = $('.acts');
  const first = h('div', 'acts first'), figActs = h('div', 'figacts', h('h4', '', 'On the figure')); // first: what most readers want next; figActs: what the figure can do with the part
  figActs.append(acts); el.append(backB, $('.act'), first, $('.side'), $('.role'), figActs, $('.cl'), $('.near')); // read in this order: what it does, how to train it, where it is, what the figure can show of it, its nerves and lines, its layers and neighbours
  for (const [e, name] of [[first, 'Actions'], [acts, 'On the figure']] as const) { e.setAttribute('role', 'group'); e.setAttribute('aria-label', name); }
  let from: HTMLElement | null = null, part: Part | null = null, side: SideChoice = 'B', scrolled = false; // scrolled: the page was, to show the facts
  let stepping = false;               // the focus is given back after a step: no preview for that
  const trail: { p: Part; side: SideChoice }[] = [];
  const isOpen = () => el.classList.contains('on');
  function hide() { if (el.contains(document.activeElement)) canvas.focus({ preventScroll: true }); el.classList.remove('on'); part = null; trail.length = 0; hooks.front(false); }

  function open(p: Part, opener?: HTMLElement | null, o: OpenOptions = {}) {
    const was = isOpen(), s = o.side || sideOf(p), bone = p.grp === 'b';
    if (!was) trail.length = 0;
    else if (!o.back && part && (partName(part) !== partName(p) || part.s !== p.s)) { trail.push({ p: part, side }); if (trail.length > 30) trail.shift(); }
    if (!o.hop) from = opener || canvas;
    hooks.opens(); part = p; side = s;
    const x = figure.explore(bone ? [p] : rowParts(p.rowRef, s), bone ? [p] : rowParts(p.rowRef, sideOf(p))), data = x.data;
    title.textContent = partName(p);
    const own = p.n.toLowerCase() !== p.row.toLowerCase(), group = bone ? '' : hooks.group(p);
    $('.side').textContent = where(p, s, group.toLowerCase() === p.row.toLowerCase() ? '' : group, own && s !== 'B' && x.main.length === 1 && p.n.includes('(') ? p.n : '');
    $('.act').textContent = hooks.text(p);
    const prev = trail[trail.length - 1]; backB.hidden = !prev; backB.textContent = prev ? `Back to ${partName(prev.p)}` : '';
    const says = hooks.role(p); role(says); buttons(p);
    const views = hooks.views();
    if (views) { const view = bone ? { kind: 'bone' as const, id: slug(p.n) } : { kind: 'muscle' as const, id: p.rowRef.id, side: s }; if (!bone) first.append(views.star(view)); views.seen(view); }
    first.hidden = !first.childElementCount;
    const lines = bone ? [] : hooks.linesOf(p); body(p, data, lines);
    el.classList.add('on'); hooks.front(true);
    if (!o.keep) { el.scrollTop = 0; if (onSheet()) el.parentElement!.scrollTop = 0; }
    const to = o.keep ? el.querySelector<HTMLElement>(o.keep) : null;
    stepping = true; (to || title).focus({ preventScroll: true }); stepping = false;
    if (to) to.scrollIntoView({ block: 'nearest' });
    if (!o.hop) { const s = hooks.showFacts(); if (opener) scrolled = s || (was && scrolled); }
    figure.frame(x.main, x.sel);
    const names = (ps: { part: Part }[]) => ps.slice(0, 3).map(n => partName(n.part)).join(', ');
    hooks.announce([partName(p), says, data && `Layer ${p.depth} of 4`, data && data.layers.over.length && `Over it: ${names(data.layers.over.slice(-3))}`, data && data.layers.under.length && `Under it: ${names(data.layers.under)}`, lines.length && 'Lines: ' + lines.map(l => l.name).join(', ')].filter(Boolean).join('. '));
  }
  /** "Thigh, layer 2 of 4: muscle, both sides. Group: Hamstrings." name: its full name, when the title is that of its row. */
  function where(p: Part, side: SideChoice, group: string, name: string) {
    const sides = side === 'B' && p.s !== 'C' ? ', both sides' : sideWord(p) && `, ${sideWord(p)} side`;
    if (p.grp === 'b') return `Bone${sides}.`;
    return [`${p.region}, layer ${p.depth} of 4: ${p.d === 1 ? 'fascia / tendon' : 'muscle'}${sides}.`, name && name + '.', group && `Group: ${group}.`].filter(Boolean).join(' ');
  }
  function body(p: Part, data: CardData | null, lines: Line[]) {
    $('.near').replaceChildren(...(data ? [...layerStack(data, lists), ...connections(data, lists)] : []));
    const nerves = data ? hooks.nerves(p) : [];
    if (lines.length) { $('.cl').replaceChildren(...nerves, ...lineList(p, lines.map(l => lineRow(l, p)), lists)); return; }
    const none = document.createElement('p'); none.className = 'none'; none.textContent = p.grp === 'b' ? 'Bones are the anchor points the lines attach to.' : 'No Anatomy Trains line is drawn through this structure here.'; $('.cl').replaceChildren(...nerves, none);
  }
  function lineRow(l: Line, p: Part): LineRow {
    const at = hooks.station(l, p), near = (i: number): Station | undefined => l.st[i] ? { name: hooks.shortName(l.st[i][0]), part: hooks.stationPart(l, i) } : undefined;
    return { id: l.id, name: l.name, color: l.color, text: at == null ? 'Part of this chain.' : `Station ${at + 1} of ${l.st.length}: ${hooks.shortName(l.st[at][0])}.`, prev: at == null ? undefined : near(at - 1), next: at == null ? undefined : near(at + 1), select: () => hooks.selectLine(l) };
  }
  const lists: PanelHooks = {
    go: (p, keep) => open(p, null, { hop: true, keep }),
    preview(p) { if (S.mus && !stepping) figure.preview(p ? p.grp === 'b' ? [p] : rowParts(p.rowRef, sideOf(p)) : []); },
  };
  backB.addEventListener('click', () => { const t = trail.pop(); if (t) open(t.p, null, { side: t.side, hop: true, back: true, keep: trail.length ? '.cback' : undefined }); });

  /* ---- the buttons ---- */
  function buttons(p: Part) {
    first.replaceChildren(); hooks.guide(p, first);
    const at = side, on = (a: string, f: () => void) => acts.querySelector<HTMLElement>(`[data-a=${a}]`)!.addEventListener('click', f);
    if (p.grp === 'b') { acts.innerHTML = '<button type="button" data-a="focus">Centre it</button>'; on('focus', () => figure.focus(p, at)); return; }
    acts.innerHTML = `<button type="button" data-a="focus">Centre it</button><button type="button" data-a="solo"><span></span></button><button type="button" data-a="fade" title="Fade everything that is not this muscle or connected to it">Fade others</button><button type="button" data-a="hide"><span></span></button><button type="button" data-a="peel">Peel to here</button><button type="button" data-a="beneath">What’s beneath</button>`;
    on('hide', () => figure.hide(p.rowRef, at)); on('solo', () => figure.isolate(p.rowRef, at)); on('focus', () => figure.focus(p, at));
    on('peel', () => figure.peelTo(p, at)); on('beneath', () => figure.beneath(p, at)); on('fade', () => figure.fade());
    sync();
  }
  function sync() {
    const p = part, solo = acts.querySelector<HTMLElement>('[data-a=solo]'); if (!p || p.grp === 'b' || !solo) return; // not drawn yet
    const alone = S.solo.has(p.gid);
    acts.querySelector<HTMLElement>('[data-a=hide] span')!.textContent = S.hidden.has(p.gid) ? 'Show' : 'Hide';
    solo.setAttribute('aria-pressed', String(alone)); solo.querySelector<HTMLElement>('span')!.textContent = alone ? 'Un-isolate' : 'Isolate';
    acts.querySelector<HTMLElement>('[data-a=fade]')!.setAttribute('aria-pressed', String(!!S.mus?.fade));
  }
  function role(text: string) { const r = $('.role'); r.textContent = text; r.hidden = !text; }

  function close() {
    el.classList.remove('on'); part = null; trail.length = 0; hooks.front(false); figure.leave(true);
    const to = from?.isConnected && !from.closest('[hidden]') ? from : canvas; to.focus({ preventScroll: true });
    if (scrolled && to !== canvas) hooks.scrollBack(to); scrolled = false;
  }
  $('.x').addEventListener('click', () => { close(); hooks.views()?.closed(); });
  return { open, close, hide, isOpen, part: () => part, sync, role };
}

/** The half of a row that its facts are opened for: the left one, if it is asked for. */
export const rowPart = (r: Row, side: SideChoice) => leftPart(rowParts(r, side)) || r.parts[0];
