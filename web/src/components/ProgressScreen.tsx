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
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:gap-5 sm:p-6">
      {headerControls}
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Progress, scores, and history
      </h1>

      <section aria-label="Score summary" className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-bold text-ink">Score & stats</h2>
          <Button onClick={onStartAlphabet} className="min-h-11 px-4 text-sm">
            <Play size={16} aria-hidden="true" /> Play A–Z
          </Button>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <StatTile icon={<Award size={16} className="text-accent" aria-hidden="true" />} label="High score" value={stats.highScore > 0 ? `${stats.highScore}` : '—'} />
          <StatTile icon={<Trophy size={16} className="text-success" aria-hidden="true" />} label="Best time" value={best ? formatDuration(best.ms) : '—'} />
          <StatTile icon={<Star size={16} className="text-warning" aria-hidden="true" />} label="Best streak" value={`${stats.bestStreak}`} />
          <StatTile icon={<History size={16} className="text-muted" aria-hidden="true" />} label="Games finished" value={`${stats.totalGames}`} />
          <StatTile icon={<RotateCcw size={16} className="text-muted" aria-hidden="true" />} label="Retries" value={`${stats.totalRetries}`} />
          <StatTile icon={<Hand size={16} className="text-accent" aria-hidden="true" />} label="Mastered" value={`${mastered.length} / ${TOTAL_LETTERS}`} />
        </dl>
      </section>

      <section aria-label="Letters that need practice" className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame size={18} className="text-warning" aria-hidden="true" />
            <h2 className="font-heading text-lg font-bold text-ink">Needs practice ({needsPractice.length})</h2>
          </div>
          {needsPractice.length > 0 && (
            <Button variant="secondary" onClick={onPracticeTricky} className="min-h-11 px-4 text-sm">
              <Play size={16} aria-hidden="true" /> Practice tricky letters
            </Button>
          )}
        </div>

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
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-warning/50 bg-warning-soft px-3.5 py-2 text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="font-heading text-lg font-bold">{letter}</span>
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
          <p className="text-sm text-muted">
            No letters are flagged right now. Skipped, hinted, or slow letters will appear here automatically as you play.
          </p>
        )}
      </section>

      <section aria-label="Previous runs" className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-bold text-ink">Previous runs ({history.length})</h2>
        </div>

        {history.length === 0 ? (
          <p className="text-sm text-muted">No completed runs yet. Finish a game to save your score, time, and retries here.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper p-3.5"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-ink">
                    {item.score} pts · {item.lettersCompleted} letter{item.lettersCompleted === 1 ? '' : 's'}
                  </span>
                  <span className="text-xs text-muted">
                    {new Date(item.date).toLocaleDateString()} · Time {formatDuration(item.ms)}
                    {item.retries > 0 ? ` · ${item.retries} retr${item.retries === 1 ? 'y' : 'ies'}` : ''}
                    {item.hints > 0 ? ` · ${item.hints} hint${item.hints === 1 ? '' : 's'}` : ''}
                    {item.skipped.length > 0 ? ` · Skipped: ${item.skipped.join(', ')}` : ''}
                  </span>
                </div>
                <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold capitalize text-accent-deep">
                  {item.mode}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Alphabet progress" className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-bold text-ink">Alphabet mastery</h2>
          <span className="text-xs text-muted">Tap any letter to practice it</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9 md:grid-cols-13">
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
                className={`relative flex min-h-11 items-center justify-center rounded-xl border font-heading text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${tone}`}
              >
                <span>{letter}</span>
                {isMastered && <Check size={11} strokeWidth={3} className="absolute top-1 right-1" aria-hidden="true" />}
                {isTricky && !isMastered && <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-warning" />}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function StatTile({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper p-3">
      <dt className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        <span>{label}</span>
      </dt>
      <dd className="font-heading text-xl font-bold text-ink">{value}</dd>
    </div>
  );
}
