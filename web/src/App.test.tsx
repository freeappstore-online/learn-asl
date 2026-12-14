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
import { recordCompletedRun } from './progress';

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
  it('navigates Main Menu -> 1-page Guide (alphabet tray + J) -> Play (Hint modal, Skip -> needs practice, Settings all-ages, Letter tray, Restart, Exit)', async () => {
    await act(async () => {
      root.render(<App />);
    });

    // 1. Main menu has Play, How to sign, History, and viewport lock active
    expect(document.documentElement.dataset.viewportLock).toBe('true');
    expect(findButton('Play')).toBeTruthy();
    expect(findButton('History')).toBeTruthy();
    const howToSign = findButton('How to sign');

    // 2. Open 1-page Guide with 26-letter alphabet tray and select J
    await act(async () => {
      howToSign.click();
    });
    expect(window.location.pathname).toBe('/guide');
    expect(document.documentElement.dataset.viewportLock).toBe('true');
    expect(container.querySelectorAll('section[aria-label="Alphabet tray"] button').length).toBe(26);
    expect(container.querySelector('img[src="/signs/A.svg"]')).toBeTruthy();

    await act(async () => {
      findButton(/^Letter J:/).click();
    });
    expect(container.querySelector('img[src="/signs/J.svg"]')).toBeTruthy();
    expect(container.textContent).toContain('draw a J in the air');

    // 3. Navigate to Practice (/play) via nav bar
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

    // 4. Open Hint modal (shows A.svg inside dialog) and close it, then Skip twice (A -> B -> C)
    await act(async () => {
      findButton('Hint').click();
    });
    expect(container.querySelector('[role="dialog"] img[src="/signs/A.svg"]')).toBeTruthy();
    await act(async () => {
      findButton('Got it').click();
    });

    await act(async () => {
      findButton('Skip').click();
    });
    expect(container.textContent).toContain('Sign the letter B');

    await act(async () => {
      findButton('Skip').click();
    });
    expect(container.textContent).toContain('Sign the letter C');

    // 5. Open Settings, verify all-ages preferences, change threshold & high contrast, return to Play
    await act(async () => {
      const settingsEl = container.querySelector('a[aria-label="Settings"], button[aria-label="Settings"]') as HTMLElement;
      settingsEl.click();
    });
    expect(window.location.pathname).toBe('/settings');
    expect(document.documentElement.dataset.viewportLock).toBe('false');
    expect(container.textContent).toContain('Learner profile');
    expect(container.textContent).toContain('Font size');
    expect(container.textContent).toContain('Hold pace');
    expect(container.textContent).toContain('Celebration sounds');
    expect(container.textContent).toContain('High contrast');
    expect(container.textContent).toContain('Mirror camera');
    expect(container.textContent).toContain('Confidence threshold');
    expect(container.textContent).toContain('Show landmark overlay');
    expect(container.textContent).toContain('sid220/asl-now-fingerspelling');

    await act(async () => {
      findButton('Easy (60%)').click();
    });
    expect(localStorage.getItem('fas:learn-asl.settings:difficulty')).toContain('easy');

    await act(async () => {
      findButton('Kids & Beginners').click();
    });
    expect(document.documentElement.dataset.profile).toBe('kids');

    // Return to Play via Settings return link and confirm letter C preserved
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

    // 6. Restart asks for confirmation, increments retries, and resets back to A
    await act(async () => {
      findButton('Restart from A').click();
    });
    expect(container.textContent).toContain('Start again from A?');
    await act(async () => {
      findButton('Confirm').click();
    });
    expect(container.textContent).toContain('Sign the letter A');
    expect(container.textContent).toContain('Retries: 1');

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

    // 8. Exit returns to Main Menu and shows skipped letters (A, B) in Needs practice + Retries persisted
    await act(async () => {
      findButton('Exit to main menu').click();
    });
    expect(container.textContent).toContain('Leave this run?');
    await act(async () => {
      findButton('Confirm').click();
    });
    expect(window.location.pathname).toBe('/');
    expect(findButton('How to sign')).toBeTruthy();
    expect(findButton('Practice tricky letter A')).toBeTruthy();
    expect(findButton('Practice tricky letter B')).toBeTruthy();
  });

  it('prevents progress overflow at higher font sizes by routing to the dedicated Progress page with runs, scores, and history', async () => {
    recordCompletedRun({
      date: '2026-12-14T00:00:00.000Z',
      mode: 'alphabet',
      score: 2450,
      lettersCompleted: 26,
      skipped: ['T'],
      hints: 2,
      retries: 1,
      ms: 64_000,
      bestStreak: 11,
    });

    await act(async () => {
      root.render(<App />);
    });

    // At default font size, inline progress card and History modal work and link to /progress
    expect(container.querySelector('section[aria-label="Your progress"]')).toBeTruthy();
    await act(async () => {
      findButton('History (1)').click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    expect(container.textContent).toContain('2450 pts');
    await act(async () => {
      findButton('Open full progress page').click();
    });
    expect(window.location.pathname).toBe('/progress');
    expect(document.documentElement.dataset.viewportLock).toBe('true');
    expect(container.textContent).toContain('Previous runs (1)');
    expect(container.textContent).toContain('2450 pts');
    expect(container.textContent).toContain('Skipped: T');
    expect(container.querySelector('[role="tablist"][aria-label="Progress sections"]')).toBeTruthy();

    // Switch to Extra large font size in Settings, then return to Main Menu
    await act(async () => {
      const settingsEl = container.querySelector('a[aria-label="Settings"], button[aria-label="Settings"]') as HTMLElement;
      settingsEl.click();
    });
    await act(async () => {
      findButton('Extra large').click();
    });
    await act(async () => {
      const navMenu = Array.from(container.querySelectorAll('nav a, nav button')).find((el) =>
        el.textContent?.includes('Menu'),
      ) as HTMLElement;
      navMenu.click();
    });

    // Main Menu switches from inline progress card to the compact Progress & history page link to avoid overflow
    expect(window.location.pathname).toBe('/');
    expect(container.querySelector('section[aria-label="Your progress"]')).toBeNull();
    const progressBtn = findButton('Progress & history');
    expect(progressBtn.textContent).toContain('High score 2450');

    // Clicking opens the dedicated /progress page
    await act(async () => {
      progressBtn.click();
    });
    expect(window.location.pathname).toBe('/progress');
    expect(container.textContent).toContain('Score & stats');
    expect(container.textContent).toContain('Previous runs (1)');
  });
});
