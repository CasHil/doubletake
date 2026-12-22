import type { Page } from 'playwright';

export type Tone = 'step' | 'holds' | 'fails';

declare global {
  interface Window {
    doubletakeCaption?: (text: string, tone: Tone) => void;
  }
}

function installOverlay(): void {
  if (window.doubletakeCaption) return;
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;margin:0;border:0;padding:0;width:100vw;height:100vh;background:none;overflow:visible;pointer-events:none;z-index:2147483647';
  host.popover = 'manual';
  host.ariaHidden = 'true';
  const cursor = document.createElement('div');
  cursor.style.cssText =
    'position:absolute;left:-40px;top:-40px;width:18px;height:18px;margin:-10px 0 0 -10px;border-radius:50%;' +
    'background:rgba(220,38,38,.55);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.4);transition:transform .12s';
  const caption = document.createElement('div');
  caption.style.cssText =
    'position:absolute;left:50%;top:24px;transform:translateX(-50%);width:max-content;max-width:86vw;box-sizing:border-box;padding:9px 16px;border-radius:14px;' +
    'font:600 clamp(15px,1.8vw,24px)/1.3 system-ui,sans-serif;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);visibility:hidden';
  host.attachShadow({ mode: 'closed' }).append(cursor, caption);
  document.documentElement.append(host);
  addEventListener('mousemove', (event) => { cursor.style.left = `${event.clientX}px`; cursor.style.top = `${event.clientY}px`; }, true);
  addEventListener('mousedown', () => { cursor.style.transform = 'scale(.6)'; }, true);
  addEventListener('mouseup', () => { cursor.style.transform = ''; }, true);
  window.doubletakeCaption = (text, tone) => {
    host.hidePopover();
    host.showPopover();
    caption.textContent = text;
    caption.style.background = { step: 'rgba(17,24,39,.88)', holds: 'rgba(22,128,61,.92)', fails: 'rgba(185,28,28,.92)' }[tone];
    caption.style.visibility = 'visible';
  };
}

export async function say(page: Page, text: string, tone: Tone): Promise<void> {
  try {
    await page.evaluate(installOverlay);
    await page.evaluate(([words, mood]) => window.doubletakeCaption?.(words, mood), [text, tone] as const);
  } catch {
    return;
  }
}
