// Small ring buffer of player events so a slow or odd server can be diagnosed from a release build.
// Open it in the app: long-press the "SERVERS" label on the watch screen.
type Line = { t: number; text: string };
const MAX = 60;
let lines: Line[] = [];
let startedAt = Date.now();

export const playerLogReset = (label: string) => {
  lines = [];
  startedAt = Date.now();
  playerLog(label);
};

export const playerLog = (text: string) => {
  lines.push({ t: Date.now() - startedAt, text: text.length > 140 ? `${text.slice(0, 137)}...` : text });
  if (lines.length > MAX) lines.shift();
  if (import.meta.env.DEV) console.log(`[player +${Date.now() - startedAt}ms] ${text}`);
};

export const playerLogText = () =>
  lines.length ? lines.slice(-25).map((l) => `+${(l.t / 1000).toFixed(1)}s ${l.text}`).join('\n') : 'No events yet.';
