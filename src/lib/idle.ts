/**
 * While Vega is not the window being used (another program is in front, such as a full-screen game), everything that
 * moves in it stands still. The sky's twinkling and the like otherwise keep asking the graphics card for frames that nobody
 * sees, which competes with the game and can leave Vega not responding. (`html.idle` pauses them in app.css.)
 */
type Env = { document: Pick<Document, 'documentElement' | 'hasFocus' | 'addEventListener' | 'removeEventListener' | 'visibilityState'>; addEventListener: Window['addEventListener']; removeEventListener: Window['removeEventListener'] };

/** Starts keeping `html.idle` in step with whether the window is in use; returns what stops it. */
export function watchIdle(env: Env = window): () => void {
  const root = env.document.documentElement;
  const update = () => root.classList.toggle('idle', !env.document.hasFocus() || env.document.visibilityState === 'hidden');
  const events = ['focus', 'blur'] as const;
  for (const e of events) env.addEventListener(e, update);
  env.document.addEventListener('visibilitychange', update);
  update();
  return () => {
    for (const e of events) env.removeEventListener(e, update);
    env.document.removeEventListener('visibilitychange', update);
    root.classList.remove('idle');
  };
}
