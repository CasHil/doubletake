import type { Page } from 'playwright';

declare global {
  interface Window {
    doubletakeCursor?: () => void;
  }
}

function installOverlay(): void {
  if (window.doubletakeCursor) {
    window.doubletakeCursor();
    return;
  }
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;margin:0;border:0;padding:0;width:100vw;height:100vh;background:none;overflow:visible;pointer-events:none;z-index:2147483647';
  host.popover = 'manual';
  host.ariaHidden = 'true';
  const cursor = document.createElement('div');
  cursor.style.cssText =
    'position:absolute;left:-40px;top:-40px;width:18px;height:18px;margin:-10px 0 0 -10px;border-radius:50%;' +
    'background:rgba(220,38,38,.55);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.4);transition:transform .12s,opacity .3s';
  host.attachShadow({ mode: 'closed' }).append(cursor);
  document.documentElement.append(host);
  addEventListener('mousemove', (event) => { cursor.style.left = `${event.clientX}px`; cursor.style.top = `${event.clientY}px`; Object.assign(cursor.style, { opacity: '1', transitionDelay: '0s' }); }, true);
  addEventListener('mousedown', () => { cursor.style.transform = 'scale(.6)'; }, true);
  addEventListener('mouseup', () => { Object.assign(cursor.style, { transform: '', opacity: '0', transitionDelay: '0s,.4s' }); }, true);
  window.doubletakeCursor = () => {
    host.hidePopover();
    host.showPopover();
  };
  window.doubletakeCursor();
}

export async function showCursor(page: Page): Promise<void> {
  await page.evaluate(installOverlay).catch(() => undefined);
}
