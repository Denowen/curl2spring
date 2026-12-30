export type TargetClient = 'rest-client' | 'web-client' | 'http-exchange';
export type TargetLanguage = 'java' | 'kotlin';
export type SecretMode = 'env' | 'spring-value' | 'none';

export interface ConversionOptions {
  target: TargetClient;
  language: TargetLanguage;
  generateDto: boolean;
  secretMode: SecretMode;
  includeImports: boolean;
  includeBeanConfig: boolean;
  className?: string;
}

export interface KeyValuePair {
  key: string;
  value: string;
}

export interface ParsedCookie {
  name: string;
  value: string;
}

export interface FormField {
  key: string;
  value: string;
  isFile?: boolean;
  filePath?: string;
}

export interface MultipartPart {
  name: string;
  value: string;
  isFile: boolean;
  filePath?: string;
  contentType?: string;
  filename?: string;
}

export interface BasicAuth {
  username: string;
  password: string;
}

export type DiagnosticSeverity = 'info' | 'warning' | 'error';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
}

export type BodyKind = 'none' | 'json' | 'form' | 'multipart' | 'raw' | 'file';

export interface ParsedCurlRequest {
  rawUrl: string;
  url: string;
  baseUrl: string;
  path: string;
  queryParams: KeyValuePair[];
  method: string;
  headers: KeyValuePair[];
  cookies: ParsedCookie[];
  basicAuth?: BasicAuth;
  bearerToken?: string;
  contentType?: string;
  accept?: string;
  bodyKind: BodyKind;
  rawBody?: string;
  jsonBody?: unknown;
  bodyFilePath?: string;
  formFields: FormField[];
  multipartParts: MultipartPart[];
  followRedirects: boolean;
  insecure: boolean;
  diagnostics: Diagnostic[];
}

export interface GeneratedDto {
  name: string;
  code: string;
  isRoot: boolean;
}

export interface DtoGenerationResult {
  dtos: GeneratedDto[];
  rootTypeName?: string;
  instanceExpression?: string;
  imports: string[];
}

export interface ConversionResult {
  code: string;
  dtos: GeneratedDto[];
  request: ParsedCurlRequest;
  diagnostics: Diagnostic[];
  suggestedFileName: string;
}

export interface SecretSpec {
  kind: 'bearer' | 'basic-user' | 'basic-pass' | 'header';
  headerName?: string;
  rawValue: string;
  envVar: string;
  springProperty: string;
  fieldName: string;
}
