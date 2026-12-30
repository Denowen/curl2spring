export type TokenKind =
  | 'plain'
  | 'keyword'
  | 'type'
  | 'annotation'
  | 'string'
  | 'number'
  | 'comment'
  | 'method';

export interface HighlightToken {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set([
  'import', 'package', 'public', 'private', 'protected', 'static', 'final',
  'class', 'interface', 'record', 'data', 'fun', 'val', 'var', 'new', 'return',
  'null', 'true', 'false', 'lateinit', 'object', 'void', 'to', 'by', 'override',
  'open', 'abstract', 'extends', 'implements', 'throws', 'throw',
]);

/**
 * Deterministic, zero-dependency syntax tokenizer for Java & Kotlin.
 */
export function tokenizeCode(code: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  let i = 0;

  while (i < code.length) {
    const ch = code[i]!;

    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      const end = code.indexOf('\n', i);
      const slice = end === -1 ? code.slice(i) : code.slice(i, end);
      tokens.push({ kind: 'comment', text: slice });
      i += slice.length;
      continue;
    }

    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      const slice = end === -1 ? code.slice(i) : code.slice(i, end + 2);
      tokens.push({ kind: 'comment', text: slice });
      i += slice.length;
      continue;
    }

    // Text block / raw string `"""..."""`
    if (code.startsWith('"""', i)) {
      let j = i + 3;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code.startsWith('"""', j)) {
          j += 3;
          break;
        }
        j++;
      }
      tokens.push({ kind: 'string', text: code.slice(i, j) });
      i = j;
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === '"') {
          j++;
          break;
        }
        if (code[j] === '\n') break;
        j++;
      }
      tokens.push({ kind: 'string', text: code.slice(i, j) });
      i = j;
      continue;
    }

    // Annotation `@Name`
    if (ch === '@' && /[A-Za-z_]/.test(code[i + 1] ?? '')) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_]/.test(code[j]!)) j++;
      tokens.push({ kind: 'annotation', text: code.slice(i, j) });
      i = j;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[0-9._LlFf]/.test(code[j]!)) j++;
      tokens.push({ kind: 'number', text: code.slice(i, j) });
      i = j;
      continue;
    }

    // Identifier / keyword / type
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_]/.test(code[j]!)) j++;
      const word = code.slice(i, j);
      if (KEYWORDS.has(word)) {
        tokens.push({ kind: 'keyword', text: word });
      } else if (/^[A-Z]/.test(word) && !/^[A-Z0-9_]+$/.test(word)) {
        tokens.push({ kind: 'type', text: word });
      } else if (code[j] === '(' || code[j] === '<') {
        tokens.push({ kind: 'method', text: word });
      } else {
        tokens.push({ kind: 'plain', text: word });
      }
      i = j;
      continue;
    }

    // Group punctuation/whitespace into plain tokens
    let j = i + 1;
    while (
      j < code.length &&
      !/[A-Za-z0-9_@"/]/.test(code[j]!)
    ) {
      j++;
    }
    tokens.push({ kind: 'plain', text: code.slice(i, j) });
    i = j;
  }

  return tokens;
}
