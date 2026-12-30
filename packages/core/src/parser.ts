import { tokenizeCurl } from './tokenizer.js';
import type {
  BodyKind,
  Diagnostic,
  FormField,
  KeyValuePair,
  MultipartPart,
  ParsedCookie,
  ParsedCurlRequest,
} from './types.js';
import {
  isLikelyFormUrlEncoded,
  parseFormEncodedPairs,
  tryParseJson,
} from './utils.js';

// Flags that consume the next argument token (short or long)
const FLAGS_WITH_VALUE_SHORT = new Set([
  'X', 'H', 'd', 'F', 'u', 'b', 'A', 'e', 'o', 'w', 'm', 'c', 'D', 'E', 'T', 'U', 'x', 'r', 't', 'K', 'y', 'Y', 'z',
]);

const FLAGS_WITH_VALUE_LONG = new Set([
  'request', 'header', 'data', 'data-raw', 'data-binary', 'data-ascii', 'data-urlencode',
  'json', 'form', 'form-string', 'user', 'oauth2-bearer', 'cookie', 'user-agent', 'referer',
  'url', 'output', 'write-out', 'max-time', 'connect-timeout', 'cookie-jar', 'dump-header',
  'cert', 'key', 'cacert', 'proxy', 'proxy-user', 'resolve', 'interface', 'range', 'upload-file',
  'max-redirs', 'retry', 'retry-delay', 'aws-sigv4', 'config', 'capath',
]);

const BOOLEAN_FLAGS_SHORT = new Set([
  's', 'S', 'v', 'i', 'I', 'G', 'L', 'k', 'f', 'q', 'g', 'N', 'O', 'J', '4', '6', 'B', 'l', 'n', 'p', 'R', 'a', '0',
]);

function parseHeaderLine(raw: string): { name: string; value: string; remove?: boolean } | null {
  const colonIdx = raw.indexOf(':');
  const semiIdx = raw.indexOf(';');

  // Empty header syntax: `-H "Expect;"`
  if (colonIdx === -1 && semiIdx !== -1 && semiIdx === raw.length - 1) {
    const name = raw.slice(0, semiIdx).trim();
    return name ? { name, value: '' } : null;
  }
  if (colonIdx === -1) return null;

  const name = raw.slice(0, colonIdx).trim();
  const value = raw.slice(colonIdx + 1).trim();
  if (!name) return null;

  // Header removal syntax: `-H "Accept:"`
  if (value === '') {
    return { name, value: '', remove: true };
  }
  return { name, value };
}

function parseCookies(raw: string): ParsedCookie[] {
  const cookies: ParsedCookie[] = [];
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const name = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (name) {
      cookies.push({ name, value });
    }
  }
  return cookies;
}

