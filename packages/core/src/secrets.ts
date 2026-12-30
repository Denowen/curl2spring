import type { ParsedCurlRequest, SecretMode, SecretSpec, TargetLanguage } from './types.js';
import { quoteString, toCamelCase, toKebabCase, toScreamingSnakeCase } from './utils.js';

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-secret-key',
  'x-rapidapi-key',
  'ocp-apim-subscription-key',
  'private-token',
  'x-token',
  'stripe-signature',
  'x-github-token',
  'x-gitlab-token',
  'x-slack-token',
  'xi-api-key',
  'x-goog-api-key',
]);

interface HostEnvRule {
  match: (host: string) => boolean;
  prefix: string;
  tokenSuffix: string;
}

const HOST_ENV_RULES: HostEnvRule[] = [
  { match: (h) => h.includes('openai.com'), prefix: 'OPENAI', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('anthropic.com'), prefix: 'ANTHROPIC', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('stripe.com'), prefix: 'STRIPE', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('github.com'), prefix: 'GITHUB', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('gitlab.com'), prefix: 'GITLAB', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('slack.com'), prefix: 'SLACK', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('twilio.com'), prefix: 'TWILIO', tokenSuffix: 'AUTH_TOKEN' },
  { match: (h) => h.includes('discord.com'), prefix: 'DISCORD', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('spotify.com'), prefix: 'SPOTIFY', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('notion.com'), prefix: 'NOTION', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('datadoghq.'), prefix: 'DD', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('cloudflare.com'), prefix: 'CLOUDFLARE', tokenSuffix: 'API_TOKEN' },
  { match: (h) => h.includes('sendgrid.com'), prefix: 'SENDGRID', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('paypal.com'), prefix: 'PAYPAL', tokenSuffix: 'ACCESS_TOKEN' },
  { match: (h) => h.includes('atlassian.net') || h.includes('jira'), prefix: 'JIRA', tokenSuffix: 'API_TOKEN' },
  { match: (h) => h.includes('googleapis.com'), prefix: 'GOOGLE', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('myshopify.com'), prefix: 'SHOPIFY', tokenSuffix: 'ACCESS_TOKEN' },
  { match: (h) => h.includes('linear.app'), prefix: 'LINEAR', tokenSuffix: 'API_KEY' },
  { match: (h) => h.includes('vercel.com'), prefix: 'VERCEL', tokenSuffix: 'TOKEN' },
  { match: (h) => h.includes('supabase.'), prefix: 'SUPABASE', tokenSuffix: 'KEY' },
];

function getHostRule(baseUrl: string): HostEnvRule | null {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return HOST_ENV_RULES.find((r) => r.match(host)) ?? null;
  } catch {
    return null;
  }
}

export function isSensitiveHeader(headerName: string): boolean {
  const lower = headerName.trim().toLowerCase();
  if (SENSITIVE_HEADER_NAMES.has(lower)) return true;
  if (/(api[-_]?key|auth[-_]?token|access[-_]?token|secret[-_]?key|private[-_]?token|client[-_]?secret)/i.test(lower)) {
    return true;
  }
  return false;
}

export function buildBearerSecret(req: ParsedCurlRequest, token: string): SecretSpec {
  const rule = getHostRule(req.baseUrl);
  const envVar = rule ? `${rule.prefix}_${rule.tokenSuffix}` : 'API_TOKEN';
  const springProperty = rule
    ? `${rule.prefix.toLowerCase()}.${toKebabCase(rule.tokenSuffix)}`
    : 'api.token';
  const fieldName = toCamelCase(envVar);
  return { kind: 'bearer', rawValue: token, envVar, springProperty, fieldName };
}

export function buildBasicAuthSecrets(req: ParsedCurlRequest, username: string, password: string): {
  user: SecretSpec;
  pass: SecretSpec | null;
} {
  const rule = getHostRule(req.baseUrl);
  const prefix = rule ? rule.prefix : 'API';
  const isTokenOnly = password === '';
  const userEnv = isTokenOnly && rule ? `${rule.prefix}_${rule.tokenSuffix}` : `${prefix}_USERNAME`;
  const userProp = isTokenOnly && rule
    ? `${rule.prefix.toLowerCase()}.${toKebabCase(rule.tokenSuffix)}`
    : `${prefix.toLowerCase()}.username`;

  const user: SecretSpec = {
    kind: 'basic-user',
    rawValue: username,
    envVar: userEnv,
    springProperty: userProp,
    fieldName: toCamelCase(userEnv),
  };

  if (isTokenOnly) {
    return { user, pass: null };
  }

  const passEnv = `${prefix}_PASSWORD`;
  const passProp = `${prefix.toLowerCase()}.password`;
  return {
    user,
    pass: {
      kind: 'basic-pass',
      rawValue: password,
      envVar: passEnv,
      springProperty: passProp,
      fieldName: toCamelCase(passEnv),
    },
  };
}

export function buildHeaderSecret(req: ParsedCurlRequest, headerName: string, rawValue: string): SecretSpec {
  const rule = getHostRule(req.baseUrl);
  const normalizedHeader = toScreamingSnakeCase(headerName.replace(/^x-/i, ''));
  const envVar = rule
    ? `${rule.prefix}_${normalizedHeader || 'API_KEY'}`
    : normalizedHeader || 'API_KEY';
  const springProperty = rule
    ? `${rule.prefix.toLowerCase()}.${toKebabCase(normalizedHeader || 'api-key')}`
    : `api.${toKebabCase(normalizedHeader || 'api-key')}`;
  return {
    kind: 'header',
    headerName,
    rawValue,
    envVar,
    springProperty,
    fieldName: toCamelCase(envVar),
  };
}

/**
 * Returns the expression that evaluates to the secret value in generated code.
 * When `secretMode === 'spring-value'`, registers the secret field name into `collector`
 * so the generator can emit `@Value("${...}")` field declarations.
 */
export function emitSecretExpression(
  spec: SecretSpec,
  secretMode: SecretMode,
  lang: TargetLanguage,
  collector?: SecretSpec[],
): string {
  if (secretMode === 'none') {
    return quoteString(spec.rawValue, lang);
  }
  if (secretMode === 'env') {
    return lang === 'java'
      ? `System.getenv("${spec.envVar}")`
      : `System.getenv("${spec.envVar}") ?: ""`;
  }
  // spring-value mode
  if (collector && !collector.some((s) => s.fieldName === spec.fieldName)) {
    collector.push(spec);
  }
  return spec.fieldName;
}

export function formatSpringValueFields(secrets: SecretSpec[], lang: TargetLanguage, indent = ''): string[] {
  return secrets.map((s) => {
    if (lang === 'java') {
      return `${indent}@Value("\${${s.springProperty}}")\n${indent}private String ${s.fieldName};`;
    }
    return `${indent}@Value("\\\${${s.springProperty}}")\n${indent}private lateinit var ${s.fieldName}: String`;
  });
}

export function formatSpringValueParams(secrets: SecretSpec[], lang: TargetLanguage): string[] {
  return secrets.map((s) => {
    if (lang === 'java') {
      return `@Value("\${${s.springProperty}}") String ${s.fieldName}`;
    }
    return `@Value("\\\${${s.springProperty}}") ${s.fieldName}: String`;
  });
}
