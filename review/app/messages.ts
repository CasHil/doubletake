import { button, el } from './dom.ts';

interface Messages {
  say: (text: string, forMs?: number) => void;
  clear: () => void;
  offerUndo: (text: string, undo: () => void) => () => void;
}

export function messages(bar: HTMLElement): Messages {
  const news = el('p', { hidden: true });
  const undoable = el('p', { hidden: true });
  let fading: ReturnType<typeof setTimeout> | undefined;
  let offered = 0;
  bar.replaceChildren(news, undoable);
  const show = (line: HTMLElement, visible: boolean): void => {
    line.hidden = !visible;
    bar.hidden = news.hidden && undoable.hidden;
  };
  const clear = (): void => {
    clearTimeout(fading);
    show(news, false);
  };
  return {
    clear,
    say: (text, forMs) => {
      clear();
      news.textContent = text;
      show(news, true);
      if (forMs !== undefined) fading = setTimeout(clear, forMs);
    },
    offerUndo: (text, undo) => {
      offered += 1;
      const mine = offered;
      const close = (): void => { if (mine === offered) show(undoable, false); };
      undoable.replaceChildren(el('span', { textContent: text }), button('undo', ['Undo'], () => { close(); undo(); }));
      show(undoable, true);
      return close;
    },
  };
}
