import { Check, ChevronLeft, ChevronRight, Flame, MoveRight, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DATASET_CREDIT, SIGN_CREDIT, SIGNS, type SignInfo } from '../asl/signs';
import { getMasteredLetters, getNeedsPracticeLetters, readLetterStats } from '../progress';
import { Button } from './Button';
import { SignImage } from './SignImage';

interface GuideScreenProps {
  onPracticeLetter?: (letter: string) => void;
}

export function GuideScreen({ onPracticeLetter }: GuideScreenProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [stats] = useState(() => readLetterStats());

  const selected = SIGNS[selectedIndex] ?? SIGNS[0];
  const needsPractice = getNeedsPracticeLetters(stats);
  const mastered = getMasteredLetters(stats);
  const needsPracticeSet = new Set(needsPractice);
  const masteredSet = new Set(mastered);

  const prev = () => setSelectedIndex((i) => (i - 1 + SIGNS.length) % SIGNS.length);
  const next = () => setSelectedIndex((i) => (i + 1) % SIGNS.length);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + SIGNS.length) % SIGNS.length);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % SIGNS.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const letterStat = stats[selected.letter];
  const isTricky = needsPracticeSet.has(selected.letter);
  const isMastered = masteredSet.has(selected.letter);

  const jumpToTricky = () => {
    if (needsPractice.length === 0) return;
    const nextLetter = needsPractice.find((l) => l !== selected.letter) ?? needsPractice[0];
    const idx = SIGNS.findIndex((s) => s.letter === nextLetter);
    if (idx >= 0) setSelectedIndex(idx);
  };

  return (
    <div className="mx-auto grid h-full w-full max-w-6xl min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-2 overflow-hidden p-2 sm:gap-3 sm:p-3">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        How to sign the ASL alphabet
      </h1>

      <section
        aria-label={`Sign guide for letter ${selected.letter}`}
        className="grid h-full min-h-0 w-full grid-rows-[minmax(0,1fr)_auto] items-center gap-3 overflow-hidden rounded-[1.25rem] border border-line bg-panel p-3 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:grid-rows-1 md:gap-6"
      >
        <div className="flex h-full min-h-0 w-full items-center justify-center overflow-hidden">
          <SignImage sign={selected} className="h-full max-h-64 w-full max-w-xs sm:max-h-80 md:max-h-full md:max-w-sm" />
        </div>

        <div className="flex min-h-0 flex-col justify-center gap-2 overflow-y-auto sm:gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-4xl font-extrabold leading-none text-ink sm:text-6xl">
              {selected.letter}
            </span>
            {selected.motion && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-deep">
                <MoveRight size={14} aria-hidden="true" /> moves
              </span>
            )}
            {isTricky && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-ink">
                <Flame size={13} className="text-warning" aria-hidden="true" /> Needs practice
              </span>
            )}
            {isMastered && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                <Check size={13} aria-hidden="true" /> Mastered
              </span>
            )}
          </div>

          <p className="text-sm text-ink sm:text-base">{selected.tip}</p>

          {selected.motion && (
            <p className="flex gap-2 rounded-xl bg-accent-soft p-2.5 text-xs text-accent-deep sm:p-3 sm:text-sm">
              <MoveRight size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{selected.motion}</span>
            </p>
          )}

          {letterStat && (
            <p className="text-xs text-muted">
              Practised {letterStat.attempts}× · Signed {letterStat.successes}×
              {letterStat.skips > 0 ? ` · Skipped ${letterStat.skips}×` : ''}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="secondary" onClick={prev} aria-label="Previous letter" className="min-h-11 px-3">
              <ChevronLeft size={18} aria-hidden="true" />
              <span className="hidden sm:inline">Prev</span>
            </Button>
            {onPracticeLetter && (
              <Button onClick={() => onPracticeLetter(selected.letter)} className="min-h-11 flex-1 px-4 text-sm sm:text-base">
                <Play size={16} aria-hidden="true" /> Practice {selected.letter}
              </Button>
            )}
            <Button variant="secondary" onClick={next} aria-label="Next letter" className="min-h-11 px-3">
              <span className="hidden sm:inline">Next</span>
              <ChevronRight size={18} aria-hidden="true" />
            </Button>
          </div>

          <footer className="hidden flex-wrap gap-x-3 gap-y-0.5 pt-1 text-[11px] text-muted sm:flex">
            <a className="underline hover:text-ink" href={SIGN_CREDIT.url} target="_blank" rel="noreferrer">
              {SIGN_CREDIT.text}
            </a>
            <a className="underline hover:text-ink" href={DATASET_CREDIT.url} target="_blank" rel="noreferrer">
              {DATASET_CREDIT.text}
            </a>
          </footer>
        </div>
      </section>

      <section
        aria-label="Alphabet tray"
        className="flex min-h-0 flex-col gap-1.5 rounded-[1.25rem] border border-line bg-panel px-2.5 py-2 sm:gap-2 sm:p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-xs font-bold text-ink sm:text-sm">Alphabet tray</h2>
            <span className="text-xs text-muted">Tap a letter to view its handshape</span>
          </div>
          {needsPractice.length > 0 && (
            <button
              type="button"
              onClick={jumpToTricky}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-warning/50 bg-warning-soft px-2.5 text-xs font-semibold text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-10 sm:px-3"
            >
              <Flame size={14} className="text-warning" aria-hidden="true" />
              <span>Needs practice ({needsPractice.length})</span>
            </button>
          )}
        </div>

        <ul className="grid grid-cols-9 gap-1 sm:grid-cols-13 sm:gap-1.5" aria-label="ASL alphabet">
          {SIGNS.map((sign, idx) => {
            const isCurrent = idx === selectedIndex;
            const tricky = needsPracticeSet.has(sign.letter);
            const done = masteredSet.has(sign.letter);

            const tone = isCurrent
              ? 'border-accent bg-accent text-paper shadow-sm'
              : tricky
                ? 'border-warning/50 bg-warning-soft text-ink hover:border-warning'
                : done
                  ? 'border-success/40 bg-success-soft text-success hover:border-success'
                  : 'border-line bg-paper text-ink hover:border-line-strong hover:bg-paper-deep';

            return (
              <li key={sign.letter}>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`Letter ${sign.letter}: ${sign.tip}${sign.motion ? ' Has a movement.' : ''}`}
                  className={`relative flex min-h-9 w-full touch-manipulation items-center justify-center rounded-lg border font-heading text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-10 sm:rounded-xl sm:text-base ${tone}`}
                >
                  <span>{sign.letter}</span>
                  {done && !isCurrent && (
                    <Check size={10} strokeWidth={3} className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1" aria-hidden="true" />
                  )}
                  {tricky && !isCurrent && (
                    <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-warning" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function SignDetail({ sign }: { sign: SignInfo }) {
  return (
    <div className="flex flex-col gap-3">
      <SignImage sign={sign} className="mx-auto h-52 w-full max-w-xs sm:h-64" />
      <p className="text-ink">{sign.tip}</p>
      {sign.motion && (
        <p className="flex gap-2 rounded-xl bg-accent-soft p-3 text-sm text-accent-deep">
          <MoveRight size={18} className="shrink-0" aria-hidden="true" />
          <span>{sign.motion}</span>
        </p>
      )}
    </div>
  );
}
