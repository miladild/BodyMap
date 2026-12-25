// The Learn tab: a tour of each line, station by station, and a quiz in rounds. It only restates what the atlas holds.
import type { AppApi } from '../app-api';
import { REGION } from '../dissect-data';
import type { Exercise, MuscleKey } from '../info/schema';
import { CAVEATS, EVIDENCE_LABEL } from '../movement/analyse';
import STATIONS from '../movement/stations.json';
import { DATA } from '../train/data';
import { buildIndex, exercisesFor } from '../train/index-data';
import type { TrainUI } from '../train';
import type { Line, LineId } from '../types';
import { figure } from './figure';
import { clearProgress, loadProgress, noProgress, remembers, saveProgress } from './progress';
import { depthQuestion, exerciseQuestion, muscleQuestion, ROUND, stationQuestion } from './quiz';

export interface LearnHooks { lines: readonly Line[]; train: TrainUI; muscleText(k: MuscleKey): string } // muscleText: the card sentence of content.json
export interface LearnUI { tab(on: boolean): void; open(line: LineId, step: number): void } // the tab was opened or left: the figure is the quiz's or the tour's only while it is open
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

  let saved = loadProgress(); const keeps = remembers();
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
  function home(focus?: string) { // focus: the line or the kind of question to go back to
    giveBack(); resume = null; mode(false);
    const lines = hooks.lines.map(l => {
      const at = saved.at[l.id], where = at ? `At ${at + 1} of ${l.st.length} · ` : saved.toured.includes(l.id) ? 'Toured · ' : '';
      const b = btn('tline', () => tour(l, Math.min(saved.at[l.id] ?? 0, l.st.length - 1)), h('b', '', l.id), l.name, h('small', '', where + EVIDENCE_LABEL[l.ev])); b.style.setProperty('--lc', l.color); b.dataset.line = l.id; return b;
    });
    const kept = saved.best || done || saved.toured.length || Object.keys(saved.at).length;
    body.replaceChildren(
      h('div', 'ph', h('h2', '', 'Learn')),
      h('div', 'kv', ...block('Quiz', h('div', 'tbtns', ...KINDS.map(([id, label, start]) => { const b = btn('', start, label); b.dataset.quiz = id; return b; })), score()),
        ...block('Tour a fascial line', h('p', '', 'Step along a line, one station at a time. At the right: how far a 2016 review of dissection studies supports the line.'), h('div', 'tbtns lcol', ...lines)),
        ...(kept ? [h('div', 'tbtns', btn('', reset, 'Reset score and tour places'))] : [])));
    if (focus) body.querySelector<HTMLElement>(`[data-line="${focus}"], [data-quiz="${focus}"]`)?.focus();
  }
  function reset() {
    clearProgress(); saved = noProgress(); right = done = 0; home('muscle'); api.announce('Score and tour places are reset');
  }

  /* ---- tour ---- */
  function tour(line: Line, start: number) {
    let i = start; const n = line.st.length;
    const where = h('p', 'tm'), title = h('h2'), text = h('div', 'kv'); title.tabIndex = -1;
    const prev = btn('', () => { if (i) { i--; show(); } }, '‹ Previous'), next = btn('', () => { if (i < n - 1) { i++; show(); } else { delete saved.at[line.id]; if (!saved.toured.includes(line.id)) saved.toured.push(line.id); saveProgress(saved); home(line.id); } });
    body.replaceChildren(h('div', 'tnav', btn('', () => home(line.id), '‹ All lines'), h('span', 'tm', line.name)), h('div', 'tnav', prev, next), where, title, text);
    unlight(); mode(true);
    resume = () => { if (away()) return; take(line.id); api.tourStation(line.id, i); };
    function show() {
      prev.setAttribute('aria-disabled', String(!i)); next.textContent = i < n - 1 ? 'Next station ›' : 'Finish the tour';
      if (i) saved.at[line.id] = i; else delete saved.at[line.id]; saveProgress(saved);
      const [name, note] = line.st[i], keys = STATION_KEYS[line.id]?.[i]?.[1] ?? [];
      api.views?.seen({ kind: 'learn', id: line.id, step: i });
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

  /* ---- quiz (a round's score lasts as long as the page; the best round is remembered) ---- */
  let right = 0, done = 0; const asked = { muscle: new Set<string>(), exercise: new Set<string>(), depth: new Set<string>(), station: new Set<string>() };
  function score() { return h('p', 'trefs', (done ? `This round: ${right} right of ${done}.` : `A round is ${ROUND} questions.`) + (saved.best ? ` Best round: ${saved.best} of ${ROUND}.` : keeps ? ' Your best round and tour places are remembered on this device.' : '')); }
  const onFigure = () => [...new Set(api.parts().filter(p => p.grp === 'm' && p.d === 0 && DATA.muscles[p.k]).map(p => p.k))];
  const allKeys = () => { const ks = onFigure(); return ks.length ? ks : Object.keys(DATA.muscles); }; // the exercise question can do without the model; with it, tendons and fascia are left out
  const loading = () => api.announce('The figure is still loading');
  const does = (k: MuscleKey) => { const actions = DATA.muscles[k]?.actions ?? []; return actions.length ? h('p', '', 'What it does: ' + actions.join('; ') + '.') : null; };
  // lights muscles for the open question, and again when the tab comes back
  function shows(primary: MuscleKey, secondary?: MuscleKey) {
    const light = () => { if (away()) return; unlight(); api.setTrain(null); take(null); api.setTrain({ primary: new Set([primary]), secondary: new Set(secondary ? [secondary] : []) }); lit = true; };
    resume = light; setTimeout(light); return light;
  }

  const KINDS: [id: string, label: string, start: () => void][] = [['muscle', 'Which muscle is this?', askMuscle], ['exercise', 'Which muscle does this exercise use?', askExercise], ['depth', 'Which lies deeper?', askDepth], ['station', 'What comes next on a line?', askStation]];
  function askMuscle() {
    const keys = onFigure(); if (!keys.length) return loading();
    const q = muscleQuestion(keys, names, asked.muscle, Math.random, figure(api.parts(), api.morph()).near); if (!q) return;
    const light = shows(q.answer);
    ask({ title: 'Which muscle is lit on the figure?', choices: q.choices.map(api.nameOf), answer: q.choices.indexOf(q.answer), figure: true, kind: 'muscle', again: askMuscle,
      extra: h('div', 'tbtns', btn('', () => { light(); toStage(); }, 'Show it again')), explain: () => [does(q.answer)] });
  }
  function askExercise() {
    const q = exerciseQuestion(DATA.exercises, allKeys(), names, asked.exercise, Math.random); if (!q) return;
    giveBack(); resume = null;
    ask({ title: `Which of these is a main muscle in this exercise: ${q.ex.name}?`, choices: q.choices.map(api.nameOf), answer: q.choices.indexOf(q.answer), kind: 'exercise', again: askExercise, explain: () => [
      does(q.answer), h('p', '', `${q.ex.name} lists as main muscles: ${q.ex.primary.map(api.nameOf).join(', ')}.`),
      h('div', 'tbtns', btn('', () => hooks.train.open(q.ex), 'Show the exercise'))] });
  }
  function askDepth() {
    const keys = onFigure(); if (!keys.length) return loading();
    const q = depthQuestion(keys, figure(api.parts(), api.morph()).deeper, names, asked.depth, Math.random); if (!q) return;
    giveBack(); resume = null;
    ask({ title: 'Which of these lies deeper, where the two overlap?', choices: q.choices.map(api.nameOf), answer: q.choices.indexOf(q.answer), kind: 'depth', again: askDepth, explain: () => {
      shows(q.answer, q.shallow);
      return [h('p', '', `There ${api.nameOf(q.shallow)} lies between it and the skin. Both are now lit on the figure: ${api.nameOf(q.answer)} in red (M), ${api.nameOf(q.shallow)} pale (A).`), does(q.answer)];
    } });
  }
  function askStation() {
    const q = stationQuestion(hooks.lines, asked.station, Math.random); if (!q) return;
    giveBack(); resume = null;
    const { line, at } = q, name = (i: number) => line.st[i][0];
    ask({ title: `${line.name}, going from “${name(0)}” to “${name(line.st.length - 1)}”: what comes next after “${name(at)}”?`, choices: q.choices.map(name), answer: q.choices.indexOf(q.answer), kind: 'station', again: askStation, explain: () => [
      h('p', '', line.st[q.answer][1]), evidence(line), h('div', 'tbtns', btn('', () => tour(line, q.answer), 'Show it on the line'))] });
  }
  interface Ask { title: string; choices: string[]; answer: number; figure?: boolean; extra?: HTMLElement; kind: string; again(): void; explain(): (HTMLElement | null)[] }
  function ask(q: Ask) {
    if (done === ROUND) right = done = 0; // the next round
    const title = h('h2', 'lq', q.title); title.tabIndex = -1;
    const after = h('div', 'kv'), then = h('div', 'tbtns'), tally = score(); after.setAttribute('role', 'status'); // then: what to press next, not part of the message that is read out
    let answered = false;
    const choices = q.choices.map((label, i) => btn('', () => {
      if (answered) return; answered = true; const ok = i === q.answer;
      done++; if (ok) right++;
      if (done === ROUND && right > saved.best) { saved.best = right; saveProgress(saved); }
      choices.forEach((b, j) => { b.setAttribute('aria-disabled', 'true'); if (j === q.answer) { b.classList.add('ok'); b.append(h('small', '', 'right answer')); } else if (j === i) { b.classList.add('no'); b.append(h('small', '', 'your answer')); } });
      mode(true); tally.textContent = score().textContent;
      const told = q.explain().filter((e): e is HTMLElement => !!e), press = (e: HTMLElement) => e.classList.contains('tbtns');
      after.append(h('p', '', h('b', '', ok ? 'Right: ' : 'Not this one. The answer: '), `${q.choices[q.answer]}.`), ...told.filter(e => !press(e)), ...(done === ROUND ? [h('p', '', h('b', '', `Round finished: ${right} of ${ROUND}.`))] : []));
      then.append(...told.filter(press).flatMap(e => [...e.children]), btn('frame', q.again, done === ROUND ? 'New round' : 'Next question'));
    }, label));
    body.replaceChildren(h('div', 'tnav', btn('', () => home(q.kind), '‹ Back'), h('span', 'tm', 'Quiz')), title, h('div', 'lchoices', ...choices), ...(q.extra ? [q.extra] : []), after, then, tally);
    mode(!!q.figure, !!q.figure); if (q.figure) toStage(); else get('aside.panel').scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  home();
  return {
    tab(on) { if (on) resume?.(); else giveBack(); },
    open(id, step) { const l = hooks.lines.find(x => x.id === id); if (l) tour(l, Math.max(0, Math.min(step, l.st.length - 1))); },
  };
}
