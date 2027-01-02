// The three levels of a race. One is picked on the start screen, and a race with friends has one for everybody.
// Nothing here may use the page, because the server needs it too.
export type Level = 'kids' | 'normal' | 'advanced';

export const LEVELS: Record<Level, { name: string; about: string }> = {
  kids: { name: 'Kid friendly', about: 'Fish and chips, help with steering, and a silly award for everyone.' },
  normal: { name: 'Normal', about: 'Sail, dodge the ducks and throw some bread.' },
  advanced: {
    name: 'Advanced',
    about: 'Adds a fight for the start, stealing wind, room at the buoy, wind shifts and roll tacks.',
  },
};
export const isLevel = (v: unknown): v is Level => typeof v === 'string' && Object.hasOwn(LEVELS, v);
