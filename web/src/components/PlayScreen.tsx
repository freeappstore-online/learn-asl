import { ConfirmDialog, ProgressBar, Spinner, useSetting } from '@freeappstore/sdk/ui';
import { Check, Home, Lightbulb, RotateCcw, SkipForward, Trophy, VideoOff, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LETTERS, type Prediction } from '../asl/features';
import { SIGNS } from '../asl/signs';
import { evaluateSpecialSign, JMotionTracker } from '../asl/specialSigns';
import { useSignRecognizer, type RecognizerFrame } from '../asl/useSignRecognizer';
import {
  initialRunState,
  isMatch,
  nextHold,
  pickRandomLetterIndex,
  thresholdFor,
  TOTAL_LETTERS,
  type RunState,
} from '../game';
import { formatDuration, saveIfBest } from '../progress';
import { Button, IconButton } from './Button';
import { SignDetail } from './GuideScreen';
import { LetterTray } from './LetterTray';
import { SignImage } from './SignImage';

type Phase = 'signing' | 'correct' | 'done';
type Pending = 'restart' | 'exit' | null;

interface Finish {
  ms: number;
  skipped: string[];
  hints: number;
  isBest: boolean;
  saved: boolean;
}

const SUCCESS_PAUSE_MS = 900;

interface PlayScreenProps {
  run: RunState;
  onRunChange: (next: RunState) => void;
  onExit: () => void;
  headerSlotId: string;
}

