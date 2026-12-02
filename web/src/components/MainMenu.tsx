import { BookOpen, Camera, Hand, Play } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { formatDuration, readBestRun } from '../progress';

export function MainMenu({ onNavigate }: { onNavigate: (href: string) => void }) {
  const [best] = useState(readBestRun);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6 py-6 text-center sm:py-12">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Learn ASL main menu
      </h1>
      <div className="flex size-20 items-center justify-center rounded-3xl bg-accent-soft text-accent" aria-hidden="true">
        <Hand size={44} strokeWidth={1.75} />
      </div>
      <p className="text-lg text-muted">Fingerspell the ASL alphabet from A to Z. Your camera checks each letter.</p>

      <div className="flex w-full flex-col gap-3">
        <MenuButton
          primary
          icon={<Play size={28} aria-hidden="true" />}
          title="Play"
          subtitle="Test your ASL alphabet"
          onClick={() => onNavigate('/play')}
        />
        <MenuButton
          icon={<BookOpen size={28} aria-hidden="true" />}
          title="How to sign"
          subtitle="Pictures of every letter A–Z"
          onClick={() => onNavigate('/guide')}
        />
      </div>

      {best && (
        <p className="text-sm text-muted">
          Best time: <span className="font-semibold text-ink">{formatDuration(best.ms)}</span>
          {best.hints > 0 && ` with ${best.hints} hint${best.hints === 1 ? '' : 's'}`}
        </p>
      )}
      <p className="flex items-center gap-2 text-sm text-muted">
        <Camera size={16} aria-hidden="true" />
        The camera picture stays on your device. Nothing is uploaded.
      </p>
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
      className={`flex min-h-20 w-full items-center gap-4 rounded-[1.25rem] border px-5 py-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${tone}`}
    >
      {icon}
      <span className="flex flex-col">
        <span className="text-xl font-bold">{title}</span>
        <span className={primary ? 'text-sm opacity-90' : 'text-sm text-muted'}>{subtitle}</span>
      </span>
    </button>
  );
}
