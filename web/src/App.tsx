import { initApp } from '@freeappstore/sdk';
import { type NavItem, type SettingDefinition, Shell, Spinner, useSetting, useTextSize } from '@freeappstore/sdk/ui';
import { BookOpen, Home, Play, Trophy } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LETTERS } from './asl/features';
import { GuideScreen } from './components/GuideScreen';
import { MainMenu } from './components/MainMenu';
import { ProgressScreen } from './components/ProgressScreen';
import { initialRunState, type RunState } from './game';
import { getNeedsPracticeLetters, readLetterStats } from './progress';

export const fas = initApp({ appId: 'learn-asl' });

const PlayScreen = lazy(() => import('./components/PlayScreen').then((m) => ({ default: m.PlayScreen })));

const HEADER_SLOT_ID = 'asl-header-actions';

const NAV: NavItem[] = [
  { label: 'Menu', href: '/', title: 'Learn ASL', icon: <Home size={20} aria-hidden="true" /> },
  { label: 'Practice', href: '/play', title: 'Practice — Learn ASL', icon: <Play size={20} aria-hidden="true" /> },
  { label: 'Guide', href: '/guide', title: 'How to sign — Learn ASL', icon: <BookOpen size={20} aria-hidden="true" /> },
  { label: 'Progress', href: '/progress', title: 'Progress — Learn ASL', icon: <Trophy size={20} aria-hidden="true" /> },
];

const SETTINGS: SettingDefinition[] = [
  {
    key: 'ageProfile',
    label: 'Learner profile',
    description: 'Tailor pacing, feedback tone, and visual comfort for kids, everyday learners, or seniors.',
    type: 'select',
    default: 'standard',
    options: [
      { value: 'kids', label: 'Kids & Beginners' },
      { value: 'standard', label: 'Standard' },
      { value: 'senior', label: 'Easy-Read' },
    ],
  },
  {
    key: 'fontSize',
    label: 'Font size',
    description: 'Resize text across the app for comfortable reading at any age.',
    type: 'select',
    default: 'default',
    options: [
      { value: 'sm', label: 'Small' },
      { value: 'default', label: 'Medium' },
      { value: 'lg', label: 'Large' },
      { value: 'xl', label: 'Extra large' },
    ],
  },
  {
    key: 'difficulty',
    label: 'Confidence threshold',
    description: 'How sure the sign checker needs to be before accepting a letter.',
    type: 'select',
    default: 'normal',
    options: [
      { value: 'easy', label: 'Easy (60%)' },
      { value: 'normal', label: 'Normal (75%)' },
      { value: 'strict', label: 'Strict (90%)' },
    ],
  },
  {
    key: 'holdSpeed',
    label: 'Hold pace',
    description: 'How long to hold each sign before it locks in.',
    type: 'select',
    default: 'normal',
    options: [
      { value: 'fast', label: 'Quick (0.6s)' },
      { value: 'normal', label: 'Standard (1.0s)' },
      { value: 'relaxed', label: 'Steady (1.4s)' },
    ],
  },
  {
    key: 'sound',
    label: 'Celebration sounds',
    description: 'Play a gentle chime when you sign a letter or finish a game.',
    type: 'toggle',
    default: true,
  },
  {
    key: 'highContrast',
    label: 'High contrast',
    description: 'Use stronger borders and text contrast for easier reading.',
    type: 'toggle',
    default: false,
  },
  {
    key: 'mirror',
    label: 'Mirror camera',
    description: 'Flip the camera preview horizontally like a mirror.',
    type: 'toggle',
    default: true,
  },
  {
    key: 'overlay',
    label: 'Show landmark overlay',
    description: 'Draw the 21 signs over your hand.',
    type: 'toggle',
    default: true,
  },
];

const ABOUT =
  'Learn ASL helps you practise American Sign Language fingerspelling from A to Z on your device using OpenCV, MediaPipe, and a classifier trained on the sid220/asl-now-fingerspelling dataset (MIT). Hand illustrations: Wikimedia Commons "Sign language A–Z" (public domain). Free and private on https://freeappstore.online.';

