// The Learn tab: a tour of each line, station by station, and a short quiz. It only restates what the atlas holds.
import type { AppApi } from '../app-api';
import { REGION } from '../dissect-data';
import type { Exercise, MuscleKey } from '../info/schema';
import { CAVEATS, EVIDENCE_LABEL } from '../movement/analyse';
import STATIONS from '../movement/stations.json';
import { DATA } from '../train/data';
import { buildIndex, exercisesFor } from '../train/index-data';
import type { TrainUI } from '../train';
import type { Line, LineId } from '../types';
import { exerciseQuestion, muscleQuestion, type ExerciseQuestion, type Question } from './quiz';

export interface LearnHooks { lines: readonly Line[]; train: TrainUI; muscleText(k: MuscleKey): string } // muscleText: the card sentence of content.json
export interface LearnUI { tab(on: boolean): void } // the tab was opened or left: the figure is the quiz's or the tour's only while it is open
type Kid = Node | string | null | undefined | false;
const STATION_KEYS = STATIONS as unknown as Record<LineId, [name: string, keys: MuscleKey[]][]>;
const MAX_EXERCISES = 4;

// All text goes in as text nodes.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
function btn(cls: string, act: () => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', act); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;

export function initLearn(api: AppApi, hooks: LearnHooks): LearnUI {
  const body = get('#learn-body'), ix = buildIndex(DATA, { name: api.nameOf, region: k => REGION[k] || '' });
  const names = { name: api.nameOf, region: (k: MuscleKey) => REGION[k] || '' };
  let lit = false; // the highlight on the figure was made by the quiz
  let putBack: ReturnType<AppApi['keepFigure']> | null = null, toured: LineId | null = null; // the figure as it was before the tour or the quiz
  let resume: (() => void) | null = null; // shows the open station or question again

  /* ---- shared ---- */
  // live: a step or question is open (narrow pages then give the figure less room); hide: names on the figure would give the answer away
  function mode(live: boolean, hide = false) { body.classList.toggle('lq-live', live); body.classList.toggle('lq-hide', hide); }
  function toStage() { if (matchMedia('(max-width:900px)').matches) get('#stage').scrollIntoView({ block: 'start' }); else get('aside.panel').scrollTop = 0; }
  function unlight() { const ours = lit && !hooks.train.lit() && !api.chain() && !api.comparing(); lit = false; if (ours) api.setTrain(null); }
  function take(line: LineId | null) { putBack ??= api.keepFigure(); toured = line; }
  function giveBack() { unlight(); const back = putBack, line = toured; putBack = toured = null; back?.(line); }
  const away = () => get('#tab-learn').hidden;
  const block = (title: string, ...kids: Kid[]) => [h('h3', '', title), ...kids.filter((k): k is Node | string => !!k)];
  const evidence = (l: Line) => h('div', 'evbox', h('span', 'ev ' + (l.ev === 'moderate' ? 'partial' : l.ev), EVIDENCE_LABEL[l.ev]), h('span', '', `Evidence for this line: ${EVIDENCE_LABEL[l.ev].toLowerCase()}. ${l.evText}`));

  /* ---- start ---- */
  function home(focus?: string) {
    giveBack(); resume = null; mode(false);
    const lines = hooks.lines.map(l => { const b = btn('tline', () => tour(l, 0), h('b', '', l.id), l.name, h('small', '', EVIDENCE_LABEL[l.ev])); b.style.setProperty('--lc', l.color); b.dataset.line = l.id; return b; });
    body.replaceChildren(
      h('div', 'ph', h('h2', '', 'Learn')),
      h('div', 'kv', ...block('Quiz', h('div', 'tbtns', btn('', () => askMuscle(), 'Which muscle is this?'), btn('', () => askExercise(), 'Which muscle does this exercise use?')), score()),
        ...block('Tour a fascial line', h('p', '', 'Step along a line, one station at a time. At the right: how far a 2016 review of dissection studies supports the line.'), h('div', 'tbtns lcol', ...lines))));
    if (focus) body.querySelector<HTMLElement>(`[data-line="${focus}"]`)?.focus();
  }

  /* ---- tour ---- */
  function tour(line: Line, start: number) {
    let i = start; const n = line.st.length;
    const where = h('p', 'tm'), title = h('h2'), text = h('div', 'kv'); title.tabIndex = -1;
    const prev = btn('', () => { if (i) { i--; show(); } }, '‹ Previous'), next = btn('', () => { if (i < n - 1) { i++; show(); } else home(line.id); });
    body.replaceChildren(h('div', 'tnav', btn('', () => home(line.id), '‹ All lines'), h('span', 'tm', line.name)), h('div', 'tnav', prev, next), where, title, text);
    unlight(); mode(true);
    resume = () => { if (away()) return; take(line.id); api.tourStation(line.id, i); };
    function show() {
      prev.setAttribute('aria-disabled', String(!i)); next.textContent = i < n - 1 ? 'Next station ›' : 'Finish the tour';
      const [name, note] = line.st[i], keys = STATION_KEYS[line.id]?.[i]?.[1] ?? [];
      where.textContent = `Station ${i + 1} of ${n}`; title.textContent = name;
      text.replaceChildren(h('p', '', note), ...block('Muscles and tissue here', ...(keys.length ? keys.map(tissue) : [h('p', '', 'No muscle is named for this station; it is a landmark on the line.')])),
        ...(keys.length ? exercises(line.id, keys) : []), ...block('How sure is this?', evidence(line), h('p', 'trefs', CAVEATS.model)));
      toStage(); setTimeout(() => resume?.()); // after the figure has its new size
    }
    show(); title.focus({ preventScroll: true });
  }
  function tissue(k: MuscleKey) {
    const actions = DATA.muscles[k]?.actions, plain = hooks.muscleText(k);
    return h('div', '', h('p', '', h('b', '', api.nameOf(k))), actions?.length ? h('ul', 'tacts', ...actions.map(a => h('li', '', a))) : plain ? h('p', '', plain) : null);
  }
  function exercises(id: LineId, keys: MuscleKey[]) {
    const pick = (lists: (k: MuscleKey) => Exercise[]) => [...new Set(keys.flatMap(lists))].sort((a, b) => +b.lines.includes(id) - +a.lines.includes(id)).slice(0, MAX_EXERCISES);
    const load = pick(k => exercisesFor(ix, k).primary), stretch = pick(k => exercisesFor(ix, k).stretch);
    const btns = (es: Exercise[]) => h('div', 'tbtns', ...es.map(e => btn('', () => hooks.train.open(e), e.name)));
    return [...block('Exercises that load them', load.length ? btns(load) : h('p', '', 'No exercise in the atlas lists them as a main muscle.')), ...(stretch.length ? block('Stretches for them', btns(stretch)) : [])];
  }

  /* ---- quiz (the score lasts as long as the page) ---- */
  let right = 0, done = 0; const askedMuscles = new Set<string>(), askedExercises = new Set<string>();
  function score() { return h('p', 'trefs', done ? `Score this visit: ${right} right of ${done}.` : 'The score is only kept while this page is open.'); }
  const onFigure = () => [...new Set(api.parts().filter(p => p.grp === 'm' && p.d === 0 && DATA.muscles[p.k]).map(p => p.k))];
  const allKeys = () => { const ks = onFigure(); return ks.length ? ks : Object.keys(DATA.muscles); }; // the exercise question can do without the model; with it, tendons and fascia are left out

  function askMuscle() {
    const keys = onFigure(); if (!keys.length) { api.announce('The figure is still loading'); return; }
    const q = muscleQuestion(keys, names, askedMuscles, Math.random); if (!q) return;
    const light = () => { if (away()) return; unlight(); api.setTrain(null); take(null); api.setTrain({ primary: new Set([q.answer]), secondary: new Set() }); lit = true; };
    ask(q, 'Which muscle is lit on the figure?', true, h('div', 'tbtns', btn('', () => { light(); toStage(); }, 'Show it again')), askMuscle);
    resume = light; setTimeout(light);
  }
  function askExercise() {
    const q: ExerciseQuestion | null = exerciseQuestion(DATA.exercises, allKeys(), names, askedExercises, Math.random); if (!q) return;
    giveBack(); resume = null;
    ask(q, `Which of these is a main muscle in this exercise: ${q.ex.name}?`, false, null, askExercise, () => [
      h('p', '', `${q.ex.name} lists as main muscles: ${q.ex.primary.map(api.nameOf).join(', ')}.`),
      h('div', 'tbtns', btn('', () => hooks.train.open(q.ex), 'Show the exercise'))]);
  }
  function ask(q: Question, question: string, figure: boolean, extra: HTMLElement | null, again: () => void, explain?: () => HTMLElement[]) {
    const title = h('h2', 'lq', question); title.tabIndex = -1;
    const after = h('div', 'kv'), tally = score(); after.setAttribute('role', 'status');
    let answered = false;
    const choices = q.choices.map(k => btn('', () => {
      if (answered) return; answered = true; done++; const ok = k === q.answer; if (ok) right++;
      choices.forEach((b, j) => { const c = q.choices[j]; b.setAttribute('aria-disabled', 'true'); if (c === q.answer) { b.classList.add('ok'); b.append(h('small', '', 'right answer')); } else if (c === k) { b.classList.add('no'); b.append(h('small', '', 'your answer')); } });
      mode(true); tally.textContent = score().textContent;
      const actions = DATA.muscles[q.answer]?.actions ?? [];
      after.append(h('p', '', h('b', '', ok ? 'Right: ' : 'Not this one. The answer: '), `${api.nameOf(q.answer)}.`),
        actions.length ? h('p', '', 'What it does: ' + actions.join('; ') + '.') : '', ...(explain?.() ?? []), h('div', 'tbtns', btn('frame', again, 'Next question')));
    }, api.nameOf(k)));
    body.replaceChildren(h('div', 'tnav', btn('', () => home(), '‹ Back'), h('span', 'tm', 'Quiz')), title, h('div', 'lchoices', ...choices), ...(extra ? [extra] : []), after, tally);
    mode(figure, figure); if (figure) toStage(); else get('aside.panel').scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  home();
  return { tab(on) { if (on) resume?.(); else giveBack(); } };
}
