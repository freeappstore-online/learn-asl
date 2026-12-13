// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./asl/vision', () => ({
  loadOpenCv: () => Promise.reject(new Error('skipped in unit test')),
  loadHandLandmarker: () => Promise.reject(new Error('skipped in unit test')),
  loadLetterModel: () => Promise.reject(new Error('skipped in unit test')),
  getHandConnections: () => Promise.resolve([]),
}));

import App from './App';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException('No camera in test', 'NotFoundError')),
    },
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
});

async function waitFor(predicate: () => void, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      predicate();
      return;
    } catch (err) {
      lastError = err;
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });
  }
  throw lastError;
}

function findButton(label: string | RegExp): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const found = buttons.find((b) => {
    const text = (b.getAttribute('aria-label') || b.textContent || '').trim();
    return typeof label === 'string' ? text.includes(label) : label.test(text);
  });
  if (!found) throw new Error(`Button not found: ${label}`);
  return found;
}

describe('Learn ASL app user flows', () => {
  it('navigates Main Menu -> Guide (26 signs + J modal) -> Play (Hint, Skip, Settings return, Restart, Exit)', async () => {
    await act(async () => {
      root.render(<App />);
    });

    // 1. Main menu has Play and How to sign buttons
    expect(findButton('Play')).toBeTruthy();
    const howToSign = findButton('How to sign');

    // 2. Open Guide and check all 26 letters + J modal
    await act(async () => {
      howToSign.click();
    });
    expect(window.location.pathname).toBe('/guide');
    expect(container.querySelectorAll('img[src^="/signs/"]').length).toBe(26);

    await act(async () => {
      findButton(/^Letter J:/).click();
    });
    expect(container.textContent).toContain('draw a J in the air');

    // 3. Navigate to Practice (/play)
    await act(async () => {
      const navPlay = Array.from(container.querySelectorAll('nav a, nav button')).find((el) =>
        el.textContent?.includes('Practice'),
      ) as HTMLElement;
      navPlay.click();
    });
    await waitFor(() => {
      expect(window.location.pathname).toBe('/play');
      expect(container.textContent).toContain('Sign the letter A');
    });

    // Camera failure shows clean error message with Try again button
    await waitFor(() => {
      expect(container.textContent).toContain('No camera was found on this device.');
      expect(findButton('Try again')).toBeTruthy();
    });

    // 4. Toggle Hint and Skip twice (A -> B -> C)
    await act(async () => {
      findButton('Hint').click();
    });
    expect(container.querySelector('img[src="/signs/A.svg"]')).toBeTruthy();

    await act(async () => {
      findButton('Skip').click();
    });
    expect(container.textContent).toContain('Sign the letter B');

    await act(async () => {
      findButton('Skip').click();
    });
    expect(container.textContent).toContain('Sign the letter C');

    // 5. Open Settings, verify preferences, change threshold, return to Play and confirm letter C preserved
    await act(async () => {
      const settingsEl = container.querySelector('a[aria-label="Settings"], button[aria-label="Settings"]') as HTMLElement;
      settingsEl.click();
    });
    expect(window.location.pathname).toBe('/settings');
    expect(container.textContent).toContain('Mirror camera');
    expect(container.textContent).toContain('Confidence threshold');
    expect(container.textContent).toContain('Show landmark overlay');
    expect(container.textContent).toContain('sid220/asl-now-fingerspelling');

    await act(async () => {
      findButton('Easy (60%)').click();
    });
    expect(localStorage.getItem('fas:learn-asl.settings:difficulty')).toContain('easy');

    // Return to Play via Settings return link
    await act(async () => {
      const back =
        (container.querySelector('a[href="/play"]') as HTMLElement | null) ??
        (Array.from(container.querySelectorAll('button, a')).find((el) => el.textContent?.includes('Back')) as HTMLElement);
      back.click();
    });
    await waitFor(() => {
      expect(window.location.pathname).toBe('/play');
      expect(container.textContent).toContain('Sign the letter C');
    });

    // 6. Restart asks for confirmation and resets back to A
    await act(async () => {
      findButton('Restart from A').click();
    });
    expect(container.textContent).toContain('Start again from A?');
    await act(async () => {
      findButton('Confirm').click();
    });
    expect(container.textContent).toContain('Sign the letter A');

    // 7. Letter tray lets users jump directly to D, J, T, X or pick a random letter
    const trayButtons = container.querySelectorAll('section[aria-label="Letter tray"] [role="group"] button');
    expect(trayButtons.length).toBe(26);

    for (const letter of ['D', 'J', 'T', 'X']) {
      await act(async () => {
        findButton(new RegExp(`^Practice letter ${letter}`)).click();
      });
      expect(container.textContent).toContain(`Sign the letter ${letter}`);
      expect(findButton(new RegExp(`^Practice letter ${letter}`)).getAttribute('aria-current')).toBe('true');
    }

    await act(async () => {
      findButton('Random letter').click();
    });
    expect(container.textContent).not.toContain('Sign the letter X');

    // 8. Exit from an active jumped session asks for confirmation and returns to Main Menu
    await act(async () => {
      findButton('Exit to main menu').click();
    });
    expect(container.textContent).toContain('Leave this run?');
    await act(async () => {
      findButton('Confirm').click();
    });
    expect(window.location.pathname).toBe('/');
    expect(findButton('How to sign')).toBeTruthy();
  });
});
