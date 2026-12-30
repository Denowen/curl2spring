import { describe, expect, it } from 'vitest';
import { parseCurl } from '@curl2spring/core';

describe('parseCurl', () => {
  it('parses basic GET request', () => {
    const req = parseCurl('curl https://api.github.com/users/octocat');
    expect(req.method).toBe('GET');
    expect(req.baseUrl).toBe('https://api.github.com');
    expect(req.path).toBe('/users/octocat');
    expect(req.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });

  it('handles short flag clustering and inline values', () => {
    const req = parseCurl(`curl -sSLXPUT -H"Content-Type: application/json" -uadmin:secret https://api.example.com/items/1`);
    expect(req.method).toBe('PUT');
    expect(req.followRedirects).toBe(true);
    expect(req.contentType).toBe('application/json');
    expect(req.basicAuth).toEqual({ username: 'admin', password: 'secret' });
  });

  it('supports Stripe-style empty password basic auth', () => {
    const req = parseCurl('curl https://api.stripe.com/v1/charges -u sk_test_123:');
    expect(req.basicAuth).toEqual({ username: 'sk_test_123', password: '' });
  });

  it('extracts bearer token from Authorization header and --oauth2-bearer', () => {
    const r1 = parseCurl('curl -H "Authorization: Bearer tok_abc" https://api.example.com');
    expect(r1.bearerToken).toBe('tok_abc');
    const r2 = parseCurl('curl --oauth2-bearer tok_xyz https://api.example.com');
    expect(r2.bearerToken).toBe('tok_xyz');
  });

  it('decodes Basic Authorization header automatically', () => {
    const req = parseCurl('curl -H "Authorization: Basic dXNlcjpwYXNz" https://api.example.com');
    expect(req.basicAuth).toEqual({ username: 'user', password: 'pass' });
  });

  it('combines multiple -d flags as form data', () => {
    const req = parseCurl('curl https://api.stripe.com/v1/customers -d name=Alice -d email=alice@example.com');
    expect(req.method).toBe('POST');
    expect(req.bodyKind).toBe('form');
    expect(req.formFields).toEqual([
      { key: 'name', value: 'Alice' },
      { key: 'email', value: 'alice@example.com' },
    ]);
  });

  it('handles --data-urlencode and -G/--get preserving duplicate query params', () => {
    const req = parseCurl(
      `curl -G https://api.example.com/search --data-urlencode "q=spring boot" --data-urlencode "tag=java" --data-urlencode "tag=kotlin"`,
    );
    expect(req.method).toBe('GET');
    expect(req.bodyKind).toBe('none');
    expect(req.queryParams).toEqual([
      { key: 'q', value: 'spring boot' },
      { key: 'tag', value: 'java' },
      { key: 'tag', value: 'kotlin' },
    ]);
  });

  it('handles --json shortcut setting POST, Content-Type, Accept, and json body', () => {
    const req = parseCurl(`curl --json '{"hello":"spring"}' https://api.example.com/greet`);
    expect(req.method).toBe('POST');
    expect(req.contentType).toBe('application/json');
    expect(req.accept).toBe('application/json');
    expect(req.bodyKind).toBe('json');
    expect(req.jsonBody).toEqual({ hello: 'spring' });
  });

  it('parses multipart -F with files, mime types, filenames, and --form-string', () => {
    const req = parseCurl(
      `curl -F "file=@./doc.pdf;type=application/pdf;filename=report.pdf" --form-string "note=@literal" https://api.example.com/upload`,
    );
    expect(req.method).toBe('POST');
    expect(req.bodyKind).toBe('multipart');
    expect(req.multipartParts).toEqual([
      {
        name: 'file',
        value: './doc.pdf',
        isFile: true,
        filePath: './doc.pdf',
        contentType: 'application/pdf',
        filename: 'report.pdf',
      },
      {
        name: 'note',
        value: '@literal',
        isFile: false,
      },
    ]);
  });

  it('parses cookies from both -b and Cookie header', () => {
    const req = parseCurl(
      `curl -b "sid=123; lang=en" -H "Cookie: theme=dark" https://api.example.com/me`,
    );
    expect(req.cookies).toEqual([
      { name: 'sid', value: '123' },
      { name: 'lang', value: 'en' },
      { name: 'theme', value: 'dark' },
    ]);
  });

  it('parses -A, -e, -I, and --url', () => {
    const req = parseCurl(`curl -I -A "MyAgent/1.0" -e "https://ref.example.com" --url https://api.example.com/ping`);
    expect(req.method).toBe('HEAD');
    expect(req.headers).toContainEqual({ key: 'User-Agent', value: 'MyAgent/1.0' });
    expect(req.headers).toContainEqual({ key: 'Referer', value: 'https://ref.example.com' });
  });

  it('defaults missing URL scheme to http:// with info diagnostic', () => {
    const req = parseCurl('curl localhost:8080/actuator/health');
    expect(req.baseUrl).toBe('http://localhost:8080');
    expect(req.path).toBe('/actuator/health');
    expect(req.diagnostics.some((d) => d.severity === 'info')).toBe(true);
  });

  it('warns on -k/--insecure TLS bypass flag', () => {
    const req = parseCurl('curl -k https://self-signed.local/api');
    expect(req.insecure).toBe(true);
    expect(req.diagnostics.some((d) => d.severity === 'warning' && d.message.includes('TLS'))).toBe(true);
  });

  it('removes headers when using empty colon syntax', () => {
    const req = parseCurl('curl -H "X-Foo: bar" -H "X-Foo:" https://api.example.com');
    expect(req.headers.some((h) => h.key.toLowerCase() === 'x-foo')).toBe(false);
  });

  it('reports error when input is empty or missing URL', () => {
    expect(parseCurl('').diagnostics.some((d) => d.severity === 'error')).toBe(true);
    expect(parseCurl('curl -X POST').diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });

  it('handles --data-binary @file as file body', () => {
    const req = parseCurl('curl --data-binary @payload.bin https://api.example.com/upload');
    expect(req.bodyKind).toBe('file');
    expect(req.bodyFilePath).toBe('payload.bin');
  });
});
