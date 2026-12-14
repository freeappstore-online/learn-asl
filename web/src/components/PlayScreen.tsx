import { ConfirmDialog, Modal, ProgressBar, Spinner, useSetting } from '@freeappstore/sdk/ui';
import { Award, Check, Flame, Home, Lightbulb, RotateCcw, SkipForward, Star, Trophy, VideoOff, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LETTERS, type Prediction } from '../asl/features';
import { SIGNS } from '../asl/signs';
import { evaluateSpecialSign, JMotionTracker } from '../asl/specialSigns';
import { useSignRecognizer, type RecognizerFrame } from '../asl/useSignRecognizer';
import {
  holdMsFor,
  initialRunState,
  isMatch,
  nextHold,
  pickRandomLetterIndex,
  scoreForLetter,
  thresholdFor,
  TOTAL_LETTERS,
  type RunState,
} from '../game';
import {
  formatDuration,
  getNeedsPracticeLetters,
  readLetterStats,
  recordCompletedRun,
  recordLetterOutcome,
  recordRetry,
  saveIfBest,
  type LetterStatsMap,
} from '../progress';
import { playFinishFanfare, playSuccessChime } from '../sound';
import { Button, IconButton } from './Button';
import { SignDetail } from './GuideScreen';
import { LetterTray } from './LetterTray';
import { SignImage } from './SignImage';

type Phase = 'signing' | 'correct' | 'done';
type Pending = 'restart' | 'exit' | null;

interface Finish {
  ms: number;
  score: number;
  bestStreak: number;
  retries: number;
  lettersCompleted: number;
  skipped: string[];
  hints: number;
  isBest: boolean;
  isHighScore: boolean;
  saved: boolean;
}

