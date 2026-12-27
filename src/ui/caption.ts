// Area e: the line of text over the figure that says what has just happened there (a station, a layer taken off).
export interface Caption {
  show(text: { mark: string; name: string; more?: string; tag?: string }, color: string, sticky?: boolean): void; // sticky: until hide()
  hide(ms?: number): void; // ms: only after that time
}
const STAYS = 4200; // ms

export function createCaption(): Caption {
  const el = document.querySelector<HTMLElement>('#caption')!; let timer = 0;
  function hide(ms = 0) { clearTimeout(timer); if (ms) timer = setTimeout(() => el.classList.remove('on'), ms); else el.classList.remove('on'); }
  return {
    show({ mark, name, more, tag }, color, sticky) {
      el.style.setProperty('--lc', color);
      el.innerHTML = `<b>${mark}</b> ${name}${more ? `: <span class="more">${more}</span>` : ''}${tag ? ` <em>${tag}</em>` : ''}`;
      el.classList.add('on'); clearTimeout(timer); if (!sticky) hide(STAYS);
    },
    hide,
  };
}
