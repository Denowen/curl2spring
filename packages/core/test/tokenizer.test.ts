import { describe, expect, it } from 'vitest';
import { tokenizeCurl } from '@curl2spring/core';

describe('tokenizeCurl', () => {
  it('tokenizes simple curl command', () => {
    const res = tokenizeCurl('curl https://api.example.com/users');
    expect(res.tokens).toEqual(['curl', 'https://api.example.com/users']);
    expect(res.diagnostics).toEqual([]);
  });

  it('handles single quotes literally', () => {
    const res = tokenizeCurl(`curl -d '{"msg": "it works $HOME \\\\ raw"}' https://example.com`);
    expect(res.tokens).toEqual(['curl', '-d', '{"msg": "it works $HOME \\\\ raw"}', 'https://example.com']);
  });

  it('handles double quotes with escaped characters', () => {
    const res = tokenizeCurl(`curl -H "X-Msg: hello \\"world\\" \\\\" https://example.com`);
    expect(res.tokens).toEqual(['curl', '-H', 'X-Msg: hello "world" \\', 'https://example.com']);
  });

  it('handles ANSI-C quoting', () => {
    const res = tokenizeCurl(`curl -d $'line1\\nline2\\t\\x41\\u0042' https://example.com`);
    expect(res.tokens).toEqual(['curl', '-d', 'line1\nline2\tAB', 'https://example.com']);
  });

  it('concatenates adjacent quoted segments', () => {
    const res = tokenizeCurl(`curl -d 'hello '"world"\\! https://example.com`);
    expect(res.tokens).toEqual(['curl', '-d', 'hello world!', 'https://example.com']);
  });

  it('joins bash backslash multiline continuations', () => {
    const res = tokenizeCurl(`curl -X POST \\\n  -H "Accept: application/json" \\\n  https://api.example.com`);
    expect(res.tokens).toEqual(['curl', '-X', 'POST', '-H', 'Accept: application/json', 'https://api.example.com']);
  });

  it('joins PowerShell backtick continuations', () => {
    const res = tokenizeCurl("curl.exe -X GET `\n  -H \"Accept: application/json\" `\n  https://api.example.com");
    expect(res.tokens).toEqual(['curl.exe', '-X', 'GET', '-H', 'Accept: application/json', 'https://api.example.com']);
  });

  it('joins Windows CMD caret continuations', () => {
    const res = tokenizeCurl('curl -X GET ^\r\n  -H "Accept: application/json" ^\r\n  https://api.example.com');
    expect(res.tokens).toEqual(['curl', '-X', 'GET', '-H', 'Accept: application/json', 'https://api.example.com']);
  });

  it('strips leading shell prompt and full-line comments', () => {
    const res = tokenizeCurl('# comment line\n$ curl https://api.example.com/health');
    expect(res.tokens).toEqual(['curl', 'https://api.example.com/health']);
  });

  it('preserves #-prefixed lines inside multiline quoted payloads', () => {
    const res = tokenizeCurl("# leading comment\ncurl -d 'line1\n# Heading\nline3' https://api.example.com/docs");
    expect(res.tokens).toEqual(['curl', '-d', 'line1\n# Heading\nline3', 'https://api.example.com/docs']);
  });

  it('reports unclosed single quote as error', () => {
    const res = tokenizeCurl(`curl -d 'unclosed https://example.com`);
    expect(res.diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });

  it('reports unclosed double quote as error', () => {
    const res = tokenizeCurl(`curl -H "Authorization: Bearer abc https://example.com`);
    expect(res.diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });
});
