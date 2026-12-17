// tools/strip-comments.mjs — drops comments from a JS module for the shipped page (ship item 8: the first download
// stays inside its 1 MB budget while ETSAO, the mute switch and the portal adapter are added). Comments in the
// sources are kept: only the bundled copy is stripped. A small scanner tracks strings, template literals (with
// ${} nesting) and regex literals, so `//` inside any of them is never touched. Code is never rewritten: a comment
// becomes nothing (a block comment becomes one space), and lines left empty are dropped.
const REGEX_AFTER = new Set('(,=:[!&|?{};+-*%<>~^'.split(''));
const REGEX_WORDS = /(?:^|[^\w$])(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$/;

export function stripComments(src) {
  let out = '', i = 0, last = '';          // last: the previous significant code character
  const stack = [];                          // template nesting: brace depth at each ${
  let depth = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) throw new Error('unclosed block comment'); i = e + 2; out += ' '; continue; }
    if (c === '\'' || c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; if (src[j] === '\n') throw new Error('newline in string'); j++; }
      out += src.slice(i, j + 1); i = j + 1; last = c; continue;
    }
    if (c === '`' || (c === '}' && stack.length && depth === stack[stack.length - 1])) {
      if (c === '}') stack.pop();
      let j = i + 1;
      for (;;) {
        if (j >= n) throw new Error('unclosed template');
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '`') { j++; break; }
        if (src[j] === '$' && src[j + 1] === '{') { j += 2; stack.push(depth); break; }
        j++;
      }
      out += src.slice(i, j); i = j; last = '`'; continue;
    }
    if (c === '/') {
      const before = out.replace(/\s+$/, '');
      const isRegex = !before || REGEX_AFTER.has(before[before.length - 1]) || REGEX_WORDS.test(before.slice(-12));
      if (isRegex) {
        let j = i + 1, cls = false;
        while (j < n && (cls || src[j] !== '/')) {
          if (src[j] === '\\') j++;
          else if (src[j] === '[') cls = true;
          else if (src[j] === ']') cls = false;
          else if (src[j] === '\n') throw new Error('newline in regex');
          j++;
        }
        j++;
        while (j < n && /[a-z]/.test(src[j])) j++;
        out += src.slice(i, j); i = j; last = '/'; continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    out += c; i++;
    if (!/\s/.test(c)) last = c;
  }
  if (stack.length || depth !== 0) throw new Error('unbalanced braces');
  return out.split('\n').map(l => l.replace(/[ \t]+$/, '')).filter(l => l.trim()).join('\n') + '\n';
}
