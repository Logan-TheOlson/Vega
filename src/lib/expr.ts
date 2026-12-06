/**
 * Maths as typed in a figure (`2x^2 - 3`, `sin(pi x)`) made into what the plotting library reads (`2*x^2 - 3`, `sin(PI*x)`).
 * Only rewrites what people leave out or spell differently; the library does the evaluating.
 */
import { fromLatex } from './figuretex';

export function normalize(src: string): string {
  let s = (src.includes('\\') ? fromLatex(src) : src).trim().replace(/π/g, 'pi').replace(/\bln\s*\(/g, 'log(');
  // a number or a closing bracket straight before a name or an opening bracket is a product: 2x, 3(x+1), (a)(b), (x)sin(x)
  s = s.replace(/(\d(?![\d.]*e[+-]?\d))(?=[A-Za-z_(])/g, (m, d, off) => (/[A-Za-z_]\d*$/.test(s.slice(0, off)) ? m : d + '*'));
  s = s.replace(/\)(?=[\w(])/g, ')*');
  return s.replace(/\bpi\b/g, 'PI');
}
