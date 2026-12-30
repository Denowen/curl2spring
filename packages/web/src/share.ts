import type { SecretMode, TargetClient, TargetLanguage } from '@curl2spring/core';

export interface ShareableState {
  curl: string;
  target: TargetClient;
  language: TargetLanguage;
  generateDto: boolean;
  secretMode: SecretMode;
  includeImports: boolean;
  includeBeanConfig: boolean;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  let padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) {
    padded += '=';
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeStateToHash(state: ShareableState): string {
  const payload = JSON.stringify({
    c: state.curl,
    t: state.target,
    l: state.language,
    d: state.generateDto ? 1 : 0,
    s: state.secretMode,
    i: state.includeImports ? 1 : 0,
    b: state.includeBeanConfig ? 1 : 0,
  });
  return `#state=${toBase64Url(payload)}`;
}

export function decodeStateFromHash(hash: string): Partial<ShareableState> | null {
  if (!hash || !hash.includes('state=')) return null;
  try {
    const match = hash.match(/state=([A-Za-z0-9\-_]+)/);
    if (!match?.[1]) return null;
    const raw = JSON.parse(fromBase64Url(match[1])) as Record<string, unknown>;
    const result: Partial<ShareableState> = {};
    if (typeof raw.c === 'string') result.curl = raw.c;
    if (raw.t === 'rest-client' || raw.t === 'web-client' || raw.t === 'http-exchange') {
      result.target = raw.t;
    }
    if (raw.l === 'java' || raw.l === 'kotlin') result.language = raw.l;
    if (raw.d === 0 || raw.d === 1) result.generateDto = raw.d === 1;
    if (raw.s === 'env' || raw.s === 'spring-value' || raw.s === 'none') {
      result.secretMode = raw.s;
    }
    if (raw.i === 0 || raw.i === 1) result.includeImports = raw.i === 1;
    if (raw.b === 0 || raw.b === 1) result.includeBeanConfig = raw.b === 1;
    return result;
  } catch {
    return null;
  }
}
