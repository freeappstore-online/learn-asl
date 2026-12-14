import { ArrowLeft, Award, Check, Flame, Hand, History, Play, RotateCcw, Star, Trophy } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LETTERS } from '../asl/features';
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
import { Button, IconButton } from './Button';

type MobileTab = 'runs' | 'tricky' | 'alphabet';

interface ProgressScreenProps {
  headerSlotId: string;
  onBack: () => void;
  onStartAlphabet: () => void;
  onPracticeLetter: (letter: string) => void;
  onPracticeTricky: () => void;
}

export function ProgressScreen({
  headerSlotId,
  onBack,
  onStartAlphabet,
  onPracticeLetter,
  onPracticeTricky,
}: ProgressScreenProps) {
  const [best] = useState(() => readBestRun());
  const [stats] = useState(() => readGameStats());
  const [history] = useState(() => readRunHistory());
  const [letterStats] = useState(() => readLetterStats());
  const [activeTab, setActiveTab] = useState<MobileTab>('runs');
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => setSlot(document.getElementById(headerSlotId)), [headerSlotId]);

  const needsPractice = getNeedsPracticeLetters(letterStats);
  const mastered = getMasteredLetters(letterStats);
  const needsPracticeSet = new Set(needsPractice);
  const masteredSet = new Set(mastered);

  const headerControls = slot
    ? createPortal(
        <IconButton label="Back to main menu" onClick={onBack}>
          <ArrowLeft size={20} aria-hidden="true" />
        </IconButton>,
        slot,
      )
    : null;

  return (
    <div className="mx-auto grid h-full w-full max-w-6xl min-h-0 flex-1 grid-rows-[auto_auto_minmax(0,1fr)] gap-2 overflow-hidden p-2 sm:gap-3 sm:p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-rows-[auto_minmax(0,1fr)_auto]">
      {headerControls}
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Progress, scores, and history
      </h1>

      {/* Row 1: Compact Score & Stats Summary */}
      <section
        aria-label="Score summary"
        className="flex min-h-0 flex-col gap-2 rounded-[1.25rem] border border-line bg-panel p-2.5 sm:p-3.5 lg:col-span-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-sm font-bold text-ink sm:text-base">Score & stats</h2>
          <div className="flex items-center gap-1.5">
            {needsPractice.length > 0 && (
              <Button variant="secondary" onClick={onPracticeTricky} className="min-h-9 px-3 text-xs sm:min-h-10 sm:text-sm">
                <Flame size={14} className="text-warning" aria-hidden="true" /> Practice tricky
              </Button>
            )}
            <Button onClick={onStartAlphabet} className="min-h-9 px-3 text-xs sm:min-h-10 sm:text-sm">
              <Play size={14} aria-hidden="true" /> Play A–Z
            </Button>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 sm:gap-2">
          <StatTile icon={<Award size={14} className="text-accent" aria-hidden="true" />} label="High score" value={stats.highScore > 0 ? `${stats.highScore}` : '—'} />
          <StatTile icon={<Trophy size={14} className="text-success" aria-hidden="true" />} label="Best time" value={best ? formatDuration(best.ms) : '—'} />
          <StatTile icon={<Star size={14} className="text-warning" aria-hidden="true" />} label="Streak" value={`${stats.bestStreak}`} />
          <StatTile icon={<History size={14} className="text-muted" aria-hidden="true" />} label="Games" value={`${stats.totalGames}`} />
          <StatTile icon={<RotateCcw size={14} className="text-muted" aria-hidden="true" />} label="Retries" value={`${stats.totalRetries}`} />
          <StatTile icon={<Hand size={14} className="text-accent" aria-hidden="true" />} label="Mastered" value={`${mastered.length}/${TOTAL_LETTERS}`} />
        </dl>
      </section>

      {/* Mobile / Tablet Section Switcher (< lg) so only one flexible panel fills remaining 100vh height */}
      <div
        role="tablist"
        aria-label="Progress sections"
        className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-panel p-1 lg:hidden"
      >
        <TabButton active={activeTab === 'runs'} onClick={() => setActiveTab('runs')}>
          Runs ({history.length})
        </TabButton>
        <TabButton active={activeTab === 'tricky'} onClick={() => setActiveTab('tricky')}>
          Tricky ({needsPractice.length})
        </TabButton>
        <TabButton active={activeTab === 'alphabet'} onClick={() => setActiveTab('alphabet')}>
          Alphabet
        </TabButton>
      </div>

      {/* Needs Practice Panel (Desktop Row 2 Col 1; Mobile active tab) */}
      <section
        aria-label="Letters that need practice"
        className={`${activeTab === 'tricky' ? 'flex' : 'hidden'} h-full min-h-0 flex-col gap-2 overflow-hidden rounded-[1.25rem] border border-line bg-panel p-3 sm:p-4 lg:flex`}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Flame size={16} className="text-warning" aria-hidden="true" />
            <h2 className="font-heading text-sm font-bold text-ink sm:text-base">
              Needs practice ({needsPractice.length})
            </h2>
          </div>
          {needsPractice.length > 0 && (
            <button
              type="button"
              onClick={onPracticeTricky}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-warning/50 bg-warning-soft px-2.5 text-xs font-semibold text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Play size={12} aria-hidden="true" /> Practice all
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          {needsPractice.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {needsPractice.map((letter) => {
                const s = letterStats[letter];
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => onPracticeLetter(letter)}
                    aria-label={`Practice tricky letter ${letter}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-warning/50 bg-warning-soft px-3 py-1.5 text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="font-heading text-base font-bold">{letter}</span>
                    {s && (
                      <span className="text-xs text-muted">
                        {s.skips > 0 ? `${s.skips} skip${s.skips === 1 ? '' : 's'}` : `${s.hints} hint${s.hints === 1 ? '' : 's'}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted sm:text-sm">
              No letters are flagged right now. Skipped, hinted, or slow letters appear here automatically as you play.
            </p>
          )}
        </div>
      </section>

      {/* Previous Runs / History Panel (Desktop Row 2 Col 2; Mobile active tab) */}
      <section
        aria-label="Previous runs"
        className={`${activeTab === 'runs' ? 'flex' : 'hidden'} h-full min-h-0 flex-col gap-2 overflow-hidden rounded-[1.25rem] border border-line bg-panel p-3 sm:p-4 lg:flex`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h2 className="font-heading text-sm font-bold text-ink sm:text-base">Previous runs ({history.length})</h2>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          {history.length === 0 ? (
            <p className="text-xs text-muted sm:text-sm">
              No completed runs yet. Finish a game to save your score, time, and retries here.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper px-3 py-2"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-semibold text-ink">
                      {item.score} pts · {item.lettersCompleted} letter{item.lettersCompleted === 1 ? '' : 's'}
                    </span>
                    <span className="text-xs text-muted">
                      {new Date(item.date).toLocaleDateString()} · Time {formatDuration(item.ms)}
                      {item.retries > 0 ? ` · ${item.retries} retr${item.retries === 1 ? 'y' : 'ies'}` : ''}
                      {item.hints > 0 ? ` · ${item.hints} hint${item.hints === 1 ? '' : 's'}` : ''}
                      {item.skipped.length > 0 ? ` · Skipped: ${item.skipped.join(', ')}` : ''}
                    </span>
                  </div>
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold capitalize text-accent-deep">
                    {item.mode}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Alphabet Mastery Tray (Desktop Row 3 full-width; Mobile active tab) */}
      <section
        aria-label="Alphabet progress"
        className={`${activeTab === 'alphabet' ? 'flex' : 'hidden'} h-full min-h-0 flex-col gap-2 overflow-hidden rounded-[1.25rem] border border-line bg-panel p-2.5 sm:p-3 lg:col-span-2 lg:flex lg:h-auto`}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-xs font-bold text-ink sm:text-sm">Alphabet mastery</h2>
          <span className="text-xs text-muted">Tap any letter to practice it</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-visible">
          <div className="grid grid-cols-6 gap-1 sm:grid-cols-9 sm:gap-1.5 lg:grid-cols-13">
            {LETTERS.map((letter) => {
              const isTricky = needsPracticeSet.has(letter);
              const isMastered = masteredSet.has(letter);
              const tone = isMastered
                ? 'border-success/40 bg-success-soft text-success hover:border-success'
                : isTricky
                  ? 'border-warning/50 bg-warning-soft text-ink hover:border-warning'
                  : 'border-line bg-paper text-ink hover:border-line-strong hover:bg-paper-deep';
              const status = isMastered ? 'mastered' : isTricky ? 'needs practice' : 'not yet practiced';
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => onPracticeLetter(letter)}
                  aria-label={`Practice letter ${letter} (${status})`}
                  className={`relative flex min-h-10 touch-manipulation items-center justify-center rounded-lg border font-heading text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:rounded-xl sm:text-base ${tone}`}
                >
                  <span>{letter}</span>
                  {isMastered && <Check size={10} strokeWidth={3} className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1" aria-hidden="true" />}
                  {isTricky && !isMastered && <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-warning" />}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm ${
        active ? 'bg-accent text-paper shadow-sm' : 'bg-transparent text-muted hover:bg-paper-deep hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function StatTile({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl border border-line bg-paper px-2.5 py-1.5 sm:p-2.5">
      <dt className="flex items-center gap-1 truncate text-[11px] text-muted sm:text-xs">
        <span className="shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </dt>
      <dd className="truncate font-heading text-base font-bold text-ink sm:text-lg">{value}</dd>
    </div>
  );
}
