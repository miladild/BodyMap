// Area d: the place "Lines": the list of the eleven lines with the field that lights up muscles by name, or in its place the page of the line that was chosen.
import type { AppState } from '../state';
import type { Evidence, Line, LineId, Row } from '../types';
import { toHeading } from './layout';
import { scroller } from './places';

export interface LinesHooks {
  S: AppState; lines: readonly Line[];
  drawn(): boolean;                                       // the chosen lines are on the figure now
  instead(): string;                                      // what is there in their place, as the end of a sentence
  deep(id: LineId): boolean;                              // runs under the superficial muscles, which are taken off for it
  select(id: LineId): void; toggle(id: LineId): void;     // alone; or added to the others and taken away again
  point(id: LineId | null): void;                         // its row is pointed at: it stands out on the map
  all(): void; clear(): void;                             // "Show all", "Clear"
  opened(id: LineId): void;                               // the page of a line that was in front already is there now
  play(): void; stop(): void; frame(id: LineId): void; station(i: number): void;
  facing(id: LineId, i: number): string;                  // 'front', 'back', 'side'; '' without the model
  sections(line: Line): (HTMLElement | null)[];           // training and nerves, under the page of a line
  loaded(): boolean;
  find(q: string): { hits: Row[]; fuzzy: boolean };
  light(hits: Row[], look: boolean): void;                // the muscles found; look: the camera goes to the first one
  open(r: Row, from: HTMLElement): void;
  sayHits(hits: Row[], fuzzy: boolean): void;
}
export interface LinesPlace {
  list(): void;                       // which lines are drawn, and which is in front
  front(on: boolean): void;           // the page of the line in front takes the place of the list, or the list stays with a short word on it; drawn with page()
  listed(): boolean;                  // the list is there
  toList(focus: boolean): void;       // from the page back to the list; the line stays on the figure. focus: its row gets it
  toRow(id: LineId): void;            // the row of a line in the list gets the focus
  page(): void;                       // the page of the line in front, drawn anew; the keyboard focus stays
  step(): void;                       // S.step has changed
  playing(): void;                    // S.playing has changed
  refind(): void;                     // the model has arrived: what was typed before counts now
  title(): HTMLElement;               // the heading of the page, to move the focus to
}

export const EVIDENCE: Record<Evidence, string> = { strong: 'Strong', partial: 'Partial', moderate: 'Moderate', none: 'Not supported', na: 'Not assessed' };
const EV_WORDS: Record<Evidence, string> = { strong: 'Strong evidence', partial: 'Partial evidence', moderate: 'Moderate evidence', none: EVIDENCE.none, na: EVIDENCE.na }; // under a name, without a heading
const EV_CLASS: Record<Evidence, string> = { strong: 'strong', partial: 'partial', moderate: 'partial', none: 'none', na: 'na' };

function swatch(line: Line) { // the dash and the station mark of the line, as on the figure: not told by colour alone
  const shape = { circle: '<circle cx="35" cy="6" r="4.6"/>', square: '<rect x="30.6" y="1.6" width="8.8" height="8.8"/>', diamond: '<path d="M35 .4L40.6 6L35 11.6L29.4 6Z"/>', hex: '<path d="M32.3 1.3H37.7L40.4 6L37.7 10.7H32.3L29.6 6Z"/>' }[line.node];
  return `<svg class="sw" viewBox="0 0 42 12" aria-hidden="true"><line x1="0" y1="6" x2="35" y2="6" stroke-width="${line.id.endsWith('AL') ? 2.2 : 3.2}" stroke-dasharray="${(line.dash || '').split(' ').map(n => +n / 1.7).join(' ')}"/>${shape}</svg>`;
}

