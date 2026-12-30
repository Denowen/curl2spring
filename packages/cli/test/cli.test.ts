import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_ENTRY = path.resolve(__dirname, '../dist/index.js');

describe('curl2spring CLI', () => {
  it('prints version with --version', () => {
    const out = execFileSync(process.execPath, [CLI_ENTRY, '--version'], { encoding: 'utf8' });
    expect(out.trim()).toBe('0.1.0');
  });

  it('converts cURL piped via stdin into @HttpExchange Kotlin code', () => {
    const out = execFileSync(
      process.execPath,
      [CLI_ENTRY, '--target', 'http-exchange', '--lang', 'kotlin', '--no-bean'],
      {
        input: `curl -X POST https://api.example.com/v1/items -H "Content-Type: application/json" -d '{"name":"widget"}'`,
        encoding: 'utf8',
      },
    );
    expect(out).toContain('@HttpExchange("/v1")');
    expect(out).toContain('interface ExampleClient');
    expect(out).toContain('data class CreateItemRequest(');
  });

  it('converts positional cURL command into RestClient Java code', () => {
    const out = execFileSync(
      process.execPath,
      [CLI_ENTRY, '-t', 'rest-client', 'curl https://api.github.com/zen'],
      { encoding: 'utf8' },
    );
    expect(out).toContain('RestClient.builder()');
    expect(out).toContain('.uri("/zen")');
  });

  it('does not swallow curl flags like -v or -f when passed unquoted after curl', () => {
    const out = execFileSync(
      process.execPath,
      [CLI_ENTRY, '-t', 'rest-client', 'curl', '-v', '-f', 'https://api.example.com/ping'],
      { encoding: 'utf8' },
    );
    expect(out).toContain('RestClient.builder()');
    expect(out).toContain('.uri("/ping")');
    expect(out.trim()).not.toBe('0.1.0');
  });
});