function parseMultipartPart(raw: string, isFormString: boolean): MultipartPart | null {
  const eqIdx = raw.indexOf('=');
  if (eqIdx === -1) return null;

  const name = raw.slice(0, eqIdx).trim();
  let rest = raw.slice(eqIdx + 1);
  if (!name) return null;

  let contentType: string | undefined;
  let filename: string | undefined;

  if (!isFormString) {
    // Parse optional `;type=...;filename=...` metadata
    const segments = rest.split(';');
    rest = segments[0] ?? '';
    for (let i = 1; i < segments.length; i++) {
      const meta = segments[i]!.trim();
      const metaEq = meta.indexOf('=');
      if (metaEq === -1) continue;
      const metaKey = meta.slice(0, metaEq).trim().toLowerCase();
      const metaVal = meta.slice(metaEq + 1).trim().replace(/^["']|["']$/g, '');
      if (metaKey === 'type') contentType = metaVal;
      else if (metaKey === 'filename') filename = metaVal;
    }
  }

  if (!isFormString && (rest.startsWith('@') || rest.startsWith('<'))) {
    const filePath = rest.slice(1).trim();
    return {
      name,
      value: filePath,
      isFile: true,
      filePath,
      contentType,
      filename,
    };
  }

  return {
    name,
    value: rest,
    isFile: false,
    contentType,
    filename,
  };
}

function encodeDataUrlencodeItem(raw: string): { key: string; value: string; isFile?: boolean; filePath?: string } {
  const eqIdx = raw.indexOf('=');
  const atIdx = raw.indexOf('@');

  if (eqIdx !== -1 && (atIdx === -1 || eqIdx < atIdx)) {
    const key = raw.slice(0, eqIdx);
    const value = raw.slice(eqIdx + 1);
    return { key, value };
  }
  if (atIdx !== -1 && (eqIdx === -1 || atIdx < eqIdx)) {
    const key = raw.slice(0, atIdx);
    const filePath = raw.slice(atIdx + 1);
    return { key: key || 'data', value: `@${filePath}`, isFile: true, filePath };
  }
  return { key: '', value: raw };
}

function extractUrlParts(rawUrl: string, diagnostics: Diagnostic[]): {
  url: string;
  baseUrl: string;
  path: string;
  queryParams: KeyValuePair[];
} {
  let candidate = rawUrl.trim();
  if (!candidate) {
    return { url: '', baseUrl: 'https://api.example.com', path: '/', queryParams: [] };
  }

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `http://${candidate}`;
    diagnostics.push({
      severity: 'info',
      message: `URL had no scheme; assumed "${candidate}".`,
    });
  }

  try {
    const parsed = new URL(candidate);
    const queryParams: KeyValuePair[] = [];
    parsed.searchParams.forEach((value, key) => {
      queryParams.push({ key, value });
    });
    return {
      url: parsed.toString(),
      baseUrl: parsed.origin,
      path: parsed.pathname || '/',
      queryParams,
    };
  } catch {
    diagnostics.push({
      severity: 'error',
      message: `Invalid URL: "${rawUrl}".`,
    });
    return {
      url: rawUrl,
      baseUrl: 'https://api.example.com',
      path: '/',
      queryParams: [],
    };
  }
}

export function parseCurl(input: string): ParsedCurlRequest {
  const { tokens, diagnostics: tokDiagnostics } = tokenizeCurl(input);
  const diagnostics: Diagnostic[] = [...tokDiagnostics];

  const empty: ParsedCurlRequest = {
    rawUrl: '',
    url: '',
    baseUrl: 'https://api.example.com',
    path: '/',
    queryParams: [],
    method: 'GET',
    headers: [],
    cookies: [],
    bodyKind: 'none',
    formFields: [],
    multipartParts: [],
    followRedirects: false,
    insecure: false,
    diagnostics,
  };

  if (tokens.length === 0) {
    diagnostics.push({
      severity: 'error',
      message: 'Paste a cURL command to convert.',
    });
    return empty;
  }

  let idx = 0;
  const first = tokens[0]!;
  if (/^curl(\.exe)?$/i.test(first)) {
    idx = 1;
  } else if (first.includes('/') && !first.startsWith('-')) {
    // Allow pasting bare URL or flags without leading `curl`
    diagnostics.push({
      severity: 'info',
      message: 'Missing leading "curl" command; parsed input directly.',
    });
  } else if (!first.startsWith('-')) {
    diagnostics.push({
      severity: 'warning',
      message: `Command starts with "${first}" instead of "curl"; attempting to parse anyway.`,
    });
    idx = 1;
  }

  let explicitMethod: string | undefined;
  let forceGet = false;
  let forceHead = false;
  let usedJsonFlag = false;
  let rawUrl = '';
  let followRedirects = false;
  let insecure = false;
  let bodyFilePath: string | undefined;
  let bearerToken: string | undefined;
  let basicAuth: { username: string; password: string } | undefined;

  const headers: KeyValuePair[] = [];
  const cookies: ParsedCookie[] = [];
  const rawDataItems: string[] = [];
  const urlencodedItems: Array<{ key: string; value: string; isFile?: boolean; filePath?: string }> = [];
  const multipartParts: MultipartPart[] = [];

  const upsertHeader = (name: string, value: string, remove = false) => {
    const lower = name.toLowerCase();
    const existingIdx = headers.findIndex((h) => h.key.toLowerCase() === lower);
    if (remove) {
      if (existingIdx !== -1) headers.splice(existingIdx, 1);
      return;
    }
    if (existingIdx !== -1) {
      headers[existingIdx] = { key: headers[existingIdx]!.key, value };
    } else {
      headers.push({ key: name, value });
    }
  };

  const applyFlag = (flagName: string, isShort: boolean, getValue: () => string | undefined) => {
    const needVal = () => {
      const val = getValue();
      if (val === undefined) {
        diagnostics.push({
          severity: 'warning',
          message: `Flag "${isShort ? '-' : '--'}${flagName}" expects a value.`,
        });
      }
      return val;
    };

    switch (isShort ? `-${flagName}` : `--${flagName}`) {
      case '-X':
      case '--request': {
        const val = needVal();
        if (val) explicitMethod = val.trim().toUpperCase();
        break;
      }
      case '-H':
      case '--header': {
        const val = needVal();
        if (!val) break;
        const parsed = parseHeaderLine(val);
        if (!parsed) {
          diagnostics.push({
            severity: 'warning',
            message: `Ignored malformed header: "${val}".`,
          });
          break;
        }
        const lower = parsed.name.toLowerCase();
        if (lower === 'cookie' && !parsed.remove) {
          cookies.push(...parseCookies(parsed.value));
        } else if (lower === 'authorization' && !parsed.remove && /^bearer\s+/i.test(parsed.value)) {
          bearerToken = parsed.value.replace(/^bearer\s+/i, '').trim();
        } else if (lower === 'authorization' && !parsed.remove && /^basic\s+/i.test(parsed.value)) {
          const encoded = parsed.value.replace(/^basic\s+/i, '').trim();
          const decoded = tryDecodeBase64(encoded);
          if (decoded && decoded.includes(':')) {
            const sep = decoded.indexOf(':');
            basicAuth = { username: decoded.slice(0, sep), password: decoded.slice(sep + 1) };
          } else {
            upsertHeader(parsed.name, parsed.value);
          }
        } else {
          upsertHeader(parsed.name, parsed.value, parsed.remove);
        }
        break;
      }
      case '-d':
      case '--data':
      case '--data-raw':
      case '--data-binary':
      case '--data-ascii': {
        const val = needVal();
        if (val === undefined) break;
        if (flagName !== 'data-raw' && val.startsWith('@') && val.length > 1) {
          bodyFilePath = val.slice(1).trim();
          diagnostics.push({
            severity: 'info',
            message: `Body references local file "${bodyFilePath}".`,
          });
        } else {
          rawDataItems.push(val);
        }
        break;
      }
      case '--data-urlencode': {
        const val = needVal();
        if (val === undefined) break;
        urlencodedItems.push(encodeDataUrlencodeItem(val));
        break;
      }
      case '--json': {
        const val = needVal();
        if (val === undefined) break;
        usedJsonFlag = true;
        if (val.startsWith('@') && val.length > 1) {
          bodyFilePath = val.slice(1).trim();
        } else {
          rawDataItems.push(val);
        }
        if (!headers.some((h) => h.key.toLowerCase() === 'content-type')) {
          upsertHeader('Content-Type', 'application/json');
        }
        if (!headers.some((h) => h.key.toLowerCase() === 'accept')) {
          upsertHeader('Accept', 'application/json');
        }
        break;
      }
      case '-F':
      case '--form':
      case '--form-string': {
        const val = needVal();
        if (!val) break;
        const part = parseMultipartPart(val, flagName === 'form-string');
        if (part) {
          multipartParts.push(part);
        } else {
          diagnostics.push({
            severity: 'warning',
            message: `Ignored malformed multipart field: "${val}".`,
          });
        }
        break;
      }
      case '-u':
      case '--user': {
        const val = needVal();
        if (val === undefined) break;
        const colonIdx = val.indexOf(':');
        if (colonIdx === -1) {
          basicAuth = { username: val, password: '' };
        } else {
          basicAuth = { username: val.slice(0, colonIdx), password: val.slice(colonIdx + 1) };
        }
        break;
      }
      case '--oauth2-bearer': {
        const val = needVal();
        if (val !== undefined) bearerToken = val.trim();
        break;
      }
      case '-G':
      case '--get': {
        forceGet = true;
        break;
      }
      case '-I':
      case '--head': {
        forceHead = true;
        break;
      }
      case '-b':
      case '--cookie': {
        const val = needVal();
        if (!val) break;
        if (val.includes('=')) {
          cookies.push(...parseCookies(val));
        } else {
          diagnostics.push({
            severity: 'info',
            message: `Cookie flag references file "${val}"; skipped file load.`,
          });
        }
        break;
      }
      case '-A':
      case '--user-agent': {
        const val = needVal();
        if (val !== undefined) upsertHeader('User-Agent', val);
        break;
      }
      case '-e':
      case '--referer': {
        const val = needVal();
        if (val !== undefined) upsertHeader('Referer', val);
        break;
      }
      case '--url': {
        const val = needVal();
        if (val) rawUrl = val;
        break;
      }
      case '-L':
      case '--location': {
        followRedirects = true;
        diagnostics.push({
          severity: 'info',
          message: 'cURL used -L/--location. Configure your HTTP client to follow redirects if needed.',
        });
        break;
      }
      case '-k':
      case '--insecure': {
        insecure = true;
        diagnostics.push({
          severity: 'warning',
          message: 'cURL used -k/--insecure (TLS verification disabled). Generated Spring code keeps TLS verification enabled.',
        });
        break;
      }
      case '-o':
      case '--output':
      case '-w':
      case '--write-out':
      case '-m':
      case '--max-time':
      case '--connect-timeout':
      case '-c':
      case '--cookie-jar':
      case '-D':
      case '--dump-header':
      case '--resolve':
      case '-x':
      case '--proxy':
      case '-U':
      case '--proxy-user':
      case '-E':
      case '--cert':
      case '--key':
      case '--cacert':
      case '--capath':
      case '-T':
      case '--upload-file':
      case '-r':
      case '--range':
      case '--max-redirs':
      case '--retry':
      case '--retry-delay':
      case '--interface':
      case '--aws-sigv4':
      case '-K':
      case '--config': {
        // Consume value for recognized transport/output flags
        const val = needVal();
        if ((flagName === 'm' || flagName === 'max-time' || flagName === 'connect-timeout') && val) {
          diagnostics.push({
            severity: 'info',
            message: `Timeout flag (--${flagName} ${val}) noted; configure timeouts on your Spring request factory.`,
          });
        }
        break;
      }
      case '-s':
      case '--silent':
      case '-S':
      case '--show-error':
      case '-v':
      case '--verbose':
      case '-i':
      case '--include':
      case '--compressed':
      case '--http2':
      case '--http1.1':
      case '--http3':
      case '-f':
      case '--fail':
      case '--fail-with-body':
      case '-q':
      case '-g':
      case '--globoff':
      case '-N':
      case '--no-buffer':
      case '-O':
      case '--remote-name':
      case '-J':
      case '--remote-header-name':
      case '-4':
      case '-6':
      case '--tlsv1.2':
      case '--tlsv1.3':
      case '--tr-encoding':
      case '--raw':
        // Ignored gracefully
        break;
      default: {
        // Check if unknown flag is long
        if (!isShort) {
          diagnostics.push({
            severity: 'info',
            message: `Ignored unsupported cURL flag: "--${flagName}".`,
          });
        } else {
          diagnostics.push({
            severity: 'info',
            message: `Ignored unsupported cURL flag: "-${flagName}".`,
          });
        }
        break;
      }
    }
  };

  while (idx < tokens.length) {
    const tok = tokens[idx]!;

    if (tok === '--') {
      idx++;
      if (idx < tokens.length && !rawUrl) {
        rawUrl = tokens[idx]!;
      }
      break;
    }

    if (tok.startsWith('--')) {
      const eqIdx = tok.indexOf('=');
      if (eqIdx !== -1) {
        const name = tok.slice(2, eqIdx);
        const inlineVal = tok.slice(eqIdx + 1);
        applyFlag(name, false, () => inlineVal);
      } else {
        const name = tok.slice(2);
        const consumes = FLAGS_WITH_VALUE_LONG.has(name);
        applyFlag(name, false, () => {
          if (consumes && idx + 1 < tokens.length) {
            idx++;
            return tokens[idx];
          }
          return undefined;
        });
      }
      idx++;
      continue;
    }

    if (tok.startsWith('-') && tok.length > 1) {
      const cluster = tok.slice(1);
      for (let c = 0; c < cluster.length; c++) {
        const ch = cluster[c]!;
        if (FLAGS_WITH_VALUE_SHORT.has(ch)) {
          const inlineRest = cluster.slice(c + 1);
          if (inlineRest.length > 0) {
            applyFlag(ch, true, () => inlineRest);
          } else {
            applyFlag(ch, true, () => {
              if (idx + 1 < tokens.length) {
                idx++;
                return tokens[idx];
              }
              return undefined;
            });
          }
          break; // Rest of cluster was consumed as value
        }
        if (BOOLEAN_FLAGS_SHORT.has(ch)) {
          applyFlag(ch, true, () => undefined);
        } else {
          applyFlag(ch, true, () => undefined);
        }
      }
      idx++;
      continue;
    }

    // Positional token: treat first non-flag token as URL
    if (!rawUrl) {
      rawUrl = tok;
    } else if (/^https?:\/\//i.test(tok)) {
      rawUrl = tok;
    } else {
      diagnostics.push({
        severity: 'warning',
        message: `Ignored unexpected positional argument: "${tok}".`,
      });
    }
    idx++;
  }

  if (!rawUrl) {
    diagnostics.push({
      severity: 'error',
      message: 'No URL found in cURL command.',
    });
    return { ...empty, diagnostics };
  }

  const { url, baseUrl, path, queryParams } = extractUrlParts(rawUrl, diagnostics);

  // Determine HTTP method
  const hasAnyData = rawDataItems.length > 0 || urlencodedItems.length > 0 || Boolean(bodyFilePath);
  const hasMultipart = multipartParts.length > 0;
  let method: string;
  if (explicitMethod) {
    method = explicitMethod;
  } else if (forceHead) {
    method = 'HEAD';
  } else if (forceGet) {
    method = 'GET';
  } else if (usedJsonFlag || hasAnyData || hasMultipart) {
    method = 'POST';
  } else {
    method = 'GET';
  }

  // Handle `-G/--get`: append data & data-urlencode parameters to query string
  const formFields: FormField[] = [];
  let bodyKind: BodyKind = 'none';
  let rawBody: string | undefined;
  let jsonBody: unknown;

  if (forceGet && (rawDataItems.length > 0 || urlencodedItems.length > 0)) {
    for (const d of rawDataItems) {
      for (const pair of parseFormEncodedPairs(d)) {
        queryParams.push(pair);
      }
    }
    for (const item of urlencodedItems) {
      queryParams.push({ key: item.key || 'data', value: item.value });
    }
  } else if (hasMultipart) {
    bodyKind = 'multipart';
  } else if (bodyFilePath && rawDataItems.length === 0 && urlencodedItems.length === 0) {
    bodyKind = 'file';
  } else if (urlencodedItems.length > 0 || rawDataItems.length > 0) {
    const combinedRaw = rawDataItems.join('&');
    const explicitCt = headers.find((h) => h.key.toLowerCase() === 'content-type')?.value.toLowerCase();

    if (urlencodedItems.length > 0 && rawDataItems.length === 0) {
      bodyKind = 'form';
      for (const item of urlencodedItems) {
        formFields.push(item);
      }
    } else if (usedJsonFlag || explicitCt?.includes('application/json') || explicitCt?.includes('+json')) {
      rawBody = combinedRaw;
      const parsed = tryParseJson(combinedRaw);
      if (parsed.ok) {
        bodyKind = 'json';
        jsonBody = parsed.value;
      } else {
        bodyKind = 'raw';
        diagnostics.push({
          severity: 'warning',
          message: 'Content-Type is JSON, but the request body could not be parsed as valid JSON. Emitting as raw string.',
        });
      }
    } else if (explicitCt?.includes('application/x-www-form-urlencoded')) {
      bodyKind = 'form';
      for (const d of rawDataItems) {
        for (const pair of parseFormEncodedPairs(d)) {
          formFields.push(pair);
        }
      }
      for (const item of urlencodedItems) {
        formFields.push(item);
      }
    } else {
      // Infer JSON vs form-urlencoded when Content-Type is omitted
      const jsonAttempt = tryParseJson(combinedRaw);
      if (jsonAttempt.ok) {
        bodyKind = 'json';
        rawBody = combinedRaw;
        jsonBody = jsonAttempt.value;
        if (!explicitCt) {
          diagnostics.push({
            severity: 'info',
            message: 'Inferred Content-Type: application/json from request body.',
          });
        }
      } else if (isLikelyFormUrlEncoded(combinedRaw) || urlencodedItems.length > 0) {
        bodyKind = 'form';
        if (combinedRaw) {
          for (const pair of parseFormEncodedPairs(combinedRaw)) {
            formFields.push(pair);
          }
        }
        for (const item of urlencodedItems) {
          formFields.push(item);
        }
      } else {
        bodyKind = 'raw';
        rawBody = combinedRaw;
      }
    }
  }

  // Extract normalized Content-Type and Accept
  let contentType = headers.find((h) => h.key.toLowerCase() === 'content-type')?.value;
  if (!contentType) {
    if (bodyKind === 'json') contentType = 'application/json';
    else if (bodyKind === 'form') contentType = 'application/x-www-form-urlencoded';
    else if (bodyKind === 'multipart') contentType = 'multipart/form-data';
  }
  const accept = headers.find((h) => h.key.toLowerCase() === 'accept')?.value;

  return {
    rawUrl,
    url,
    baseUrl,
    path,
    queryParams,
    method,
    headers,
    cookies,
    basicAuth,
    bearerToken,
    contentType,
    accept,
    bodyKind,
    rawBody,
    jsonBody,
    bodyFilePath,
    formFields,
    multipartParts,
    followRedirects,
    insecure,
    diagnostics,
  };
}

function tryDecodeBase64(encoded: string): string | null {
  try {
    if (typeof atob === 'function') {
      return atob(encoded);
    }
    return null;
  } catch {
    return null;
  }
}