const SUCCESS_PAUSE_MS = 850;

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
  const [holdSpeed] = useSetting<string>('holdSpeed');
  const [ageProfile] = useSetting<string>('ageProfile');
  const [sound] = useSetting<boolean>('sound');

  const threshold = thresholdFor(difficulty);
  const holdMs = holdMsFor(holdSpeed, ageProfile);

  const [phase, setPhase] = useState<Phase>('signing');
  const [hold, setHold] = useState(0);
  const [live, setLive] = useState<Prediction | null>(null);
  const [coachHint, setCoachHint] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [finish, setFinish] = useState<Finish | null>(null);
  const [elapsed, setElapsed] = useState(run.elapsedMs);
  const [lastPoints, setLastPoints] = useState<number | null>(null);
  const [letterStats, setLetterStats] = useState<LetterStatsMap>(() => readLetterStats());

  const runRef = useRef<RunState>(run);
  runRef.current = run;
  const elapsedRef = useRef(run.elapsedMs);
  const segmentStartRef = useRef<number | null>(null);
  const letterStartElapsedRef = useRef<number>(run.elapsedMs);
  const jTrackerRef = useRef(new JMotionTracker());
  const state = useRef({ index: run.index, phase, threshold, holdMs, difficulty, sound, hold: 0 });
  state.current.index = run.index;
  state.current.phase = phase;
  state.current.threshold = threshold;
  state.current.holdMs = holdMs;
  state.current.difficulty = difficulty;
  state.current.sound = sound;
  const advanceTimer = useRef<number | undefined>(undefined);

  const currentElapsed = useCallback(() => {
    const seg = segmentStartRef.current === null ? 0 : performance.now() - segmentStartRef.current;
    return elapsedRef.current + seg;
  }, []);

  const target = LETTERS[run.index] ?? LETTERS[0];
  const sign = SIGNS[run.index] ?? SIGNS[0];
  const needsPractice = getNeedsPracticeLetters(letterStats);
  const isCurrentTricky = needsPractice.includes(target);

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
      letterStartElapsedRef.current = ms;
      if (segmentStartRef.current !== null) segmentStartRef.current = performance.now();

      const queueDone =
        base.mode === 'tricky' &&
        base.queue &&
        base.queue.length > 0 &&
        base.queue.every((qIdx) => base.completed.includes(LETTERS[qIdx]) || base.skipped.includes(LETTERS[qIdx]));
      const allDone = queueDone || (base.jumped ? base.completed.length >= TOTAL_LETTERS : next >= TOTAL_LETTERS);

      if (allDone) {
        const nowIso = new Date().toISOString();
        // Only uninterrupted A-to-Z runs without skips count as a best time.
        const bestResult =
          !base.jumped && base.skipped.length === 0
            ? saveIfBest({ ms, hints: base.hinted.length, date: nowIso })
            : { isBest: false, saved: true };
        const historyResult = recordCompletedRun({
          date: nowIso,
          mode: base.mode,
          score: base.score,
          lettersCompleted: base.completed.length,
          skipped: base.skipped,
          hints: base.hinted.length,
          retries: base.retries,
          ms,
          bestStreak: base.bestStreak,
        });
        playFinishFanfare(state.current.sound);
        setFinish({
          ms,
          score: base.score,
          bestStreak: base.bestStreak,
          retries: base.retries,
          lettersCompleted: base.completed.length,
          skipped: base.skipped,
          hints: base.hinted.length,
          isBest: bestResult.isBest,
          isHighScore: historyResult.isHighScore,
          saved: bestResult.saved && historyResult.saved,
        });
        setPhase('done');
        onRunChange(initialRunState());
        return;
      }

      let nextIndex: number;
      if (base.mode === 'tricky' && base.queue && base.queue.length > 0) {
        const remaining = base.queue.filter(
          (qIdx) => !base.completed.includes(LETTERS[qIdx]) && !base.skipped.includes(LETTERS[qIdx]),
        );
        nextIndex = remaining[0] ?? base.queue[0];
      } else {
        nextIndex = base.jumped ? ((next % TOTAL_LETTERS) + TOTAL_LETTERS) % TOTAL_LETTERS : next;
      }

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
        st.hold = nextHold(st.hold, false, dt, st.holdMs);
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
          st.hold = nextHold(st.hold, matching, dt, st.holdMs);
          setHold(st.hold);
          setLive(matching ? special.prediction : prediction);
          matched = st.hold >= 1;
        }
      } else {
        setCoachHint(null);
        const matching = isMatch(prediction, currentTarget, st.threshold);
        st.hold = nextHold(st.hold, matching, dt, st.holdMs);
        setHold(st.hold);
        setLive(prediction);
        matched = st.hold >= 1;
      }

      if (matched) {
        st.phase = 'correct';
        setPhase('correct');
        setCoachHint(null);
        playSuccessChime(st.sound);

        const cur = runRef.current;
        const alreadyCompleted = cur.completed.includes(currentTarget);
        const wasHinted = cur.hinted.includes(currentTarget);
        const nextStreak = cur.streak + 1;
        const earned = alreadyCompleted
          ? 25
          : scoreForLetter({ streak: cur.streak, hinted: wasHinted, difficulty: st.difficulty });
        setLastPoints(earned);

        const completed = alreadyCompleted ? cur.completed : [...cur.completed, currentTarget];
        const skipped = cur.skipped.filter((l) => l !== currentTarget);
        const durationMs = Math.max(0, currentElapsed() - letterStartElapsedRef.current);
        setLetterStats(recordLetterOutcome(currentTarget, { outcome: 'success', hinted: wasHinted, durationMs }));

        const updated: RunState = {
          ...cur,
          completed,
          skipped,
          score: cur.score + earned,
          streak: nextStreak,
          bestStreak: Math.max(cur.bestStreak, nextStreak),
        };
        runRef.current = updated;
        onRunChange(updated);
        advanceTimer.current = window.setTimeout(() => goTo(st.index + 1, updated), SUCCESS_PAUSE_MS);
      }
    },
    [currentElapsed, goTo, onRunChange],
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

  const restart = (asRetry = true) => {
    setPending(null);
    window.clearTimeout(advanceTimer.current);
    jTrackerRef.current.reset();
    if (asRetry) recordRetry();
    const prevRetries = runRef.current.retries;
    const fresh = initialRunState({ retries: asRetry ? prevRetries + 1 : 0 });
    runRef.current = fresh;
    elapsedRef.current = 0;
    letterStartElapsedRef.current = 0;
    segmentStartRef.current = recognizer.status === 'ready' ? performance.now() : null;
    state.current.hold = 0;
    setFinish(null);
    setElapsed(0);
    setLive(null);
    setCoachHint(null);
    setLastPoints(null);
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
  const askRestart = () => (inProgress ? setPending('restart') : restart(false));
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
    const durationMs = Math.max(0, currentElapsed() - letterStartElapsedRef.current);
    setLetterStats(recordLetterOutcome(target, { outcome: 'skip', hinted: cur.hinted.includes(target), durationMs }));
    const skipped = cur.skipped.includes(target) ? cur.skipped : [...cur.skipped, target];
    const updated: RunState = { ...cur, skipped, streak: 0 };
    goTo(cur.index + 1, updated);
  };

  const selectLetter = useCallback(
    (index: number) => {
      if (phase === 'done') return;
      const cur = runRef.current;
      if (index === cur.index && phase === 'signing') return;
      const retries = cur.skipped.includes(LETTERS[index]) ? cur.retries + 1 : cur.retries;
      if (retries > cur.retries) recordRetry();
      goTo(index, { ...cur, jumped: true, mode: cur.mode === 'tricky' ? 'tricky' : 'practice', retries });
    },
    [goTo, phase],
  );

  const pickRandom = useCallback(() => {
    const cur = runRef.current;
    const nextIdx = pickRandomLetterIndex(cur.index, cur.completed);
    selectLetter(nextIdx);
  }, [selectLetter]);

  const pickTricky = useCallback(() => {
    const tricky = getNeedsPracticeLetters(readLetterStats());
    if (tricky.length === 0) return;
    const curLetter = LETTERS[runRef.current.index];
    const nextLetter = tricky.find((l) => l !== curLetter) ?? tricky[0];
    const idx = LETTERS.indexOf(nextLetter);
    if (idx >= 0) selectLetter(idx);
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
    <>
      <ConfirmDialog
        open={pending !== null}
        title={pending === 'exit' ? 'Leave this run?' : 'Start again from A?'}
        message={`You are on letter ${target} (${run.index + 1} of ${TOTAL_LETTERS}). Your progress in this run will be lost.`}
        onConfirm={pending === 'exit' ? exit : () => restart(true)}
        onCancel={() => setPending(null)}
        variant="danger"
      />
      <Modal open={hintOpen} onClose={() => setHintOpen(false)} title={`Hint: Letter ${target}`}>
        <div className="flex flex-col gap-3">
          <SignDetail sign={sign} />
          <Button onClick={() => setHintOpen(false)} className="w-full">
            Got it
          </Button>
        </div>
      </Modal>
    </>
  );

  if (phase === 'done' && finish) {
    return (
      <>
        {headerControls}
        <Completion finish={finish} onPlayAgain={() => restart(true)} onMenu={exit} />
      </>
    );
  }

  const percent = Math.round(hold * 100);
  const progressMax = run.mode === 'tricky' && run.queue?.length ? run.queue.length : TOTAL_LETTERS;
  const progressValue = run.jumped ? run.completed.length : run.index;

  return (
    <div className="mx-auto grid h-full w-full max-w-6xl min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto_auto] gap-2 overflow-hidden p-2 sm:gap-3 sm:p-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)_auto]">
      {headerControls}
      {dialogs}
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Play: sign the letter {target}
      </h1>

      <section
        className="relative h-full min-h-0 w-full overflow-hidden rounded-[1.25rem] border border-line bg-paper-deep"
        aria-label="Camera"
      >
        <canvas ref={recognizer.canvasRef} className="absolute inset-0 size-full object-cover" aria-hidden="true" />
        <canvas ref={recognizer.overlayRef} className="pointer-events-none absolute inset-0 size-full object-cover" aria-hidden="true" />

        {recognizer.status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-muted">
            <Spinner size={28} />
            <p className="text-sm font-medium">Starting the camera and sign checker…</p>
            <p className="hidden text-xs sm:block">The first start downloads about 35 MB. After that it works offline.</p>
          </div>
        )}
        {recognizer.status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center" role="alert">
            <VideoOff size={32} className="text-danger" aria-hidden="true" />
            <p className="max-w-sm text-sm text-ink">{recognizer.error}</p>
            <Button onClick={recognizer.retry}>Try again</Button>
          </div>
        )}
        {phase === 'correct' && (
          <div className="absolute inset-0 flex items-center justify-center bg-scrim" role="status">
            <span className="flex items-center gap-2 rounded-full bg-success px-5 py-2.5 text-xl font-bold text-paper animate-sdk-slide-up sm:px-6 sm:py-3 sm:text-2xl">
              <Check size={28} aria-hidden="true" /> {target}!{lastPoints ? ` +${lastPoints}` : ''}
            </span>
          </div>
        )}

        {/* Compact floating game pills over camera corner */}
        <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-popover/90 px-2.5 py-1 text-xs font-bold text-ink shadow-sm">
            <Star size={13} className="text-warning" aria-hidden="true" /> {run.score} pts
          </span>
          {run.streak >= 2 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-paper shadow-sm">
              <Flame size={13} aria-hidden="true" /> {run.streak} streak
            </span>
          )}
        </div>
      </section>

      <aside className="flex min-h-0 flex-col justify-between gap-2 overflow-y-auto rounded-[1.25rem] border border-line bg-panel p-2.5 sm:gap-3 sm:p-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted sm:text-sm">
            <span>
              {run.mode === 'tricky' ? (
                <>
                  Tricky <span className="font-semibold text-ink">{run.completed.length}</span> / {progressMax}
                </>
              ) : run.jumped ? (
                <>
                  Practised <span className="font-semibold text-ink">{run.completed.length}</span> / {TOTAL_LETTERS}
                </>
              ) : (
                <>
                  Letter <span className="font-semibold text-ink">{run.index + 1}</span> of {TOTAL_LETTERS}
                </>
              )}
            </span>
            <div className="flex items-center gap-2">
              {run.retries > 0 && <span className="text-xs text-muted">Retries: {run.retries}</span>}
              <span className="font-medium text-ink" aria-label="Time">
                {formatDuration(elapsed)}
              </span>
            </div>
          </div>
          <ProgressBar
            value={progressValue}
            max={progressMax}
            label={`${progressValue} of ${progressMax} letters done`}
          />
        </div>

        <div className="flex items-center gap-3 sm:gap-4 lg:flex-col lg:items-center lg:text-center">
          <HoldRing progress={hold} done={phase === 'correct'}>
            <span className="font-heading text-3xl font-extrabold text-ink sm:text-4xl lg:text-6xl">{target}</span>
          </HoldRing>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 lg:items-center">
            <div className="flex flex-wrap items-center gap-1.5 lg:justify-center">
              <p className="text-sm font-semibold text-ink sm:text-base">Sign the letter {target}</p>
              {isCurrentTricky && (
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-ink">
                  Needs practice
                </span>
              )}
            </div>
            <p className="text-xs text-muted sm:text-sm" aria-live="polite">
              <LiveText
                status={recognizer.status}
                live={live}
                target={target}
                percent={percent}
                coachHint={coachHint}
                friendly={ageProfile === 'kids'}
              />
            </p>
            {sign.motion && (
              <p className="hidden text-xs text-muted lg:block">
                {target === 'J'
                  ? 'J is drawn in the air: hold your little finger up, then sweep down and curve sideways.'
                  : `${target} is drawn in the air; the checker looks at the pointing handshape.`}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={showHint} aria-expanded={hintOpen} disabled={phase !== 'signing'} className="min-h-11 px-3 text-sm">
            <Lightbulb size={16} aria-hidden="true" /> Hint
          </Button>
          <Button variant="secondary" onClick={skip} disabled={phase !== 'signing'} className="min-h-11 px-3 text-sm">
            <SkipForward size={16} aria-hidden="true" /> Skip
          </Button>
        </div>
      </aside>

      <LetterTray
        currentIndex={run.index}
        completed={run.completed}
        skipped={run.skipped}
        needsPractice={needsPractice}
        disabled={phase === 'correct'}
        onSelect={selectLetter}
        onRandom={pickRandom}
        onPickTricky={pickTricky}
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
  friendly,
}: {
  status: string;
  live: Prediction | null;
  target: string;
  percent: number;
  coachHint: string | null;
  friendly: boolean;
}) {
  if (status !== 'ready') return <>Waiting for the camera…</>;
  if (!live) return <>{friendly ? 'Wave one hand in front of the camera!' : 'Show one hand to the camera.'}</>;
  if (target === 'J' && coachHint) return <>{coachHint}</>;
  if (live.letter === target && percent > 0) {
    return <>{friendly ? `Awesome! Keep holding… ${percent}%` : `That's it, hold still… ${percent}%`}</>;
  }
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
    <div className="relative flex size-16 shrink-0 items-center justify-center sm:size-20 lg:size-28">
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
    <div className="mx-auto flex h-full w-full max-w-lg flex-col items-center justify-center gap-4 overflow-y-auto p-4 text-center">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">
        Alphabet complete
      </h1>
      <div className="flex size-16 items-center justify-center rounded-full bg-success-soft text-success sm:size-20" aria-hidden="true">
        <Trophy size={36} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-heading text-2xl font-bold text-ink sm:text-3xl">Great job!</p>
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          {finish.isHighScore && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-0.5 font-semibold text-accent-deep">
              <Award size={14} aria-hidden="true" /> New high score!
            </span>
          )}
          {finish.isBest && finish.saved && <span className="font-semibold text-success">New best time!</span>}
          {finish.isBest && !finish.saved && <span className="text-warning">Could not save on this device.</span>}
        </div>
      </div>

      <dl className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Score" value={`${finish.score}`} />
        <Stat label="Time" value={formatDuration(finish.ms)} />
        <Stat label="Best streak" value={`${finish.bestStreak}`} />
        <Stat label="Retries" value={`${finish.retries}`} />
      </dl>

      {finish.skipped.length > 0 && (
        <div className="flex w-full flex-col gap-2 text-left">
          <p className="text-xs text-muted sm:text-sm">
            Saved to your practice list ({finish.skipped.length} skipped):
          </p>
          <ul className="flex flex-wrap gap-2">
            {skippedSigns.map((s) => (
              <li key={s.letter} className="flex w-16 flex-col items-center gap-1">
                <SignImage sign={s} className="size-14" />
                <span className="text-xs font-semibold text-ink">{s.letter}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <Button size="lg" className="flex-1" onClick={onPlayAgain}>
          <RotateCcw size={18} aria-hidden="true" /> Play again
        </Button>
        <Button size="lg" variant="secondary" className="flex-1" onClick={onMenu}>
          <Home size={18} aria-hidden="true" /> Main menu
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-panel p-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-bold text-ink sm:text-xl">{value}</dd>
    </div>
  );
}
