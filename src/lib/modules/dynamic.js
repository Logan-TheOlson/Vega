// In plain JavaScript on purpose: the build tools keep this comment here, but strip it from TypeScript files.
/** Loads a module's script from its URL (not a file the build knows about). */
export const importModule = (url) => import(/* @vite-ignore */ url);
