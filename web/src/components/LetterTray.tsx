import { Check, Shuffle } from 'lucide-react';
import { LETTERS } from '../asl/features';
import { Button } from './Button';

interface LetterTrayProps {
  currentIndex: number;
  completed: readonly string[];
  skipped: readonly string[];
  disabled?: boolean;
  onSelect: (index: number) => void;
  onRandom: () => void;
}

export function LetterTray({ currentIndex, completed, skipped, disabled = false, onSelect, onRandom }: LetterTrayProps) {
  const completedSet = new Set(completed);
  const skippedSet = new Set(skipped);

  return (
    <section
      aria-label="Letter tray"
      className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <h2 className="font-heading text-base font-bold text-ink">Letter tray</h2>
          <p className="text-xs text-muted">Pick any letter to practice right away, or jump to a random one.</p>
        </div>
        <Button variant="secondary" onClick={onRandom} disabled={disabled} className="px-3 text-sm">
          <Shuffle size={16} aria-hidden="true" /> Random letter
        </Button>
      </div>

      <div
        role="group"
        aria-label="Choose a letter to practice"
        className="grid grid-cols-6 gap-1.5 sm:grid-cols-9 md:grid-cols-13"
      >
        {LETTERS.map((letter, idx) => {
          const isCurrent = idx === currentIndex;
          const isCompleted = completedSet.has(letter);
          const isSkipped = !isCompleted && skippedSet.has(letter);

          const tone = isCurrent
            ? 'border-accent bg-accent text-paper shadow-sm'
            : isCompleted
              ? 'border-success/40 bg-success-soft text-success hover:border-success'
              : isSkipped
                ? 'border-warning/40 bg-warning-soft text-ink hover:border-warning'
                : 'border-line bg-paper text-ink hover:border-line-strong hover:bg-paper-deep';

          const statusNote = isCurrent ? ' (current)' : isCompleted ? ' (completed)' : isSkipped ? ' (skipped)' : '';

          return (
            <button
              key={letter}
              type="button"
              disabled={disabled}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={`Practice letter ${letter}${statusNote}`}
              onClick={() => onSelect(idx)}
              className={`relative flex min-h-11 items-center justify-center rounded-xl border font-heading text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${tone}`}
            >
              <span>{letter}</span>
              {isCompleted && !isCurrent && (
                <Check size={12} strokeWidth={3} className="absolute top-1 right-1" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
