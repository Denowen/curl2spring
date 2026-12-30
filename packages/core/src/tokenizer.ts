import type { Diagnostic } from './types.js';

export interface TokenizeResult {
  tokens: string[];
  diagnostics: Diagnostic[];
}

/**
 * Pre-normalizes multiline shell continuations (`\`, PowerShell backtick, CMD `^`),
 * strips leading shell prompt markers (`$ `, `> `), and drops full-line `#` comments.
 */
function preprocess(input: string): string {
  let normalized = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Strip only leading comment/blank lines so `#` inside multiline quoted payloads is preserved
  const lines = normalized.split('\n');
  while (lines.length > 0 && /^\s*(#|$)/.test(lines[0]!)) {
    lines.shift();
  }
  normalized = lines.join('\n');

  // Handle line continuations: bash `\`, PowerShell `` ` ``, Windows CMD `^`
  normalized = normalized
    .replace(/\\[ \t]*\n/g, ' ')
    .replace(/`[ \t]*\n/g, ' ')
    .replace(/\^[ \t]*\n/g, ' ');

  // Strip leading shell prompt if present (e.g. `$ curl ...` or `> curl ...`)
  normalized = normalized.replace(/^\s*(?:\$|PS\s+[^>]+>|C:\\[^>]+>|>(?=\s))\s+/, '');

  return normalized.trim();
}

function readAnsiCEscape(src: string, startIndex: number): { char: string; nextIndex: number } {
  const ch = src[startIndex];
  if (ch === undefined) return { char: '', nextIndex: startIndex };

  switch (ch) {
    case 'n': return { char: '\n', nextIndex: startIndex + 1 };
    case 'r': return { char: '\r', nextIndex: startIndex + 1 };
    case 't': return { char: '\t', nextIndex: startIndex + 1 };
    case 'b': return { char: '\b', nextIndex: startIndex + 1 };
    case 'f': return { char: '\f', nextIndex: startIndex + 1 };
    case 'v': return { char: '\v', nextIndex: startIndex + 1 };
    case 'a': return { char: '\x07', nextIndex: startIndex + 1 };
    case 'e':
    case 'E': return { char: '\x1b', nextIndex: startIndex + 1 };
    case '\\': return { char: '\\', nextIndex: startIndex + 1 };
    case "'": return { char: "'", nextIndex: startIndex + 1 };
    case '"': return { char: '"', nextIndex: startIndex + 1 };
    case '?': return { char: '?', nextIndex: startIndex + 1 };
    case 'x': {
      const hex = src.slice(startIndex + 1, startIndex + 3);
      if (/^[0-9a-fA-F]{1,2}$/.test(hex)) {
        return { char: String.fromCharCode(parseInt(hex, 16)), nextIndex: startIndex + 1 + hex.length };
      }
      return { char: 'x', nextIndex: startIndex + 1 };
    }
    case 'u': {
      const hex = src.slice(startIndex + 1, startIndex + 5);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        return { char: String.fromCharCode(parseInt(hex, 16)), nextIndex: startIndex + 5 };
      }
      return { char: 'u', nextIndex: startIndex + 1 };
    }
    default:
      return { char: ch, nextIndex: startIndex + 1 };
  }
}

export function tokenizeCurl(input: string): TokenizeResult {
  const diagnostics: Diagnostic[] = [];
  const src = preprocess(input);
  const tokens: string[] = [];

  if (!src) {
    return { tokens, diagnostics };
  }

  let i = 0;
  while (i < src.length) {
    // Skip whitespace
    while (i < src.length && /\s/.test(src[i]!)) {
      i++;
    }
    if (i >= src.length) break;

    let current = '';
    let hasToken = false;

    while (i < src.length && !/\s/.test(src[i]!)) {
      const ch = src[i]!;

      if (ch === '$' && src[i + 1] === "'") {
        // ANSI-C quoting: $'...'
        hasToken = true;
        i += 2;
        let closed = false;
        while (i < src.length) {
          const c = src[i]!;
          if (c === "'") {
            closed = true;
            i++;
            break;
          }
          if (c === '\\' && i + 1 < src.length) {
            const esc = readAnsiCEscape(src, i + 1);
            current += esc.char;
            i = esc.nextIndex;
          } else {
            current += c;
            i++;
          }
        }
        if (!closed) {
          diagnostics.push({
            severity: 'error',
            message: "Unclosed ANSI-C quote ($'...') in cURL command.",
          });
        }
      } else if (ch === "'") {
        // Single quotes: literal content
        hasToken = true;
        i++;
        let closed = false;
        while (i < src.length) {
          const c = src[i]!;
          if (c === "'") {
            closed = true;
            i++;
            break;
          }
          current += c;
          i++;
        }
        if (!closed) {
          diagnostics.push({
            severity: 'error',
            message: "Unclosed single quote (') in cURL command.",
          });
        }
      } else if (ch === '"') {
        // Double quotes: allow \" \\ \$ \` escapes
        hasToken = true;
        i++;
        let closed = false;
        while (i < src.length) {
          const c = src[i]!;
          if (c === '"') {
            closed = true;
            i++;
            break;
          }
          if (c === '\\' && i + 1 < src.length) {
            const next = src[i + 1]!;
            if (next === '"' || next === '\\' || next === '$' || next === '`') {
              current += next;
              i += 2;
            } else {
              current += c;
              i++;
            }
          } else {
            current += c;
            i++;
          }
        }
        if (!closed) {
          diagnostics.push({
            severity: 'error',
            message: 'Unclosed double quote (") in cURL command.',
          });
        }
      } else if (ch === '\\' && i + 1 < src.length) {
        hasToken = true;
        current += src[i + 1]!;
        i += 2;
      } else {
        hasToken = true;
        current += ch;
        i++;
      }
    }

    if (hasToken) {
      tokens.push(current);
    }
  }

  return { tokens, diagnostics };
}
