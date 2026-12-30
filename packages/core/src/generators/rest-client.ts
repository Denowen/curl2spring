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

export function generateRestClient(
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
    'org.springframework.web.client.RestClient',
    ...dtoResult.imports,
  ]);
  const secretFields: SecretSpec[] = [];
  const prepLines: string[] = [];

  if (lang === 'kotlin') {
    imports.add('org.springframework.web.client.body');
  }

  // Body setup before fluent call
  let bodyExpr: string | undefined;

  if (req.bodyKind === 'json') {
    if (options.generateDto && dtoResult.instanceExpression) {
      bodyExpr = dtoResult.instanceExpression;
    } else if (req.jsonBody !== undefined) {
      bodyExpr = formatTextBlock(JSON.stringify(req.jsonBody, null, 2), '        ', lang);
    } else if (req.rawBody !== undefined) {
      bodyExpr = formatTextBlock(req.rawBody, '        ', lang);
    }
  } else if (req.bodyKind === 'form') {
    imports.add('org.springframework.util.LinkedMultiValueMap');
    imports.add('org.springframework.util.MultiValueMap');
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
    bodyExpr = 'formData';
  } else if (req.bodyKind === 'multipart') {
    imports.add('org.springframework.http.client.MultipartBodyBuilder');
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
    bodyExpr = 'multipartBuilder.build()';
  } else if (req.bodyKind === 'file' && req.bodyFilePath) {
    imports.add('org.springframework.core.io.FileSystemResource');
    bodyExpr =
      lang === 'java'
        ? `new FileSystemResource(${quoteString(req.bodyFilePath, lang)})`
        : `FileSystemResource(${quoteString(req.bodyFilePath, lang)})`;
  } else if (req.bodyKind === 'raw' && req.rawBody !== undefined) {
    bodyExpr = formatTextBlock(req.rawBody, '        ', lang);
  }

  // Client builder
  const lines: string[] = [];
  if (lang === 'java') {
    lines.push(`RestClient restClient = RestClient.builder()`);
  } else {
    lines.push(`val restClient = RestClient.builder()`);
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
  const resultDecl = lang === 'java'
    ? isHead ? 'ResponseEntity<Void> response = ' : 'String response = '
    : 'val response = ';

  if (isHead) {
    imports.add('org.springframework.http.ResponseEntity');
  }

  const hasBody = bodyExpr !== undefined;
  const isBodySpec = BODY_VERBS.has(methodUpper) || hasBody;

  if (hasBody && !BODY_VERBS.has(methodUpper)) {
    imports.add('org.springframework.http.HttpMethod');
    if (STANDARD_VERBS.has(methodUpper)) {
      lines.push(`${resultDecl}restClient.method(HttpMethod.${methodUpper})`);
    } else {
      lines.push(`${resultDecl}restClient.method(HttpMethod.valueOf(${quoteString(methodUpper, lang)}))`);
    }
  } else if (STANDARD_VERBS.has(methodUpper)) {
    lines.push(`${resultDecl}restClient.${methodUpper.toLowerCase()}()`);
  } else {
    imports.add('org.springframework.http.HttpMethod');
    lines.push(`${resultDecl}restClient.method(HttpMethod.valueOf(${quoteString(methodUpper, lang)}))`);
  }

  // URI + Query params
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

  // Auth headers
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

  // Remaining headers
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

  // Cookies — RestClient does NOT have `.cookie()`, use `HttpHeaders.COOKIE`
  if (req.cookies.length > 0) {
    imports.add('org.springframework.http.HttpHeaders');
    const cookieStr = req.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    lines.push(`    .header(HttpHeaders.COOKIE, ${quoteString(cookieStr, lang)})`);
  }

  // Body
  if (bodyExpr !== undefined) {
    lines.push(`    .body(${bodyExpr})`);
  }

  // Retrieve
  lines.push(`    .retrieve()`);
  if (isHead) {
    lines.push(`    .toBodilessEntity()${semi}`);
  } else if (lang === 'java') {
    lines.push(`    .body(String.class)${semi}`);
  } else {
    lines.push(`    .body<String>()${semi}`);
  }

  // Add @Value import if spring-value fields were generated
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
