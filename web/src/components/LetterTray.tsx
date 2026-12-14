import { Check, Flame, Shuffle } from 'lucide-react';
import { LETTERS } from '../asl/features';

interface LetterTrayProps {
  currentIndex: number;
  completed: readonly string[];
  skipped: readonly string[];
  needsPractice?: readonly string[];
  disabled?: boolean;
  onSelect: (index: number) => void;
  onRandom: () => void;
  onPickTricky?: () => void;
}

export function LetterTray({
  currentIndex,
  completed,
  skipped,
  needsPractice = [],
  disabled = false,
  onSelect,
  onRandom,
  onPickTricky,
}: LetterTrayProps) {
  const completedSet = new Set(completed);
  const skippedSet = new Set(skipped);
  const trickySet = new Set(needsPractice);

  return (
    <section
      aria-label="Letter tray"
      className="flex min-h-0 flex-col gap-1.5 rounded-[1.25rem] border border-line bg-panel px-2.5 py-2 sm:gap-2 sm:p-3 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-2">
          <h2 className="font-heading text-xs font-bold text-ink sm:text-sm">Letter tray</h2>
          <span className="hidden text-xs text-muted sm:inline">Tap any letter to jump right in</span>
        </div>
        <div className="flex items-center gap-1.5">
          {needsPractice.length > 0 && onPickTricky && (
            <button
              type="button"
              disabled={disabled}
              onClick={onPickTricky}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-warning/50 bg-warning-soft px-2.5 text-xs font-semibold text-ink transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:px-3"
            >
              <Flame size={14} className="text-warning" aria-hidden="true" />
              <span>Tricky ({needsPractice.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={onRandom}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line-strong bg-paper px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:px-3"
          >
            <Shuffle size={14} aria-hidden="true" />
            <span>Random letter</span>
          </button>
        </div>
      </div>

      <div
        role="group"
        aria-label="Choose a letter to practice"
        className="grid grid-cols-9 gap-1 sm:grid-cols-13 sm:gap-1.5"
      >
        {LETTERS.map((letter, idx) => {
          const isCurrent = idx === currentIndex;
          const isCompleted = completedSet.has(letter);
          const isSkipped = !isCompleted && skippedSet.has(letter);
          const isTricky = !isCompleted && trickySet.has(letter);

          const tone = isCurrent
            ? 'border-accent bg-accent text-paper shadow-sm'
            : isCompleted
              ? 'border-success/40 bg-success-soft text-success hover:border-success'
              : isSkipped || isTricky
                ? 'border-warning/50 bg-warning-soft text-ink hover:border-warning'
                : 'border-line bg-paper text-ink hover:border-line-strong hover:bg-paper-deep';

          const notes: string[] = [];
          if (isCurrent) notes.push('current');
          if (isCompleted) notes.push('completed');
          else if (isSkipped) notes.push('skipped');
          else if (isTricky) notes.push('needs practice');
          const statusNote = notes.length > 0 ? ` (${notes.join(', ')})` : '';

          return (
            <button
              key={letter}
              type="button"
              disabled={disabled}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={`Practice letter ${letter}${statusNote}`}
              onClick={() => onSelect(idx)}
              className={`relative flex min-h-9 touch-manipulation items-center justify-center rounded-lg border font-heading text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:rounded-xl sm:text-base ${tone}`}
            >
              <span>{letter}</span>
              {isCompleted && !isCurrent && (
                <Check size={10} strokeWidth={3} className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1" aria-hidden="true" />
              )}
              {isTricky && !isCurrent && !isCompleted && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 size-1.5 rounded-full bg-warning"
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
