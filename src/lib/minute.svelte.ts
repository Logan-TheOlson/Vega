/** The minute of the day it is now (0 to 1439), kept up to date for whoever reads it. */
const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
let minute = $state(read());
let started = false;

export function minuteNow(): number {
  // (the timer starts here; the value itself is not set here, which a $derived reading it would not allow)
  if (!started) { started = true; setInterval(() => { minute = read(); }, 30_000); }
  return minute;
}
