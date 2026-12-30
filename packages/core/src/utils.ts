import type { ParsedCurlRequest, TargetLanguage } from './types.js';

const JAVA_KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
  'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
  'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements',
  'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new',
  'package', 'private', 'protected', 'public', 'return', 'short', 'static',
  'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws',
  'transient', 'try', 'void', 'volatile', 'while', 'record', 'sealed',
  'permits', 'var', 'yield', 'true', 'false', 'null',
]);

const KOTLIN_KEYWORDS = new Set([
  'as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun',
  'if', 'in', 'interface', 'is', 'null', 'object', 'package', 'return',
  'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val',
  'var', 'when', 'while', 'by', 'catch', 'constructor', 'delegate', 'dynamic',
  'field', 'file', 'finally', 'get', 'import', 'init', 'param', 'property',
  'receiver', 'set', 'setparam', 'value', 'where', 'data', 'sealed',
]);

const KNOWN_BRAND_MAP: Record<string, string> = {
  openai: 'OpenAi',
  stripe: 'Stripe',
  github: 'GitHub',
  gitlab: 'GitLab',
  slack: 'Slack',
  twilio: 'Twilio',
  anthropic: 'Anthropic',
  paypal: 'PayPal',
  datadog: 'Datadog',
  cloudflare: 'Cloudflare',
  discord: 'Discord',
  spotify: 'Spotify',
  atlassian: 'Atlassian',
  jira: 'Jira',
  shopify: 'Shopify',
  twilioapi: 'Twilio',
  notion: 'Notion',
  sendgrid: 'SendGrid',
  mailgun: 'Mailgun',
  linear: 'Linear',
  vercel: 'Vercel',
  supabase: 'Supabase',
  graphql: 'GraphQl',
  jsonplaceholder: 'JsonPlaceholder',
  httpbin: 'HttpBin',
  youtube: 'YouTube',
  googleapis: 'GoogleApi',
  bitbucket: 'Bitbucket',
  zendesk: 'Zendesk',
  hubspot: 'HubSpot',
  salesforce: 'Salesforce',
  elastic: 'Elastic',
  elasticcloud: 'Elastic',
  okta: 'Okta',
  auth0: 'Auth0',
  figma: 'Figma',
  pagerduty: 'PagerDuty',
  sentry: 'Sentry',
};

const API_VERSION_RE = /^(v\d+|api|rest|public|private|internal|external)$/i;

export function escapeString(value: string, lang: TargetLanguage): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '$' && lang === 'kotlin') out += '\\$';
    else {
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        out += `\\u${code.toString(16).padStart(4, '0')}`;
      } else {
        out += ch;
      }
    }
  }
  return out;
}

export function quoteString(value: string, lang: TargetLanguage): string {
  return `"${escapeString(value, lang)}"`;
}

/**
 * Formats a multiline string as a Java Text Block (`"""`) or Kotlin triple-quoted string.
 * Safely escapes embedded triple quotes and Kotlin `$` interpolation tokens.
 */
