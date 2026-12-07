/** The minute of the day it is now (0 to 1439), kept up to date for whoever reads it. */
let minute = $state(0);
let started = false;
const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

export function minuteNow(): number {
  if (!started) { started = true; minute = read(); setInterval(() => { minute = read(); }, 30_000); }
  return minute;
}