function AppPreferencesSync({ path }: { path: string }) {
  const [ageProfile] = useSetting<string>('ageProfile');
  const [fontSize] = useSetting<string>('fontSize');
  const [highContrast] = useSetting<boolean>('highContrast');
  const { setSize } = useTextSize();
  const prevFontRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.profile = ageProfile || 'standard';
    if (highContrast) root.dataset.contrast = 'high';
    else delete root.dataset.contrast;
  }, [ageProfile, highContrast]);

  useEffect(() => {
    // Only push fontSize into SDK textSize when it actually changes or is non-default on mount.
    if (prevFontRef.current === null) {
      prevFontRef.current = fontSize;
      if (fontSize && fontSize !== 'default') {
        setSize(fontSize as 'sm' | 'default' | 'lg' | 'xl');
      }
      return;
    }
    if (prevFontRef.current !== fontSize) {
      prevFontRef.current = fontSize;
      setSize((fontSize || 'default') as 'sm' | 'default' | 'lg' | 'xl');
    }
  }, [fontSize, setSize]);

  useEffect(() => {
    const root = document.documentElement;
    const lock = path !== '/settings' && path !== '/progress';
    root.dataset.viewportLock = lock ? 'true' : 'false';
    return () => {
      delete root.dataset.viewportLock;
    };
  }, [path]);

  return null;
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [run, setRun] = useState<RunState>(() => initialRunState());

  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const navigate = useCallback((href: string) => {
    window.history.pushState(null, '', href);
    setPath(window.location.pathname);
  }, []);

  const exitPlay = useCallback(() => navigate('/'), [navigate]);

  const startLetterPractice = useCallback(
    (letter: string) => {
      const idx = LETTERS.indexOf(letter);
      if (idx >= 0) {
        setRun(initialRunState({ index: idx, jumped: true, mode: 'practice' }));
      }
      navigate('/play');
    },
    [navigate],
  );

  const startTrickyPractice = useCallback(() => {
    const tricky = getNeedsPracticeLetters(readLetterStats());
    const queue = tricky.map((l) => LETTERS.indexOf(l)).filter((i) => i >= 0);
    if (queue.length > 0) {
      setRun(initialRunState({ index: queue[0], jumped: true, mode: 'tricky', queue }));
    } else {
      setRun(initialRunState());
    }
    navigate('/play');
  }, [navigate]);

  const startAlphabetGame = useCallback(() => {
    setRun(initialRunState());
    navigate('/play');
  }, [navigate]);

  return (
    <Shell
      app={fas}
      appName="Learn ASL"
      nav={NAV}
      onNavigate={navigate}
      settings={SETTINGS}
      headerActions={
        <>
          <AppPreferencesSync path={path} />
          <span id={HEADER_SLOT_ID} className="flex items-center gap-1" />
        </>
      }
      about={ABOUT}
    >
      <div
        className={
          path === '/progress'
            ? 'flex w-full flex-1 flex-col'
            : 'flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden'
        }
      >
        {path === '/play' ? (
          <Suspense
            fallback={
              <div className="flex h-full min-h-0 flex-1 items-center justify-center">
                <Spinner size={32} />
              </div>
            }
          >
            <PlayScreen run={run} onRunChange={setRun} onExit={exitPlay} headerSlotId={HEADER_SLOT_ID} />
          </Suspense>
        ) : path === '/guide' ? (
          <GuideScreen onPracticeLetter={startLetterPractice} />
        ) : path === '/progress' ? (
          <ProgressScreen
            headerSlotId={HEADER_SLOT_ID}
            onBack={exitPlay}
            onStartAlphabet={startAlphabetGame}
            onPracticeLetter={startLetterPractice}
            onPracticeTricky={startTrickyPractice}
          />
        ) : (
          <MainMenu
            onNavigate={navigate}
            onStartAlphabet={startAlphabetGame}
            onPracticeLetter={startLetterPractice}
            onPracticeTricky={startTrickyPractice}
          />
        )}
      </div>
    </Shell>
  );
}
