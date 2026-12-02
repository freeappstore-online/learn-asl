import { initApp } from '@freeappstore/sdk';
import { type NavItem, type SettingDefinition, Shell, Spinner } from '@freeappstore/sdk/ui';
import { BookOpen, Home, Play } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { GuideScreen } from './components/GuideScreen';
import { MainMenu } from './components/MainMenu';
import { initialRunState, type RunState } from './game';

export const fas = initApp({ appId: 'learn-asl' });

const PlayScreen = lazy(() => import('./components/PlayScreen').then((m) => ({ default: m.PlayScreen })));

const HEADER_SLOT_ID = 'asl-header-actions';

const NAV: NavItem[] = [
  { label: 'Menu', href: '/', title: 'Learn ASL', icon: <Home size={20} aria-hidden="true" /> },
  { label: 'Practice', href: '/play', title: 'Practice — Learn ASL', icon: <Play size={20} aria-hidden="true" /> },
  { label: 'Guide', href: '/guide', title: 'How to sign — Learn ASL', icon: <BookOpen size={20} aria-hidden="true" /> },
];

const SETTINGS: SettingDefinition[] = [
  {
    key: 'mirror',
    label: 'Mirror camera',
    description: 'Flip the camera preview horizontally like a mirror.',
    type: 'toggle',
    default: true,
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
    key: 'overlay',
    label: 'Show landmark overlay',
    description: 'Draw the 21 MediaPipe hand landmarks over your hand.',
    type: 'toggle',
    default: true,
  },
];

const ABOUT =
  'Learn ASL helps you practise American Sign Language fingerspelling from A to Z on your device using OpenCV, MediaPipe, and a classifier trained on the sid220/asl-now-fingerspelling dataset (MIT). Hand illustrations: Wikimedia Commons "Sign language A–Z" (public domain). Free and private on https://freeappstore.online.';

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [run, setRun] = useState<RunState>(initialRunState);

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

  const wide = path === '/play' || path === '/guide';

  return (
    <Shell
      app={fas}
      appName="Learn ASL"
      nav={NAV}
      onNavigate={navigate}
      settings={SETTINGS}
      headerActions={<span id={HEADER_SLOT_ID} className="flex items-center gap-1" />}
      about={ABOUT}
    >
      <div className={`mx-auto w-full p-4 sm:p-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
        {path === '/play' ? (
          <Suspense
            fallback={
              <div className="flex min-h-64 items-center justify-center">
                <Spinner size={32} />
              </div>
            }
          >
            <PlayScreen run={run} onRunChange={setRun} onExit={exitPlay} headerSlotId={HEADER_SLOT_ID} />
          </Suspense>
        ) : path === '/guide' ? (
          <GuideScreen />
        ) : (
          <MainMenu onNavigate={navigate} />
        )}
      </div>
    </Shell>
  );
}
