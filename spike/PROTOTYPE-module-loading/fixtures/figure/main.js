import { help } from './helper.js';
export function activate(host) {
  let ev;
  try { ev = eval('1+1'); } catch (e) { ev = 'blocked:' + e.name; }
  const st = document.createElement('style');
  st.textContent = 'body{outline:3px solid red}';
  document.head.append(st);
  return { host: host.tag, help: help(), eval: ev, style: getComputedStyle(document.body).outlineWidth };
}
