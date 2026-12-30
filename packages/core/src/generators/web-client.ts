import {
  buildBasicAuthSecrets,
  buildBearerSecret,
  buildHeaderSecret,
  emitSecretExpression,
  formatSpringValueFields,
  isSensitiveHeader,
} from '../secrets.js';
import type { ConversionOptions, DtoGenerationResult, ParsedCurlRequest, SecretSpec } from '../types.js';
import {
  deriveClientName,
  formatImports,
  formatTextBlock,
  headerConstantOrLiteral,
  quoteString,
  resolveMediaTypeExpr,
  resolveMediaTypeValueExpr,
} from '../utils.js';

const STANDARD_VERBS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const BODY_VERBS = new Set(['POST', 'PUT', 'PATCH']);

export function generateWebClient(
  req: ParsedCurlRequest,
  options: ConversionOptions,
  dtoResult: DtoGenerationResult,
): { code: string; suggestedFileName: string } {
  const lang = options.language;
  const semi = lang === 'java' ? ';' : '';
  const className = deriveClientName(req, options.className);
  const ext = lang === 'java' ? 'java' : 'kt';
  const suggestedFileName = `${className}.${ext}`;

  const imports = new Set<string>([
    'org.springframework.web.reactive.function.client.WebClient',
    ...dtoResult.imports,
  ]);
  const secretFields: SecretSpec[] = [];
  const prepLines: string[] = [];

  if (lang === 'kotlin') {
    imports.add('org.springframework.web.reactive.function.client.bodyToMono');
  }

  // Body setup
  let bodyCall: string | undefined;

  if (req.bodyKind === 'json') {
    if (options.generateDto && dtoResult.instanceExpression) {
      bodyCall = `.bodyValue(${dtoResult.instanceExpression})`;
    } else if (req.jsonBody !== undefined) {
      bodyCall = `.bodyValue(${formatTextBlock(JSON.stringify(req.jsonBody, null, 2), '        ', lang)})`;
    } else if (req.rawBody !== undefined) {
      bodyCall = `.bodyValue(${formatTextBlock(req.rawBody, '        ', lang)})`;
    }
  } else if (req.bodyKind === 'form') {
    imports.add('org.springframework.util.LinkedMultiValueMap');
    imports.add('org.springframework.util.MultiValueMap');
    imports.add('org.springframework.web.reactive.function.BodyInserters');
    if (lang === 'java') {
      prepLines.push('MultiValueMap<String, String> formData = new LinkedMultiValueMap<>();');
    } else {
      prepLines.push('val formData: MultiValueMap<String, String> = LinkedMultiValueMap()');
    }
    for (const f of req.formFields) {
      prepLines.push(
        `formData.add(${quoteString(f.key || 'data', lang)}, ${quoteString(f.value, lang)})${semi}`,
      );
    }
    bodyCall = '.body(BodyInserters.fromFormData(formData))';
  } else if (req.bodyKind === 'multipart') {
    imports.add('org.springframework.http.client.MultipartBodyBuilder');
    imports.add('org.springframework.web.reactive.function.BodyInserters');
    if (lang === 'java') {
      prepLines.push('MultipartBodyBuilder multipartBuilder = new MultipartBodyBuilder();');
    } else {
      prepLines.push('val multipartBuilder = MultipartBodyBuilder()');
    }
    for (const part of req.multipartParts) {
      if (part.isFile && part.filePath) {
        imports.add('org.springframework.core.io.FileSystemResource');
        const mediaExpr = part.contentType ? resolveMediaTypeExpr(part.contentType, lang) : null;
        if (mediaExpr) imports.add('org.springframework.http.MediaType');
        const ctSuffix = mediaExpr ? `.contentType(${mediaExpr})` : '';
        const ctor = lang === 'java' ? 'new FileSystemResource' : 'FileSystemResource';
        prepLines.push(
          `multipartBuilder.part(${quoteString(part.name, lang)}, ${ctor}(${quoteString(part.filePath, lang)}))${ctSuffix}${semi}`,
        );
      } else {
        const mediaExpr = part.contentType ? resolveMediaTypeExpr(part.contentType, lang) : null;
        if (mediaExpr) imports.add('org.springframework.http.MediaType');
        const ctSuffix = mediaExpr ? `.contentType(${mediaExpr})` : '';
        prepLines.push(
          `multipartBuilder.part(${quoteString(part.name, lang)}, ${quoteString(part.value, lang)})${ctSuffix}${semi}`,
        );
      }
    }
    bodyCall = '.body(BodyInserters.fromMultipartData(multipartBuilder.build()))';
  } else if (req.bodyKind === 'file' && req.bodyFilePath) {
    imports.add('org.springframework.core.io.FileSystemResource');
    const ctor = lang === 'java' ? 'new FileSystemResource' : 'FileSystemResource';
    bodyCall = `.bodyValue(${ctor}(${quoteString(req.bodyFilePath, lang)}))`;
  } else if (req.bodyKind === 'raw' && req.rawBody !== undefined) {
    bodyCall = `.bodyValue(${formatTextBlock(req.rawBody, '        ', lang)})`;
  }

  const lines: string[] = [];
  if (lang === 'java') {
    lines.push(`WebClient webClient = WebClient.builder()`);
  } else {
    lines.push(`val webClient = WebClient.builder()`);
  }
  lines.push(`    .baseUrl(${quoteString(req.baseUrl, lang)})`);
  lines.push(`    .build()${semi}`);

  if (prepLines.length > 0) {
    lines.push('');
    lines.push(...prepLines);
  }

  lines.push('');
  const methodUpper = req.method.toUpperCase();
  const isHead = methodUpper === 'HEAD';
  const resultDecl =
    lang === 'java'
      ? isHead
        ? 'ResponseEntity<Void> response = '
        : 'String response = '
      : 'val response = ';

  if (isHead) {
    imports.add('org.springframework.http.ResponseEntity');
  }

  const hasBody = bodyCall !== undefined;
  const isBodySpec = BODY_VERBS.has(methodUpper) || hasBody;

  if (hasBody && !BODY_VERBS.has(methodUpper)) {
    imports.add('org.springframework.http.HttpMethod');
    if (STANDARD_VERBS.has(methodUpper)) {
      lines.push(`${resultDecl}webClient.method(HttpMethod.${methodUpper})`);
    } else {
      lines.push(`${resultDecl}webClient.method(HttpMethod.valueOf(${quoteString(methodUpper, lang)}))`);
    }
  } else if (STANDARD_VERBS.has(methodUpper)) {
    lines.push(`${resultDecl}webClient.${methodUpper.toLowerCase()}()`);
  } else {
    imports.add('org.springframework.http.HttpMethod');
    lines.push(`${resultDecl}webClient.method(HttpMethod.valueOf(${quoteString(methodUpper, lang)}))`);
  }

  // URI + query params
  const pathVal = req.path || '/';
  if (req.queryParams.length > 0) {
    const qpCalls = req.queryParams
      .map((qp) => `.queryParam(${quoteString(qp.key, lang)}, ${quoteString(qp.value, lang)})`)
      .join('\n        ');
    if (lang === 'java') {
      lines.push(`    .uri(uriBuilder -> uriBuilder`);
      lines.push(`        .path(${quoteString(pathVal, lang)})`);
      lines.push(`        ${qpCalls}`);
      lines.push(`        .build())`);
    } else {
      lines.push(`    .uri { uriBuilder ->`);
      lines.push(`        uriBuilder`);
      lines.push(`            .path(${quoteString(pathVal, lang)})`);
      lines.push(`            ${qpCalls.replace(/\n        /g, '\n            ')}`);
      lines.push(`            .build()`);
      lines.push(`    }`);
    }
  } else {
    lines.push(`    .uri(${quoteString(pathVal, lang)})`);
  }

  // Auth
  if (req.bearerToken !== undefined) {
    const spec = buildBearerSecret(req, req.bearerToken);
    const expr = emitSecretExpression(spec, options.secretMode, lang, secretFields);
    if (lang === 'java') {
      lines.push(`    .headers(headers -> headers.setBearerAuth(${expr}))`);
    } else {
      lines.push(`    .headers { headers -> headers.setBearerAuth(${expr}) }`);
    }
  } else if (req.basicAuth) {
    const { user, pass } = buildBasicAuthSecrets(req, req.basicAuth.username, req.basicAuth.password);
    const userExpr = emitSecretExpression(user, options.secretMode, lang, secretFields);
    const passExpr = pass ? emitSecretExpression(pass, options.secretMode, lang, secretFields) : '""';
    if (lang === 'java') {
      lines.push(`    .headers(headers -> headers.setBasicAuth(${userExpr}, ${passExpr}))`);
    } else {
      lines.push(`    .headers { headers -> headers.setBasicAuth(${userExpr}, ${passExpr}) }`);
    }
  }

  // Content-Type & Accept
  if (req.contentType) {
    if (isBodySpec) {
      imports.add('org.springframework.http.MediaType');
      const mtExpr = resolveMediaTypeExpr(req.contentType, lang);
      if (mtExpr) {
        lines.push(`    .contentType(${mtExpr})`);
      }
    } else {
      imports.add('org.springframework.http.HttpHeaders');
      const mtValExpr = resolveMediaTypeValueExpr(req.contentType);
      if (mtValExpr) {
        if (mtValExpr.startsWith('MediaType.')) {
          imports.add('org.springframework.http.MediaType');
        }
        lines.push(`    .header(HttpHeaders.CONTENT_TYPE, ${mtValExpr})`);
      }
    }
  }
  if (req.accept) {
    imports.add('org.springframework.http.MediaType');
    const acceptValues = req.accept.split(',').map((a) => a.trim()).filter(Boolean);
    const mtExprs = acceptValues
      .map((a) => resolveMediaTypeExpr(a, lang))
      .filter((x): x is string => Boolean(x));
    if (mtExprs.length > 0) {
      lines.push(`    .accept(${mtExprs.join(', ')})`);
    }
  }

  // Headers
  for (const h of req.headers) {
    const lower = h.key.toLowerCase();
    if (lower === 'content-type' || lower === 'accept') continue;
    const keyExpr = headerConstantOrLiteral(h.key, lang);
    if (keyExpr.startsWith('HttpHeaders.')) {
      imports.add('org.springframework.http.HttpHeaders');
    }
    if (isSensitiveHeader(h.key)) {
      const spec = buildHeaderSecret(req, h.key, h.value);
      const valExpr = emitSecretExpression(spec, options.secretMode, lang, secretFields);
      lines.push(`    .header(${keyExpr}, ${valExpr})`);
    } else {
      lines.push(`    .header(${keyExpr}, ${quoteString(h.value, lang)})`);
    }
  }

  // Cookies — WebClient supports `.cookie(name, value)` directly
  for (const c of req.cookies) {
    lines.push(`    .cookie(${quoteString(c.name, lang)}, ${quoteString(c.value, lang)})`);
  }

  // Body
  if (bodyCall) {
    lines.push(`    ${bodyCall}`);
  }

  // Retrieve
  lines.push(`    .retrieve()`);
  if (isHead) {
    lines.push(`    .toBodilessEntity()`);
  } else if (lang === 'java') {
    lines.push(`    .bodyToMono(String.class)`);
  } else {
    lines.push(`    .bodyToMono<String>()`);
  }
  lines.push(`    .block()${semi}`);

  if (secretFields.length > 0) {
    imports.add('org.springframework.beans.factory.annotation.Value');
  }

  const sections: string[] = [];
  if (options.includeImports) {
    const impBlock = formatImports(imports, lang);
    if (impBlock) sections.push(impBlock);
  }
  if (secretFields.length > 0) {
    sections.push(formatSpringValueFields(secretFields, lang).join('\n\n'));
  }
  sections.push(lines.join('\n'));
  if (options.generateDto && dtoResult.dtos.length > 0) {
    sections.push(dtoResult.dtos.map((d) => d.code).join('\n\n'));
  }

  return {
    code: sections.join('\n\n'),
    suggestedFileName,
  };
}