export function PlayScreen({ run, onRunChange, onExit, headerSlotId }: PlayScreenProps) {
  const [mirror] = useSetting<boolean>('mirror');
  const [overlay] = useSetting<boolean>('overlay');
  const [difficulty] = useSetting<string>('difficulty');
  const threshold = thresholdFor(difficulty);

  const [phase, setPhase] = useState<Phase>('signing');
  const [hold, setHold] = useState(0);
  const [live, setLive] = useState<Prediction | null>(null);
  const [coachHint, setCoachHint] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [finish, setFinish] = useState<Finish | null>(null);
  const [elapsed, setElapsed] = useState(run.elapsedMs);

  const runRef = useRef<RunState>(run);
  runRef.current = run;
  const elapsedRef = useRef(run.elapsedMs);
  const segmentStartRef = useRef<number | null>(null);
  const jTrackerRef = useRef(new JMotionTracker());
  const state = useRef({ index: run.index, phase, threshold, hold: 0 });
  state.current.index = run.index;
  state.current.phase = phase;
  state.current.threshold = threshold;
  const advanceTimer = useRef<number | undefined>(undefined);

  const currentElapsed = useCallback(() => {
    const seg = segmentStartRef.current === null ? 0 : performance.now() - segmentStartRef.current;
    return elapsedRef.current + seg;
  }, []);

  const target = LETTERS[run.index] ?? LETTERS[0];
  const sign = SIGNS[run.index] ?? SIGNS[0];

  const goTo = useCallback(
    (next: number, overrideRun?: RunState) => {
      window.clearTimeout(advanceTimer.current);
      jTrackerRef.current.reset();
      state.current.hold = 0;
      setHold(0);
      setCoachHint(null);
      setHintOpen(false);
      const base = overrideRun ?? runRef.current;
      const ms = currentElapsed();
      elapsedRef.current = ms;
      if (segmentStartRef.current !== null) segmentStartRef.current = performance.now();

      const allDone = base.jumped ? base.completed.length >= TOTAL_LETTERS : next >= TOTAL_LETTERS;
      if (allDone) {
        // Only uninterrupted A-to-Z runs without skips count as a best time.
        const result =
          !base.jumped && base.skipped.length === 0
            ? saveIfBest({ ms, hints: base.hinted.length, date: new Date().toISOString() })
            : { isBest: false, saved: true };
        setFinish({ ms, skipped: base.skipped, hints: base.hinted.length, ...result });
        setPhase('done');
        onRunChange(initialRunState());
        return;
      }
      const nextIndex = base.jumped ? ((next % TOTAL_LETTERS) + TOTAL_LETTERS) % TOTAL_LETTERS : next;
      const updated: RunState = { ...base, index: nextIndex, elapsedMs: ms };
      runRef.current = updated;
      onRunChange(updated);
      setPhase('signing');
    },
    [currentElapsed, onRunChange],
  );

  const onFrame = useCallback(
    ({ prediction, hand, probs, nowMs, dt }: RecognizerFrame) => {
      const st = state.current;
      if (st.phase !== 'signing') return;
      const currentTarget = LETTERS[st.index];
      if (!hand || !probs) {
        jTrackerRef.current.reset();
        st.hold = nextHold(st.hold, false, dt);
        setHold(st.hold);
        setLive(null);
        setCoachHint(null);
        return;
      }

      const special = evaluateSpecialSign(currentTarget, hand, probs, nowMs, st.threshold, jTrackerRef.current);
      let matched = false;

      if (special) {
        setCoachHint(special.hint ?? null);
        if (special.instantAccept) {
          st.hold = 1;
          setHold(1);
          setLive(special.prediction);
          matched = true;
        } else if (typeof special.motionProgress === 'number') {
          st.hold = special.motionProgress;
          setHold(special.motionProgress);
          setLive(special.prediction);
        } else {
          const matching = isMatch(special.prediction, currentTarget, st.threshold);
          st.hold = nextHold(st.hold, matching, dt);
          setHold(st.hold);
          setLive(matching ? special.prediction : prediction);
          matched = st.hold >= 1;
        }
      } else {
        setCoachHint(null);
        const matching = isMatch(prediction, currentTarget, st.threshold);
        st.hold = nextHold(st.hold, matching, dt);
        setHold(st.hold);
        setLive(prediction);
        matched = st.hold >= 1;
      }

      if (matched) {
        st.phase = 'correct';
        setPhase('correct');
        setCoachHint(null);
        const cur = runRef.current;
        const completed = cur.completed.includes(currentTarget) ? cur.completed : [...cur.completed, currentTarget];
        const skipped = cur.skipped.filter((l) => l !== currentTarget);
        const updated = { ...cur, completed, skipped };
        runRef.current = updated;
        onRunChange(updated);
        advanceTimer.current = window.setTimeout(() => goTo(st.index + 1, updated), SUCCESS_PAUSE_MS);
      }
    },
    [goTo, onRunChange],
  );

  const recognizer = useSignRecognizer({ mirror, overlay, onFrame });

  // Pause & persist elapsed time when unmounting (e.g. visiting Settings) and clear timer.
  useEffect(() => {
    return () => {
      window.clearTimeout(advanceTimer.current);
      if (state.current.phase !== 'done') {
        const ms = currentElapsed();
        onRunChange({ ...runRef.current, elapsedMs: ms });
      }
    };
  }, [currentElapsed, onRunChange]);

  // Run clock only while the camera is ready and the run is active.
  useEffect(() => {
    if (phase === 'done' || recognizer.status !== 'ready') {
      if (segmentStartRef.current !== null) {
        elapsedRef.current += performance.now() - segmentStartRef.current;
        segmentStartRef.current = null;
      }
      return;
    }
    segmentStartRef.current = performance.now();
    const id = window.setInterval(() => setElapsed(currentElapsed()), 500);
    return () => {
      window.clearInterval(id);
      if (segmentStartRef.current !== null) {
        elapsedRef.current += performance.now() - segmentStartRef.current;
        segmentStartRef.current = null;
      }
    };
  }, [phase, recognizer.status, currentElapsed]);

  const restart = () => {
    setPending(null);
    window.clearTimeout(advanceTimer.current);
    jTrackerRef.current.reset();
    const fresh = initialRunState();
    runRef.current = fresh;
    elapsedRef.current = 0;
    segmentStartRef.current = recognizer.status === 'ready' ? performance.now() : null;
    state.current.hold = 0;
    setFinish(null);
    setElapsed(0);
    setLive(null);
    setCoachHint(null);
    setHold(0);
    setHintOpen(false);
    setPhase('signing');
    onRunChange(fresh);
  };

  const exit = () => {
    setPending(null);
    window.clearTimeout(advanceTimer.current);
    jTrackerRef.current.reset();
    onRunChange(initialRunState());
    onExit();
  };

  const inProgress = phase !== 'done' && (run.index > 0 || run.completed.length > 0 || run.jumped || hold > 0);
  const askRestart = () => (inProgress ? setPending('restart') : restart());
  const askExit = () => (inProgress ? setPending('exit') : exit());

  const showHint = () => {
    const cur = runRef.current;
    if (!cur.hinted.includes(target)) {
      const updated = { ...cur, hinted: [...cur.hinted, target] };
      runRef.current = updated;
      onRunChange(updated);
    }
    setHintOpen((v) => !v);
  };

  const skip = () => {
    if (phase !== 'signing') return;
    const cur = runRef.current;
    const skipped = cur.skipped.includes(target) ? cur.skipped : [...cur.skipped, target];
    const updated = { ...cur, skipped };
    goTo(cur.index + 1, updated);
  };

  const selectLetter = useCallback(
    (index: number) => {
      if (phase === 'done') return;
      const cur = runRef.current;
      if (index === cur.index && phase === 'signing') return;
      goTo(index, { ...cur, jumped: true });
    },
    [goTo, phase],
  );

  const pickRandom = useCallback(() => {
    const cur = runRef.current;
    const nextIdx = pickRandomLetterIndex(cur.index, cur.completed);
    selectLetter(nextIdx);
  }, [selectLetter]);

  // Restart and Exit live in the Shell topbar so they are always reachable.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(headerSlotId)), [headerSlotId]);
  const headerControls = slot
    ? createPortal(
        <>
          <IconButton label="Restart from A" onClick={askRestart}>
            <RotateCcw size={20} aria-hidden="true" />
          </IconButton>
          <IconButton label="Exit to main menu" onClick={askExit}>
            <X size={22} aria-hidden="true" />
          </IconButton>
        </>,
        slot,
      )
    : null;

  const dialogs = (
    <ConfirmDialog
      open={pending !== null}
      title={pending === 'exit' ? 'Leave this run?' : 'Start again from A?'}
      message={`You are on letter ${target} (${run.index + 1} of ${TOTAL_LETTERS}). Your progress in this run will be lost.`}
      onConfirm={pending === 'exit' ? exit : restart}
      onCancel={() => setPending(null)}
      variant="danger"
    />
  );

  if (phase === 'done' && finish) {
    return (
      <>
        {headerControls}
        <Completion finish={finish} onPlayAgain={restart} onMenu={exit} />
      </>
    );
  }

  const percent = Math.round(hold * 100);

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      {headerControls}
      {dialogs}
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Play: sign the letter {target}
      </h1>

      <section
        className="relative mx-auto aspect-[4/3] w-full max-w-2xl overflow-hidden rounded-[1.25rem] border border-line bg-paper-deep lg:max-h-[calc(100svh-9rem)]"
        aria-label="Camera"
      >
        <canvas ref={recognizer.canvasRef} className="absolute inset-0 size-full object-cover" aria-hidden="true" />
        <canvas ref={recognizer.overlayRef} className="pointer-events-none absolute inset-0 size-full object-cover" aria-hidden="true" />

        {recognizer.status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-muted">
            <Spinner size={32} />
            <p>Starting the camera and sign checker…</p>
            <p className="text-sm">The first start downloads about 35 MB. After that it works offline.</p>
          </div>
        )}
        {recognizer.status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
            <VideoOff size={36} className="text-danger" aria-hidden="true" />
            <p className="max-w-sm text-ink">{recognizer.error}</p>
            <Button onClick={recognizer.retry}>Try again</Button>
          </div>
        )}
        {phase === 'correct' && (
          <div className="absolute inset-0 flex items-center justify-center bg-scrim" role="status">
            <span className="flex items-center gap-3 rounded-full bg-success px-6 py-3 text-2xl font-bold text-paper animate-sdk-slide-up">
              <Check size={32} aria-hidden="true" /> {target}!
            </span>
          </div>
        )}
        {recognizer.status === 'ready' && (
          <span className="absolute bottom-2 left-2 rounded-lg bg-popover px-2 py-1 text-xs text-muted">
            {recognizer.openCvActive ? 'OpenCV + MediaPipe' : 'MediaPipe'}
          </span>
        )}
      </section>

      <aside className="flex flex-col gap-3 rounded-[1.25rem] border border-line bg-panel p-4">
        <div className="flex items-center justify-between text-sm text-muted">
          <span>
            {run.jumped ? (
              <>
                Practised <span className="font-semibold text-ink">{run.completed.length}</span> of {TOTAL_LETTERS}
              </>
            ) : (
              <>
                Letter <span className="font-semibold text-ink">{run.index + 1}</span> of {TOTAL_LETTERS}
              </>
            )}
          </span>
          <span aria-label="Time">{formatDuration(elapsed)}</span>
        </div>
        <ProgressBar
          value={run.jumped ? run.completed.length : run.index}
          max={TOTAL_LETTERS}
          label={`${run.jumped ? run.completed.length : run.index} of ${TOTAL_LETTERS} letters done`}
        />

        <div className="flex items-center gap-4">
          <HoldRing progress={hold} done={phase === 'correct'}>
            <span className="font-heading text-6xl font-extrabold text-ink">{target}</span>
          </HoldRing>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-semibold text-ink">Sign the letter {target}</p>
            <p className="text-sm text-muted" aria-live="polite">
              <LiveText status={recognizer.status} live={live} target={target} percent={percent} coachHint={coachHint} />
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={showHint} aria-expanded={hintOpen} disabled={phase !== 'signing'}>
            <Lightbulb size={18} aria-hidden="true" /> {hintOpen ? 'Hide hint' : 'Hint'}
          </Button>
          <Button variant="secondary" onClick={skip} disabled={phase !== 'signing'}>
            <SkipForward size={18} aria-hidden="true" /> Skip
          </Button>
        </div>

        {hintOpen && <SignDetail sign={sign} />}
        {!hintOpen && sign.motion && (
          <p className="text-sm text-muted">
            {target === 'J'
              ? 'J is drawn in the air: hold your little finger up, then sweep down and curve sideways.'
              : `${target} is drawn in the air; the checker only looks at the starting handshape.`}
          </p>
        )}
      </aside>

      <LetterTray
        currentIndex={run.index}
        completed={run.completed}
        skipped={run.skipped}
        disabled={phase === 'correct'}
        onSelect={selectLetter}
        onRandom={pickRandom}
      />
    </div>
  );
}

