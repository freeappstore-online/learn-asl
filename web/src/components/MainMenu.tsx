import { Modal, useSetting, useTextSize } from '@freeappstore/sdk/ui';
import { Award, BookOpen, Camera, Flame, Hand, History, Play, RotateCcw, Trophy } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { TOTAL_LETTERS } from '../game';
import {
  formatDuration,
  getMasteredLetters,
  getNeedsPracticeLetters,
  readBestRun,
  readGameStats,
  readLetterStats,
  readRunHistory,
} from '../progress';
import { Button } from './Button';

const HIGH_FONT_SIZES = new Set(['lg', 'xl', 'xxl']);
const EXTRA_HIGH_FONT_SIZES = new Set(['xl', 'xxl']);

interface MainMenuProps {
  onNavigate: (href: string) => void;
  onStartAlphabet?: () => void;
  onPracticeLetter?: (letter: string) => void;
  onPracticeTricky?: () => void;
}

export function MainMenu({ onNavigate, onStartAlphabet, onPracticeLetter, onPracticeTricky }: MainMenuProps) {
  const [best] = useState(() => readBestRun());
  const [stats] = useState(() => readGameStats());
  const [history] = useState(() => readRunHistory());
  const [letterStats] = useState(() => readLetterStats());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [panelOverflows, setPanelOverflows] = useState(false);

  const [fontSize] = useSetting<string>('fontSize');
  const { size: textSize } = useTextSize();

  const menuRef = useRef<HTMLDivElement>(null);
  const progressCardRef = useRef<HTMLElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  const isHighFont = HIGH_FONT_SIZES.has(fontSize) || HIGH_FONT_SIZES.has(textSize);
  const isExtraHighFont = EXTRA_HIGH_FONT_SIZES.has(fontSize) || EXTRA_HIGH_FONT_SIZES.has(textSize);
  const useDedicatedProgressPage = isExtraHighFont || panelOverflows;

  const needsPractice = getNeedsPracticeLetters(letterStats);
  const mastered = getMasteredLetters(letterStats);

  // Detect whether the inline progress card or menu grid overflows at the current viewport / font size.
  useEffect(() => {
    if (isExtraHighFont) {
      setPanelOverflows(false);
      return;
    }

    const checkOverflow = () => {
      const menu = menuRef.current;
      const card = progressCardRef.current;
      const menuOverflow = menu ? menu.scrollHeight > menu.clientHeight + 2 : false;
      const cardOverflow = card ? card.scrollHeight > card.clientHeight + 2 : false;
      if (menuOverflow || cardOverflow) {
        setPanelOverflows(true);
      }
    };

    checkOverflow();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(checkOverflow) : null;
    if (ro) {
      if (menuRef.current) ro.observe(menuRef.current);
      if (progressCardRef.current) ro.observe(progressCardRef.current);
    }
    window.addEventListener('resize', checkOverflow);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [isExtraHighFont, fontSize, textSize]);

  // Reset measured overflow when viewport grows or font size shrinks back down.
  useEffect(() => {
    const onResize = () => {
      if (!isExtraHighFont) setPanelOverflows(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isExtraHighFont]);

  // If the History modal itself overflows when open, close it and navigate to the dedicated /progress page.
  useEffect(() => {
    if (!historyOpen) return;
    if (isHighFont) {
      setHistoryOpen(false);
      onNavigate('/progress');
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const body = modalBodyRef.current;
      const dialog = body?.closest('[role="dialog"]') as HTMLElement | null;
      const bodyOverflow = body ? body.scrollHeight > body.clientHeight + 2 : false;
      const dialogOverflow = dialog ? dialog.scrollHeight > dialog.clientHeight + 2 : false;
      if (bodyOverflow || dialogOverflow) {
        setHistoryOpen(false);
        onNavigate('/progress');
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [historyOpen, isHighFont, onNavigate]);

  const openHistory = () => {
    if (isHighFont || useDedicatedProgressPage) {
      onNavigate('/progress');
      return;
    }
    setHistoryOpen(true);
  };

  const progressSummaryParts: string[] = [];
  if (stats.highScore > 0) progressSummaryParts.push(`High score ${stats.highScore}`);
  if (best) progressSummaryParts.push(`Best ${formatDuration(best.ms)}`);
  progressSummaryParts.push(`${history.length} run${history.length === 1 ? '' : 's'}`);
  if (needsPractice.length > 0) progressSummaryParts.push(`${needsPractice.length} tricky`);
  const progressSummary = progressSummaryParts.join(' · ');

  return (
    <div
      ref={menuRef}
      className={
        useDedicatedProgressPage
          ? 'mx-auto flex h-full w-full max-w-2xl min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto p-3 sm:gap-4 sm:p-6'
          : 'mx-auto grid h-full w-full max-w-5xl min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] items-center gap-3 overflow-hidden p-3 sm:gap-5 sm:p-6 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:grid-rows-1'
      }
    >
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Learn ASL main menu
      </h1>

      <section className="flex min-h-0 flex-col items-center gap-3 text-center sm:gap-4 md:items-start md:text-left">
        <div className="flex items-center gap-3">
          <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent sm:size-16 sm:rounded-3xl" aria-hidden="true">
            <Hand size={34} strokeWidth={1.75} />
          </div>
          <p className="text-sm text-muted sm:text-base">
            Fingerspell the ASL alphabet from A to Z. Score points, track tricky letters, and learn at your own pace.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5">
          <MenuButton
            primary
            icon={<Play size={24} aria-hidden="true" />}
            title="Play"
            subtitle="Sign A–Z for score & best time"
            onClick={() => (onStartAlphabet ? onStartAlphabet() : onNavigate('/play'))}
          />
          {needsPractice.length > 0 && onPracticeTricky && (
            <MenuButton
              icon={<Flame size={24} className="text-warning" aria-hidden="true" />}
              title={`Practice tricky (${needsPractice.length})`}
              subtitle={`Focus on ${needsPractice.slice(0, 6).join(', ')}${needsPractice.length > 6 ? '…' : ''}`}
              onClick={onPracticeTricky}
            />
          )}
          <MenuButton
            icon={<BookOpen size={24} aria-hidden="true" />}
            title="How to sign"
            subtitle="Interactive A–Z alphabet guide"
            onClick={() => onNavigate('/guide')}
          />
          {useDedicatedProgressPage && (
            <MenuButton
              icon={<Trophy size={24} className="text-accent" aria-hidden="true" />}
              title="Progress & history"
              subtitle={progressSummary}
              onClick={() => onNavigate('/progress')}
            />
          )}
        </div>

        <p className="flex items-center gap-2 text-xs text-muted sm:text-sm">
          <Camera size={15} className="shrink-0" aria-hidden="true" />
          The camera picture stays on your device. Nothing is uploaded.
        </p>
      </section>

      {!useDedicatedProgressPage && (
        <section
          ref={progressCardRef}
          aria-label="Your progress"
          className="flex h-full max-h-full min-h-0 w-full flex-col justify-between gap-3 overflow-hidden rounded-[1.25rem] border border-line bg-panel p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-ink sm:text-lg">Your progress</h2>
            <button
              type="button"
              onClick={openHistory}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong bg-paper px-3 text-xs font-semibold text-ink transition-colors hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
            >
              <History size={15} aria-hidden="true" />
              <span>History ({history.length})</span>
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-2">
            <StatCard
              icon={<Award size={15} className="text-accent" aria-hidden="true" />}
              label="High score"
              value={stats.highScore > 0 ? `${stats.highScore}` : '—'}
            />
            <StatCard
              icon={<Trophy size={15} className="text-success" aria-hidden="true" />}
              label="Best time"
              value={best ? formatDuration(best.ms) : '—'}
            />
            <StatCard
              icon={<RotateCcw size={15} className="text-muted" aria-hidden="true" />}
              label="Retries"
              value={`${stats.totalRetries}`}
            />
            <StatCard
              icon={<Hand size={15} className="text-accent" aria-hidden="true" />}
              label="Mastered"
              value={`${mastered.length} / ${TOTAL_LETTERS}`}
            />
          </dl>

          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Needs practice</h3>
            {needsPractice.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {needsPractice.slice(0, 12).map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => (onPracticeLetter ? onPracticeLetter(letter) : onNavigate('/play'))}
                    aria-label={`Practice tricky letter ${letter}`}
                    className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-warning/50 bg-warning-soft font-heading text-sm font-bold text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {letter}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted sm:text-sm">
                Skipped or tricky letters appear here automatically as you play so you can jump back to them anytime.
              </p>
            )}
          </div>
        </section>
      )}

      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Game history">
        <div ref={modalBodyRef} className="flex max-h-[60dvh] flex-col gap-3 overflow-hidden">
          {history.length === 0 ? (
            <p className="text-sm text-muted">No completed games yet. Finish a run to see your scores and history here.</p>
          ) : (
            <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
              {history.slice(0, 6).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2.5 text-sm"
                >
                  <div className="flex flex-col">
                    <span className="font-semibold text-ink">
                      {item.score} pts · {item.lettersCompleted} letters
                    </span>
                    <span className="text-xs text-muted">
                      {new Date(item.date).toLocaleDateString()} · {formatDuration(item.ms)}
                      {item.retries > 0 ? ` · ${item.retries} retries` : ''}
                      {item.skipped.length > 0 ? ` · ${item.skipped.length} skipped` : ''}
                    </span>
                  </div>
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold capitalize text-accent-deep">
                    {item.mode}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setHistoryOpen(false);
              onNavigate('/progress');
            }}
          >
            <Trophy size={16} aria-hidden="true" /> Open full progress page
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-paper p-2.5 sm:p-3">
      <dt className="flex items-center gap-1 text-xs text-muted">
        {icon}
        <span>{label}</span>
      </dt>
      <dd className="font-heading text-lg font-bold text-ink sm:text-xl">{value}</dd>
    </div>
  );
}

function MenuButton({
  primary,
  icon,
  title,
  subtitle,
  onClick,
}: {
  primary?: boolean;
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  const tone = primary
    ? 'bg-accent text-paper hover:bg-accent-hover border-transparent'
    : 'bg-panel text-ink hover:bg-paper-deep border-line';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-16 w-full touch-manipulation items-center gap-3.5 rounded-[1.25rem] border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-18 sm:px-5 ${tone}`}
    >
      {icon}
      <span className="flex flex-col">
        <span className="text-lg font-bold sm:text-xl">{title}</span>
        <span className={primary ? 'text-xs opacity-90 sm:text-sm' : 'text-xs text-muted sm:text-sm'}>{subtitle}</span>
      </span>
    </button>
  );
}
