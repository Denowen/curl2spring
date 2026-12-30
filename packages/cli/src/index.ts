#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { convertCurl, type SecretMode, type TargetClient, type TargetLanguage } from '@curl2spring/core';

const VERSION = '0.1.0';

const HELP_TEXT = `
curl2spring v${VERSION} — Convert cURL commands into Spring HTTP client code

USAGE
  curl2spring [options] [curl command...]
  echo "curl https://api.example.com" | curl2spring [options]
  curl2spring -f request.sh [options]

OPTIONS
  -t, --target <target>    rest-client | web-client | http-exchange (default: rest-client)
  -l, --lang <lang>        java | kotlin (default: java)
      --dto                Generate Java record / Kotlin data class DTOs (default: on)
      --no-dto             Emit raw JSON Text Block instead of DTOs
      --secrets <mode>     env | spring-value | none (default: env)
      --imports            Include import statements (default: on)
      --no-imports         Omit import statements
      --bean               Include @Bean proxy factory for @HttpExchange (default: on)
      --no-bean            Omit @Bean proxy factory for @HttpExchange
      --class-name <name>  Override generated class/interface name
  -f, --file <path>        Read cURL command from a file
  -v, --version            Print version
  -h, --help               Show this help message
`.trim();

const VALID_TARGETS = new Set<TargetClient>(['rest-client', 'web-client', 'http-exchange']);
const VALID_LANGS = new Set<TargetLanguage>(['java', 'kotlin']);
const VALID_SECRETS = new Set<SecretMode>(['env', 'spring-value', 'none']);

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let target: TargetClient = 'rest-client';
  let language: TargetLanguage = 'java';
  let generateDto = true;
  let secretMode: SecretMode = 'env';
  let includeImports = true;
  let includeBeanConfig = true;
  let className: string | undefined;
  let filePath: string | undefined;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (positional.length === 0 && /^curl(\.exe)?$/i.test(arg)) {
      positional.push(...args.slice(i));
      break;
    }
    if (arg === '-h' || arg === '--help') {
      console.log(HELP_TEXT);
      return;
    }
    if (arg === '-v' || arg === '--version') {
      console.log(VERSION);
      return;
    }
    if (arg === '--dto') {
      generateDto = true;
    } else if (arg === '--no-dto') {
      generateDto = false;
    } else if (arg === '--imports') {
      includeImports = true;
    } else if (arg === '--no-imports') {
      includeImports = false;
    } else if (arg === '--bean') {
      includeBeanConfig = true;
    } else if (arg === '--no-bean') {
      includeBeanConfig = false;
    } else if (arg === '-t' || arg === '--target') {
      const val = args[++i] as TargetClient | undefined;
      if (!val || !VALID_TARGETS.has(val)) {
        console.error(`Invalid --target value: "${val ?? ''}". Expected rest-client, web-client, or http-exchange.`);
        process.exit(1);
      }
      target = val;
    } else if (arg === '-l' || arg === '--lang') {
      const val = args[++i] as TargetLanguage | undefined;
      if (!val || !VALID_LANGS.has(val)) {
        console.error(`Invalid --lang value: "${val ?? ''}". Expected java or kotlin.`);
        process.exit(1);
      }
      language = val;
    } else if (arg === '--secrets') {
      const val = args[++i] as SecretMode | undefined;
      if (!val || !VALID_SECRETS.has(val)) {
        console.error(`Invalid --secrets value: "${val ?? ''}". Expected env, spring-value, or none.`);
        process.exit(1);
      }
      secretMode = val;
    } else if (arg === '--class-name') {
      className = args[++i];
    } else if (arg === '-f' || arg === '--file') {
      filePath = args[++i];
      if (!filePath) {
        console.error('Missing path for --file.');
        process.exit(1);
      }
    } else if (arg === '--') {
      positional.push(...args.slice(i + 1));
      break;
    } else {
      positional.push(arg);
    }
  }

  let input = '';
  if (filePath) {
    input = readFileSync(filePath, 'utf8');
  } else if (positional.length > 0) {
    input = positional.join(' ');
  } else {
    input = await readStdin();
  }

  if (!input.trim()) {
    console.error('No cURL input provided. Run `curl2spring --help` for usage.');
    process.exit(1);
  }

  const result = convertCurl(input, {
    target,
    language,
    generateDto,
    secretMode,
    includeImports,
    includeBeanConfig,
    className,
  });

  for (const diag of result.diagnostics) {
    if (diag.severity === 'error' || diag.severity === 'warning') {
      console.error(`[${diag.severity}] ${diag.message}`);
    }
  }

  if (result.diagnostics.some((d) => d.severity === 'error')) {
    process.exit(1);
  }

  process.stdout.write(result.code + '\n');
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