function LiveText({
  status,
  live,
  target,
  percent,
  coachHint,
}: {
  status: string;
  live: Prediction | null;
  target: string;
  percent: number;
  coachHint: string | null;
}) {
  if (status !== 'ready') return <>Waiting for the camera…</>;
  if (!live) return <>Show one hand to the camera.</>;
  if (target === 'J' && coachHint) return <>{coachHint}</>;
  if (live.letter === target && percent > 0) return <>That's it, hold still… {percent}%</>;
  if (coachHint) return <>{coachHint}</>;
  return (
    <>
      Looks like <span className="font-semibold text-ink">{live.letter}</span> ({Math.round(live.confidence * 100)}%)
    </>
  );
}

/** Circular meter that fills while the correct sign is held. */
function HoldRing({ progress, done, children }: { progress: number; done: boolean; children: ReactNode }) {
  const r = 44;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="relative flex size-28 shrink-0 items-center justify-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="8" className="stroke-line" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className={done ? 'stroke-success' : 'stroke-accent'}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </svg>
      {children}
    </div>
  );
}

function Completion({ finish, onPlayAgain, onMenu }: { finish: Finish; onPlayAgain: () => void; onMenu: () => void }) {
  const skippedSigns = SIGNS.filter((s) => finish.skipped.includes(s.letter));
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 py-6 text-center">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Alphabet complete
      </h1>
      <div className="flex size-20 items-center justify-center rounded-full bg-success-soft text-success" aria-hidden="true">
        <Trophy size={40} />
      </div>
      <p className="font-heading text-3xl font-bold text-ink">You finished A to Z!</p>
      <dl className="grid w-full grid-cols-3 gap-2">
        <Stat label="Time" value={formatDuration(finish.ms)} />
        <Stat label="Skipped" value={String(finish.skipped.length)} />
        <Stat label="Hints" value={String(finish.hints)} />
      </dl>
      {finish.isBest && finish.saved && <p className="font-semibold text-success">New best time!</p>}
      {finish.isBest && !finish.saved && <p className="text-warning">New best time, but this device could not save it.</p>}
      {finish.skipped.length > 0 && (
        <div className="flex w-full flex-col gap-2 text-left">
          <p className="text-sm text-muted">Practise the letters you skipped (runs with skips don't count for best time):</p>
          <ul className="flex flex-wrap gap-2">
            {skippedSigns.map((s) => (
              <li key={s.letter} className="flex w-20 flex-col items-center gap-1">
                <SignImage sign={s} className="size-20" />
                <span className="font-semibold text-ink">{s.letter}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <Button size="lg" className="flex-1" onClick={onPlayAgain}>
          <RotateCcw size={20} aria-hidden="true" /> Play again
        </Button>
        <Button size="lg" variant="secondary" className="flex-1" onClick={onMenu}>
          <Home size={20} aria-hidden="true" /> Main menu
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-panel p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-xl font-bold text-ink">{value}</dd>
    </div>
  );
}
