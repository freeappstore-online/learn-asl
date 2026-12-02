import credits from './sign-credits.json';

export interface SignInfo {
  letter: string;
  image: string;
  /** One-line description of the handshape. */
  tip: string;
  /** Set for J and Z, which are drawn in the air. */
  motion?: string;
}

const TIPS: Record<string, string> = {
  A: 'Fist with the thumb resting against the side of the index finger.',
  B: 'Flat hand, fingers together and pointing up, thumb folded across the palm.',
  C: 'Curve the fingers and thumb into a C shape.',
  D: 'Index finger up; the other fingertips touch the thumb to make a circle.',
  E: 'Fingertips bent down to rest on the thumb, which is tucked across the palm.',
  F: 'Index finger and thumb touch in a circle; the other three fingers point up.',
  G: 'Index finger and thumb point sideways, parallel, palm facing in.',
  H: 'Index and middle fingers point sideways together, thumb tucked.',
  I: 'Little finger up, the rest of the hand in a fist.',
  J: 'Start from the I handshape.',
  K: 'Index and middle fingers up in a V, thumb resting between them.',
  L: 'Index finger up and thumb out to make an L.',
  M: 'Thumb tucked under the index, middle and ring fingers.',
  N: 'Thumb tucked under the index and middle fingers.',
  O: 'All fingertips curve to touch the thumb, making an O.',
  P: 'Like K, but with the hand turned so the fingers point down.',
  Q: 'Like G, but with the index finger and thumb pointing down.',
  R: 'Cross the middle finger over the index finger.',
  S: 'Fist with the thumb wrapped across the front of the fingers.',
  T: 'Fist with the thumb tucked between the index and middle fingers.',
  U: 'Index and middle fingers up and together.',
  V: 'Index and middle fingers up and apart, like a peace sign.',
  W: 'Index, middle and ring fingers up and spread.',
  X: 'Index finger bent into a hook, the rest in a fist.',
  Y: 'Thumb and little finger out, the middle three fingers folded.',
  Z: 'Point with the index finger.',
};

const MOTION: Record<string, string> = {
  J: 'Then draw a J in the air with your little finger: down and curving toward you. The checker looks at the I handshape.',
  Z: 'Then draw a Z in the air with your index finger. The checker looks at the pointing handshape.',
};

export const SIGNS: SignInfo[] = Object.keys(TIPS).map((letter) => ({
  letter,
  image: `/signs/${letter}.svg`,
  tip: TIPS[letter],
  motion: MOTION[letter],
}));

export const SIGN_CREDIT = {
  text: 'Hand illustrations: Wikimedia Commons "Sign language A–Z" series (public domain).',
  url: (credits as Record<string, { page: string }>).A?.page ?? 'https://commons.wikimedia.org/',
};

export const DATASET_CREDIT = {
  text: 'Letter checker trained on the ASLNow! fingerspelling dataset by sid220 (MIT).',
  url: 'https://huggingface.co/datasets/sid220/asl-now-fingerspelling',
};
