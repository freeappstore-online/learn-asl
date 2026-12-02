import type { SignInfo } from '../asl/signs';

/** A sign illustration on a light card (the artwork is black line art). */
export function SignImage({ sign, className = '' }: { sign: SignInfo; className?: string }) {
  return (
    <div className={`flex items-center justify-center rounded-xl bg-sign-bg p-2 ${className}`}>
      <img
        src={sign.image}
        alt={`ASL handshape for the letter ${sign.letter}`}
        className="h-full max-h-full w-auto object-contain"
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}