export function createLinesPlace(hooks: LinesHooks): LinesPlace {
  const { S, lines } = hooks, $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E, byId = new Map(lines.map(l => [l.id, l]));

  /* ---- the list ---- */
  const place = $('#tab-lines'), listEl = $('#lines'), note = document.createElement('p'); note.className = 'lnote'; note.hidden = true; place.prepend(note);
  let paged = false, listTop = 0; // paged: a chosen line shows its page; not after a box was ticked, to compare several
  const listed = () => !(paged && S.primary);
  lines.forEach(line => {
    const li = document.createElement('li'); li.className = 'lrow'; li.style.setProperty('--lc', line.color); li.dataset.id = line.id;
    li.innerHTML = `<button type="button" class="pick" aria-pressed="false">${swatch(line)}<span class="nm">${line.name}</span> <small><span class="ab">${line.id}</span>${EV_WORDS[line.ev]}</small></button><button type="button" class="add" aria-pressed="false" aria-label="Compare: add ${line.name}"><span class="bx">✓</span></button>`;
    li.querySelector<HTMLElement>('.pick')!.addEventListener('click', e => { if (e.shiftKey) { hooks.toggle(line.id); return; } listTop = scroller().scrollTop; hooks.select(line.id); toHeading(title()); });
    li.querySelector<HTMLElement>('.add')!.addEventListener('click', () => hooks.toggle(line.id));
    li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hooks.point(line.id); }); li.addEventListener('pointerleave', () => hooks.point(null));
    listEl.appendChild(li);
  });
  function list() {
    const drawn = hooks.drawn(); note.hidden = drawn || !S.sel.length; note.textContent = note.hidden ? '' : `${S.primary ? byId.get(S.primary)!.name + ' is' : 'The lines are'} not drawn while ${hooks.instead()}.`;
    listEl.querySelectorAll<HTMLElement>('.lrow').forEach(li => {
      const id = li.dataset.id as LineId, on = drawn && S.sel.includes(id);
      li.classList.toggle('sel', on); li.classList.toggle('primary', id === S.primary && on);
      li.querySelector<HTMLElement>('.pick')!.setAttribute('aria-pressed', String(id === S.primary && on));
      li.querySelector<HTMLElement>('.add')!.setAttribute('aria-pressed', String(on));
    });
  }
  $('#all').addEventListener('click', () => hooks.all()); $('#clear').addEventListener('click', () => hooks.clear());

  /* ---- the page of a line ---- */
  const detail = $('#detail'), title = () => detail.querySelector<HTMLElement>('h2')!;
  function toList(focus: boolean) {
    if (listed()) return; const id = S.primary; paged = false; hooks.stop(); page(); scroller().scrollTop = listTop;
    if (focus) toRow(id, '.pick');
  }
  function toRow(id: LineId | null, part: string) { const b = listEl.querySelector<HTMLElement>(`[data-id="${id}"] ${part}`); b?.focus({ preventScroll: true }); b?.scrollIntoView({ block: 'nearest' }); }
  function page() { // keeps the keyboard focus, which would be lost with the old buttons
    const old = document.activeElement, i = detail.contains(old) ? [...detail.querySelectorAll('button')].indexOf(old as HTMLButtonElement) : -2; draw();
    if (i > -2) (detail.querySelectorAll('button')[i] || (listed() ? listEl.querySelector<HTMLElement>('.lrow.primary .pick, .pick')! : title())).focus({ preventScroll: true });
  }
  function draw() {
    const line = byId.get(S.primary!); place.dataset.view = listed() ? 'list' : 'page'; // lines.css puts the list away
    if (!line) {
      detail.style.removeProperty('--lc');
      detail.innerHTML = S.sel.length ? `<h2>Fascia connection map</h2><p class="sum">${S.sel.length === lines.length ? 'All eleven lines' : `${S.sel.length} of the eleven lines`} of the Anatomy Trains model, over the muscles and fascia. A mark on a line is a station, where one structure passes on to the next. Lines without gaps run near the surface; short dashes are deep lines, long dashes the Spiral Line, dash and dot the two Functional Lines. The arm lines are thinner. A line turns faint where it runs under a muscle.</p><p class="sum">It is a model, not settled anatomy: the words beside the lines say how well studies support each of them. Pick a line, or its name on the figure, to follow it alone.</p>`
        : `<h2>Choose a line</h2><p class="sum">Each line is a chain of muscles joined end to end through connective tissue. Pick one above to trace it through the body, or click any muscle on the figure to see which lines pass through it.</p>`;
      return;
    }
    detail.style.setProperty('--lc', line.color); const others = S.sel.filter(x => x !== line.id), head = `<div class="dh"><h2 tabindex="-1">${line.name}</h2><span class="abbr">${line.id}</span></div><p class="sum">${line.sum}</p>`;
    if (listed()) {
      detail.innerHTML = `${head}<p>Evidence: <span class="ev ${EV_CLASS[line.ev]}">${EVIDENCE[line.ev].toLowerCase()}</span></p><div class="playrow"><button type="button" class="frame" id="openln">All about this line</button></div>`;
      detail.querySelector<HTMLElement>('#openln')!.addEventListener('click', () => { listTop = scroller().scrollTop; paged = true; draw(); toHeading(title()); hooks.opened(line.id); });
      return;
    }
    detail.innerHTML = `
    <div class="tnav"><button type="button" id="allln">‹ All lines</button><button type="button" id="cmpln">Compare</button></div>
    ${head}
    <div class="kv"><h3>Evidence: <span class="ev ${EV_CLASS[line.ev]}">${EVIDENCE[line.ev].toLowerCase()}</span></h3><p>${line.evText}</p></div>
    <div class="playrow"><button type="button" class="play" id="play"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1L11 6L2 11Z" fill="currentColor"/></svg><span>Play the line</span></button><button type="button" class="frame" id="frameln">Frame line</button><span class="vw">${line.st.length} stations</span></div>
    <ol class="steps">${line.st.map((s, i) => `<li class="${i === S.step ? 'on' : ''}"><button type="button" data-st="${i}"${i === S.step ? ' aria-current="step"' : ''}><span class="n">${i + 1}</span><span class="t">${s[0]}<span class="vw">${hooks.facing(line.id, i)}</span><span class="r">${s[1]}</span></span></button></li>`).join('')}</ol>
    <div class="kv"><h3>What it does</h3><p>${line.does}</p><h3>When this line is tight, look along it</h3><p>${line.tight}</p><h3>Movement cue</h3><p>${line.cue}</p></div>
    <p class="multi">${hooks.deep(line.id) ? 'This line runs in the deep layer, so the superficial muscles are hidden while it is shown. ' : ''}${line.id === 'SPL' || line.id === 'BFL' || line.id === 'FFL' ? 'This line crosses the midline; both mirror-image chains are drawn, and the numbered one is traced in the stations. ' : 'Drawn on both sides; stations are numbered on the left side of the body. '}${others.length ? `Also shown: ${others.map(o => `<span style="color:${byId.get(o)!.color}">${o}</span>`).join(', ')}.` : ''}</p>`;
    detail.querySelector<HTMLElement>('#allln')!.addEventListener('click', () => toList(true));
    detail.querySelector<HTMLElement>('#cmpln')!.addEventListener('click', () => { toList(false); toRow(line.id, '.add'); });
    detail.querySelector<HTMLElement>('#play')!.addEventListener('click', () => S.playing ? hooks.stop() : hooks.play());
    detail.querySelector<HTMLElement>('#frameln')!.addEventListener('click', () => hooks.frame(line.id));
    detail.querySelectorAll<HTMLElement>('[data-st]').forEach(b => b.addEventListener('click', () => hooks.station(+b.dataset.st!)));
    detail.append(...hooks.sections(line).filter((x): x is HTMLElement => !!x)); playing();
  }
  function step() { detail.querySelectorAll<HTMLElement>('.steps li').forEach((li, i) => { const on = i === S.step, b = li.querySelector('button')!; li.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); }
  function playing() { const s = detail.querySelector<HTMLElement>('#play span'); if (s) s.textContent = S.playing ? 'Stop' : 'Play the line'; }

  /* ---- muscles by name: all hits light up at once ---- */
  const field = $<HTMLInputElement>('#find'), results = $('#results');
  field.addEventListener('input', () => {
    const q = field.value.trim().toLowerCase();
    if (!q || !hooks.loaded()) { results.innerHTML = ''; hooks.light([], false); return; }
    const { hits, fuzzy } = hooks.find(q);
    results.innerHTML = hits.length ? hits.slice(0, 14).map(r => `<button type="button" data-r="${r.id}">${r.name}</button>`).join('') + (fuzzy ? '<span class="none">Closest names</span>' : '') : '<span class="none">No match in this model.</span>';
    results.querySelectorAll<HTMLElement>('[data-r]').forEach(b => b.addEventListener('click', () => { hooks.open(hits.find(r => r.id === b.dataset.r)!, b); }));
    hooks.light(hits, !!hits.length && !fuzzy && q.length >= 3); hooks.sayHits(hits, fuzzy);
  });
  field.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector<HTMLElement>('[data-r]')?.click(); });

  return { list, page, step, playing, front(on) { paged = on; }, listed, toList, toRow: id => toRow(id, '.pick'), refind() { if (field.value) field.dispatchEvent(new Event('input')); }, title };
}
