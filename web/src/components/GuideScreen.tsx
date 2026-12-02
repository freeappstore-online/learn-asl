import { Modal } from '@freeappstore/sdk/ui';
import { MoveRight } from 'lucide-react';
import { useState } from 'react';
import { DATASET_CREDIT, SIGN_CREDIT, SIGNS, type SignInfo } from '../asl/signs';
import { SignImage } from './SignImage';

export function GuideScreen() {
  const [open, setOpen] = useState<SignInfo | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        How to sign the ASL alphabet
      </h1>
      <p className="text-muted">
        Tap a letter for a bigger picture. Hold your hand up with the palm facing the camera unless the tip says otherwise.
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="ASL alphabet">
        {SIGNS.map((sign) => (
          <li key={sign.letter}>
            <button
              type="button"
              onClick={() => setOpen(sign)}
              className="flex h-full w-full flex-col gap-2 rounded-[1.25rem] border border-line bg-panel p-3 text-left transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              aria-label={`Letter ${sign.letter}: ${sign.tip}${sign.motion ? ' Has a movement.' : ''}`}
            >
              <SignImage sign={sign} className="aspect-square w-full" />
              <span className="flex items-center justify-between">
                <span className="font-heading text-2xl font-bold text-ink">{sign.letter}</span>
                {sign.motion && (
                  <span className="flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-deep">
                    <MoveRight size={14} aria-hidden="true" /> moves
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <footer className="flex flex-col gap-1 text-xs text-muted">
        <a className="underline hover:text-ink" href={SIGN_CREDIT.url} target="_blank" rel="noreferrer">
          {SIGN_CREDIT.text}
        </a>
        <a className="underline hover:text-ink" href={DATASET_CREDIT.url} target="_blank" rel="noreferrer">
          {DATASET_CREDIT.text}
        </a>
      </footer>

      <Modal open={open !== null} onClose={() => setOpen(null)} title={open ? `Letter ${open.letter}` : ''}>
        {open && <SignDetail sign={open} />}
      </Modal>
    </div>
  );
}

export function SignDetail({ sign }: { sign: SignInfo }) {
  return (
    <div className="flex flex-col gap-3">
      <SignImage sign={sign} className="mx-auto h-64 w-full max-w-xs" />
      <p className="text-ink">{sign.tip}</p>
      {sign.motion && (
        <p className="flex gap-2 rounded-xl bg-accent-soft p-3 text-sm text-accent-deep">
          <MoveRight size={18} className="shrink-0" aria-hidden="true" />
          {sign.motion}
        </p>
      )}
    </div>
  );
}