export function formatTextBlock(content: string, indent: string, lang: TargetLanguage): string {
  const normalized = content.replace(/\r\n/g, '\n');
  if (!normalized.includes('\n') && normalized.length < 80) {
    return quoteString(normalized, lang);
  }

  const lines = normalized.split('\n');
  if (lang === 'java') {
    const escapedLines = lines.map((line) =>
      line
        .replace(/\\/g, '\\\\')
        .replace(/"""/g, '\\"\\"\\"')
        .replace(/\t/g, '  '),
    );
    return `"""\n${escapedLines.map((l) => `${indent}${l}`).join('\n')}\n${indent}"""`;
  }

  // Kotlin raw string: escape `$` first (using callback to avoid JS `$'` replacement token), then `"""`
  const escapedLines = lines.map((line) =>
    line
      .replace(/\$/g, () => "${'$'}")
      .replace(/"""/g, () => '${"\\"\\"\\""}'),
  );
  return `"""\n${escapedLines.map((l) => `${indent}${l}`).join('\n')}\n${indent}""".trimIndent()`;
}

export function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function toPascalCase(input: string): string {
  const words = splitWords(input);
  if (words.length === 0) return '';
  return words
    .map((w) => {
      const lower = w.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

export function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  if (!pascal) return '';
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toScreamingSnakeCase(input: string): string {
  const words = splitWords(input);
  return words.map((w) => w.toUpperCase()).join('_');
}

export function toKebabCase(input: string): string {
  const words = splitWords(input);
  return words.map((w) => w.toLowerCase()).join('-');
}

export function sanitizeIdentifier(
  raw: string,
  lang: TargetLanguage,
  fallback = 'field',
  style: 'camel' | 'pascal' = 'camel',
): string {
  let id = style === 'pascal' ? toPascalCase(raw) : toCamelCase(raw);
  if (!id) id = fallback;
  if (/^[0-9]/.test(id)) {
    id = style === 'pascal' ? `Field${id}` : `field${id}`;
  }
  const keywords = lang === 'java' ? JAVA_KEYWORDS : KOTLIN_KEYWORDS;
  if (keywords.has(id)) {
    return lang === 'java' ? `${id}Value` : `\`${id}\``;
  }
  return id;
}

export function isValidUnescapedIdentifier(name: string, lang: TargetLanguage): boolean {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) return false;
  const keywords = lang === 'java' ? JAVA_KEYWORDS : KOTLIN_KEYWORDS;
  return !keywords.has(name);
}

export function singularize(word: string): string {
  if (word.length <= 3) return word;
  const lower = word.toLowerCase();
  if (lower.endsWith('ies') && word.length > 4) {
    return word.slice(0, -3) + 'y';
  }
  if (/(ses|xes|zes|ches|shes)$/i.test(word)) {
    return word.slice(0, -2);
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

function extractBrandFromHost(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return 'Api';
    }
    const parts = host.split('.').filter(Boolean);
    const filtered = parts.filter((p) => !['www', 'api', 'rest', 'app', 'dev', 'staging', 'sandbox'].includes(p));
    const candidate = filtered.length >= 2 ? filtered[filtered.length - 2]! : filtered[0] ?? parts[0]!;
    if (KNOWN_BRAND_MAP[candidate]) {
      return KNOWN_BRAND_MAP[candidate]!;
    }
    const pascal = toPascalCase(candidate);
    return pascal || 'Api';
  } catch {
    return 'Api';
  }
}

function isLikelyIdSegment(seg: string): boolean {
  if (/^\d+$/.test(seg)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return true;
  if (/^[a-z]{2,4}_[a-zA-Z0-9]{8,}$/.test(seg)) return true; // Stripe-style IDs like ch_12345678
  if (/^[0-9a-f]{20,}$/i.test(seg)) return true;
  if (/^\{.*\}$/.test(seg) || /^:.+/.test(seg)) return true;
  return false;
}

export function deriveClientName(req: ParsedCurlRequest, override?: string): string {
  if (override && override.trim()) {
    const cleaned = toPascalCase(override.trim());
    if (cleaned) return cleaned;
  }
  const brand = extractBrandFromHost(req.baseUrl);
  return brand.endsWith('Client') ? brand : `${brand}Client`;
}

export function deriveOperationBaseName(req: ParsedCurlRequest): string {
  const segments = req.path
    .split('/')
    .map((s) => decodeSafe(s))
    .filter(Boolean)
    .filter((s) => !API_VERSION_RE.test(s));

  const meaningful = segments.filter((s) => !isLikelyIdSegment(s));
  const lastRaw = meaningful[meaningful.length - 1];
  const lastClean = lastRaw ? lastRaw.replace(/\.[a-z0-9]{1,5}$/i, '') : '';
  const prevRaw = meaningful.length === 2 ? meaningful[0] : undefined;
  const prevClean = prevRaw && /^[a-z][a-z0-9_-]{1,16}$/i.test(prevRaw) ? prevRaw : '';
  const lastIsPluralCollection =
    req.method.toUpperCase() === 'GET' &&
    lastClean &&
    !isLikelyIdSegment(segments[segments.length - 1]!) &&
    lastClean.toLowerCase().endsWith('s') &&
    lastClean.length > 3;

  const baseLast = lastClean
    ? toPascalCase(lastIsPluralCollection ? lastClean : singularize(lastClean))
    : 'Resource';
  const resource = prevClean ? `${toPascalCase(prevClean)}${baseLast}` : baseLast;

  const verbMap: Record<string, string> = {
    GET: 'get',
    POST: 'create',
    PUT: 'update',
    PATCH: 'patch',
    DELETE: 'delete',
    HEAD: 'head',
    OPTIONS: 'options',
  };
  const verb = verbMap[req.method.toUpperCase()] ?? 'send';

  return `${verb}${resource || 'Resource'}`;
}

export function deriveDtoRootName(req: ParsedCurlRequest): string {
  const opName = deriveOperationBaseName(req);
  const pascal = opName.charAt(0).toUpperCase() + opName.slice(1);
  return `${pascal}Request`;
}

export function decodeSafe(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function splitBasePath(path: string): { classPath: string; methodPath: string } {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length >= 2 && API_VERSION_RE.test(segments[0]!)) {
    return {
      classPath: `/${segments[0]}`,
      methodPath: `/${segments.slice(1).join('/')}`,
    };
  }
  return {
    classPath: '',
    methodPath: normalized === '/' ? '' : normalized,
  };
}

export function resolveMediaTypeExpr(contentType: string | undefined, lang: TargetLanguage): string | null {
  if (!contentType) return null;
  const bare = contentType.split(';')[0]!.trim().toLowerCase();
  const known: Record<string, string> = {
    'application/json': 'MediaType.APPLICATION_JSON',
    'application/x-www-form-urlencoded': 'MediaType.APPLICATION_FORM_URLENCODED',
    'multipart/form-data': 'MediaType.MULTIPART_FORM_DATA',
    'text/plain': 'MediaType.TEXT_PLAIN',
    'text/html': 'MediaType.TEXT_HTML',
    'application/xml': 'MediaType.APPLICATION_XML',
    'text/xml': 'MediaType.TEXT_XML',
    'application/octet-stream': 'MediaType.APPLICATION_OCTET_STREAM',
    'application/pdf': 'MediaType.APPLICATION_PDF',
  };
  if (known[bare]) {
    return known[bare]!;
  }
  return `MediaType.parseMediaType(${quoteString(bare, lang)})`;
}

export function resolveMediaTypeValueExpr(contentType: string | undefined): string | null {
  if (!contentType) return null;
  const bare = contentType.split(';')[0]!.trim().toLowerCase();
  const known: Record<string, string> = {
    'application/json': 'MediaType.APPLICATION_JSON_VALUE',
    'application/x-www-form-urlencoded': 'MediaType.APPLICATION_FORM_URLENCODED_VALUE',
    'multipart/form-data': 'MediaType.MULTIPART_FORM_DATA_VALUE',
    'text/plain': 'MediaType.TEXT_PLAIN_VALUE',
    'text/html': 'MediaType.TEXT_HTML_VALUE',
    'application/xml': 'MediaType.APPLICATION_XML_VALUE',
    'text/xml': 'MediaType.TEXT_XML_VALUE',
    'application/octet-stream': 'MediaType.APPLICATION_OCTET_STREAM_VALUE',
  };
  return known[bare] ?? `"${bare}"`;
}

export function headerConstantOrLiteral(headerName: string, lang: TargetLanguage): string {
  const lower = headerName.toLowerCase();
  const constants: Record<string, string> = {
    'accept': 'HttpHeaders.ACCEPT',
    'authorization': 'HttpHeaders.AUTHORIZATION',
    'content-type': 'HttpHeaders.CONTENT_TYPE',
    'cookie': 'HttpHeaders.COOKIE',
    'user-agent': 'HttpHeaders.USER_AGENT',
    'referer': 'HttpHeaders.REFERER',
    'origin': 'HttpHeaders.ORIGIN',
    'cache-control': 'HttpHeaders.CACHE_CONTROL',
    'if-none-match': 'HttpHeaders.IF_NONE_MATCH',
    'if-modified-since': 'HttpHeaders.IF_MODIFIED_SINCE',
    'accept-language': 'HttpHeaders.ACCEPT_LANGUAGE',
    'accept-encoding': 'HttpHeaders.ACCEPT_ENCODING',
  };
  return constants[lower] ?? quoteString(headerName, lang);
}

export function formatImports(imports: Iterable<string>, lang: TargetLanguage): string {
  const unique = Array.from(new Set(imports))
    .filter((imp) => !(lang === 'kotlin' && (imp === 'java.util.List' || imp === 'java.util.Map')))
    .sort((a, b) => a.localeCompare(b));
  if (unique.length === 0) return '';
  const semi = lang === 'java' ? ';' : '';
  return unique.map((imp) => `import ${imp}${semi}`).join('\n');
}

export function tryParseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false };
  const first = trimmed[0];
  if (first !== '{' && first !== '[') return { ok: false };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false };
  }
}

export function isLikelyFormUrlEncoded(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('<')) {
    return false;
  }
  if (trimmed.includes('\n')) return false;
  const parts = trimmed.split('&');
  return parts.every((p) => /^[a-zA-Z0-9._%+\-\[\]]+=[^=]*$/.test(p) || /^[a-zA-Z0-9._%+\-\[\]]+=$/.test(p));
}

export function parseFormEncodedPairs(raw: string): Array<{ key: string; value: string }> {
  const params = new URLSearchParams(raw);
  const pairs: Array<{ key: string; value: string }> = [];
  params.forEach((value, key) => {
    pairs.push({ key, value });
  });
  return pairs;
}
