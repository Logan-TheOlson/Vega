// Tauri has no Node server, so render client-side only (SPA mode via adapter-static).
// See: https://v2.tauri.app/start/frontend/sveltekit/
import '../app.css';

export const ssr = false;
