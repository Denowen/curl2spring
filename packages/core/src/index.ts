import { generateDtos } from './dto-generator.js';
import { generateHttpExchange } from './generators/http-exchange.js';
import { generateRestClient } from './generators/rest-client.js';
import { generateWebClient } from './generators/web-client.js';
import { parseCurl } from './parser.js';
import type { ConversionOptions, ConversionResult, DtoGenerationResult } from './types.js';

export type {
  BasicAuth,
  BodyKind,
  ConversionOptions,
  ConversionResult,
  Diagnostic,
  DiagnosticSeverity,
  DtoGenerationResult,
  FormField,
  GeneratedDto,
  KeyValuePair,
  MultipartPart,
  ParsedCookie,
  ParsedCurlRequest,
  SecretMode,
  SecretSpec,
  TargetClient,
  TargetLanguage,
} from './types.js';

export { tokenizeCurl } from './tokenizer.js';
export { parseCurl } from './parser.js';
export { generateDtos } from './dto-generator.js';

export const DEFAULT_OPTIONS: ConversionOptions = {
  target: 'rest-client',
  language: 'java',
  generateDto: true,
  secretMode: 'env',
  includeImports: true,
  includeBeanConfig: true,
};

export function convertCurl(
  input: string,
  partialOptions: Partial<ConversionOptions> = {},
): ConversionResult {
  const options: ConversionOptions = { ...DEFAULT_OPTIONS, ...partialOptions };
  const request = parseCurl(input);

  const hasFatalError = request.diagnostics.some((d) => d.severity === 'error');
  if (hasFatalError) {
    return {
      code: '',
      dtos: [],
      request,
      diagnostics: request.diagnostics,
      suggestedFileName: options.language === 'kotlin' ? 'ApiClient.kt' : 'ApiClient.java',
    };
  }

  const dtoResult: DtoGenerationResult = options.generateDto
    ? generateDtos(request, options.language, {
        nestedStatic: options.target === 'http-exchange',
        forcePublic: options.target !== 'http-exchange',
      })
    : { dtos: [], imports: [] };

  let generated: { code: string; suggestedFileName: string };
  switch (options.target) {
    case 'web-client':
      generated = generateWebClient(request, options, dtoResult);
      break;
    case 'http-exchange':
      generated = generateHttpExchange(request, options, dtoResult);
      break;
    case 'rest-client':
    default:
      generated = generateRestClient(request, options, dtoResult);
      break;
  }

  return {
    code: generated.code,
    dtos: dtoResult.dtos,
    request,
    diagnostics: request.diagnostics,
    suggestedFileName: generated.suggestedFileName,
  };
}
