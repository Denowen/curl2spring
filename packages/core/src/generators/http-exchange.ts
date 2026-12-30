import {
  buildBasicAuthSecrets,
  buildBearerSecret,
  buildHeaderSecret,
  emitSecretExpression,
  formatSpringValueParams,
  isSensitiveHeader,
} from '../secrets.js';
import type { ConversionOptions, DtoGenerationResult, ParsedCurlRequest, SecretSpec } from '../types.js';
import {
  deriveClientName,
  deriveOperationBaseName,
  formatImports,
  quoteString,
  resolveMediaTypeValueExpr,
  sanitizeIdentifier,
  splitBasePath,
} from '../utils.js';

const EXCHANGE_ANNOTATION_MAP: Record<string, string> = {
  GET: 'GetExchange',
  POST: 'PostExchange',
  PUT: 'PutExchange',
  PATCH: 'PatchExchange',
  DELETE: 'DeleteExchange',
};

export function generateHttpExchange(
  req: ParsedCurlRequest,
  options: ConversionOptions,
  dtoResult: DtoGenerationResult,
): { code: string; suggestedFileName: string } {
  const lang = options.language;
  const semi = lang === 'java' ? ';' : '';
  const interfaceName = deriveClientName(req, options.className);
  const methodName = sanitizeIdentifier(deriveOperationBaseName(req), lang, 'callApi', 'camel');
  const ext = lang === 'java' ? 'java' : 'kt';
  const suggestedFileName = `${interfaceName}.${ext}`;

  const imports = new Set<string>([
    'org.springframework.web.service.annotation.HttpExchange',
    ...dtoResult.imports,
  ]);

  const { classPath, methodPath } = splitBasePath(req.path || '/');
  const methodUpper = req.method.toUpperCase();
  const specificAnn = EXCHANGE_ANNOTATION_MAP[methodUpper];

  if (specificAnn) {
    imports.add(`org.springframework.web.service.annotation.${specificAnn}`);
  }

  // Build method annotation attributes
  const annAttrs: string[] = [];
  if (methodPath) {
    annAttrs.push(`url = ${quoteString(methodPath, lang)}`);
  }
  if (req.contentType) {
    const ctVal = resolveMediaTypeValueExpr(req.contentType);
    if (ctVal) {
      if (ctVal.startsWith('MediaType.')) imports.add('org.springframework.http.MediaType');
      annAttrs.push(`contentType = ${ctVal}`);
    }
  }
  if (req.accept) {
    const firstAccept = req.accept.split(',')[0]?.trim();
    const accVal = resolveMediaTypeValueExpr(firstAccept);
    if (accVal) {
      if (accVal.startsWith('MediaType.')) imports.add('org.springframework.http.MediaType');
      annAttrs.push(`accept = ${accVal}`);
    }
  }

  let methodAnnotation: string;
  if (specificAnn) {
    if (annAttrs.length === 0) {
      methodAnnotation = `@${specificAnn}`;
    } else if (annAttrs.length === 1 && methodPath && !req.contentType && !req.accept) {
      methodAnnotation = `@${specificAnn}(${quoteString(methodPath, lang)})`;
    } else {
      methodAnnotation = `@${specificAnn}(${annAttrs.join(', ')})`;
    }
  } else {
    const customAttrs = [`method = ${quoteString(methodUpper, lang)}`, ...annAttrs];
    methodAnnotation = `@HttpExchange(${customAttrs.join(', ')})`;
  }

  // Build method parameters
  const params: string[] = [];
  const usedParamNames = new Set<string>();
  const allocParam = (raw: string, fallback: string): string => {
    let base = sanitizeIdentifier(raw, lang, fallback, 'camel');
    const cleanBase = base.replace(/`/g, '');
    if (!usedParamNames.has(cleanBase)) {
      usedParamNames.add(cleanBase);
      return base;
    }
    let idx = 2;
    while (usedParamNames.has(`${cleanBase}${idx}`)) idx++;
    usedParamNames.add(`${cleanBase}${idx}`);
    return base.startsWith('`') ? `${base.slice(0, -1)}${idx}\`` : `${base}${idx}`;
  };

  // Query parameters (deduplicate keys with List<String>)
  const queryMap = new Map<string, string[]>();
  for (const qp of req.queryParams) {
    const list = queryMap.get(qp.key) ?? [];
    list.push(qp.value);
    queryMap.set(qp.key, list);
  }
  for (const [key, values] of queryMap.entries()) {
    imports.add('org.springframework.web.bind.annotation.RequestParam');
    const pName = allocParam(key, 'param');
    const isMulti = values.length > 1;
    if (isMulti) imports.add('java.util.List');
    const type = isMulti ? 'List<String>' : 'String';
    params.push(
      lang === 'java'
        ? `@RequestParam(${quoteString(key, lang)}) ${type} ${pName}`
        : `@RequestParam(${quoteString(key, lang)}) ${pName}: ${type}`,
    );
  }

  // Non-auth, non-content headers as @RequestHeader
  for (const h of req.headers) {
    const lower = h.key.toLowerCase();
    if (lower === 'content-type' || lower === 'accept') continue;
    // Skip auth/sensitive headers on interface if Bean config handles them via defaultHeader
    if (options.includeBeanConfig && isSensitiveHeader(h.key)) continue;
    imports.add('org.springframework.web.bind.annotation.RequestHeader');
    const pName = allocParam(h.key, 'header');
    params.push(
      lang === 'java'
        ? `@RequestHeader(${quoteString(h.key, lang)}) String ${pName}`
        : `@RequestHeader(${quoteString(h.key, lang)}) ${pName}: String`,
    );
  }

  // If Bean config is OFF, surface auth as @RequestHeader parameter
  if (!options.includeBeanConfig && (req.bearerToken !== undefined || req.basicAuth)) {
    imports.add('org.springframework.web.bind.annotation.RequestHeader');
    imports.add('org.springframework.http.HttpHeaders');
    params.push(
      lang === 'java'
        ? `@RequestHeader(HttpHeaders.AUTHORIZATION) String authorization`
        : `@RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String`,
    );
  }

  // Cookies as @CookieValue
  for (const c of req.cookies) {
    imports.add('org.springframework.web.bind.annotation.CookieValue');
    const pName = allocParam(c.name, 'cookie');
    params.push(
      lang === 'java'
        ? `@CookieValue(${quoteString(c.name, lang)}) String ${pName}`
        : `@CookieValue(${quoteString(c.name, lang)}) ${pName}: String`,
    );
  }

  // Body parameters
  if (req.bodyKind === 'json') {
    imports.add('org.springframework.web.bind.annotation.RequestBody');
    const bodyType =
      options.generateDto && dtoResult.rootTypeName ? dtoResult.rootTypeName : 'String';
    params.push(
      lang === 'java'
        ? `@RequestBody ${bodyType} request`
        : `@RequestBody request: ${bodyType}`,
    );
  } else if (req.bodyKind === 'form') {
    imports.add('org.springframework.web.bind.annotation.RequestBody');
    imports.add('org.springframework.util.MultiValueMap');
    params.push(
      lang === 'java'
        ? `@RequestBody MultiValueMap<String, String> formData`
        : `@RequestBody formData: MultiValueMap<String, String>`,
    );
  } else if (req.bodyKind === 'multipart') {
    imports.add('org.springframework.web.bind.annotation.RequestPart');
    for (const part of req.multipartParts) {
      const pName = allocParam(part.name, 'part');
      if (part.isFile) {
        imports.add('org.springframework.core.io.Resource');
        params.push(
          lang === 'java'
            ? `@RequestPart(${quoteString(part.name, lang)}) Resource ${pName}`
            : `@RequestPart(${quoteString(part.name, lang)}) ${pName}: Resource`,
        );
      } else {
        params.push(
          lang === 'java'
            ? `@RequestPart(${quoteString(part.name, lang)}) String ${pName}`
            : `@RequestPart(${quoteString(part.name, lang)}) ${pName}: String`,
        );
      }
    }
  } else if (req.bodyKind === 'file') {
    imports.add('org.springframework.web.bind.annotation.RequestBody');
    imports.add('org.springframework.core.io.Resource');
    params.push(
      lang === 'java'
        ? `@RequestBody Resource body`
        : `@RequestBody body: Resource`,
    );
  } else if (req.bodyKind === 'raw') {
    imports.add('org.springframework.web.bind.annotation.RequestBody');
    params.push(
      lang === 'java'
        ? `@RequestBody String body`
        : `@RequestBody body: String`,
    );
  }

  // Return type
  const isHead = methodUpper === 'HEAD';
  if (isHead) {
    imports.add('org.springframework.http.ResponseEntity');
  }
  const returnType = isHead ? 'ResponseEntity<Void>' : 'String';

  // Interface header
  const classAnn = classPath ? `@HttpExchange(${quoteString(classPath, lang)})` : '@HttpExchange';
  const ifaceLines: string[] = [];
  ifaceLines.push(classAnn);
  ifaceLines.push(lang === 'java' ? `public interface ${interfaceName} {` : `interface ${interfaceName} {`);
  ifaceLines.push('');
  ifaceLines.push(`    ${methodAnnotation}`);

  if (params.length === 0) {
    ifaceLines.push(
      lang === 'java'
        ? `    ${returnType} ${methodName}();`
        : `    fun ${methodName}(): ${returnType}`,
    );
  } else {
    const paramBlock = params.map((p) => `        ${p}`).join(',\n');
    if (lang === 'java') {
      ifaceLines.push(`    ${returnType} ${methodName}(`);
      ifaceLines.push(paramBlock);
      ifaceLines.push(`    );`);
    } else {
      ifaceLines.push(`    fun ${methodName}(`);
      ifaceLines.push(paramBlock);
      ifaceLines.push(`    ): ${returnType}`);
    }
  }

  // Nested DTOs inside interface for clean single-file copy-paste
  if (options.generateDto && dtoResult.dtos.length > 0) {
    ifaceLines.push('');
    for (const dto of dtoResult.dtos) {
      const indented = dto.code
        .split('\n')
        .map((line) => (line ? `    ${line}` : ''))
        .join('\n');
      ifaceLines.push(indented);
      ifaceLines.push('');
    }
    // Remove extra trailing blank line before closing brace
    ifaceLines.pop();
  }

  ifaceLines.push('}');

  // Optional Spring @Bean configuration snippet
  const secretSpecs: SecretSpec[] = [];
  let beanConfigBlock = '';
  if (options.includeBeanConfig) {
    imports.add('org.springframework.context.annotation.Bean');
    imports.add('org.springframework.context.annotation.Configuration');
    imports.add('org.springframework.web.client.RestClient');
    imports.add('org.springframework.web.client.support.RestClientAdapter');
    imports.add('org.springframework.web.service.invoker.HttpServiceProxyFactory');

    const beanName = sanitizeIdentifier(interfaceName, lang, 'apiClient', 'camel');
    const configClassName = `${interfaceName}Config`;
    const builderLines: string[] = [];
    builderLines.push(`            .baseUrl(${quoteString(req.baseUrl, lang)})`);

    if (req.bearerToken !== undefined) {
      const spec = buildBearerSecret(req, req.bearerToken);
      const expr = emitSecretExpression(spec, options.secretMode, lang, secretSpecs);
      builderLines.push(
        lang === 'java'
          ? `            .defaultHeaders(headers -> headers.setBearerAuth(${expr}))`
          : `            .defaultHeaders { headers -> headers.setBearerAuth(${expr}) }`,
      );
    } else if (req.basicAuth) {
      const { user, pass } = buildBasicAuthSecrets(req, req.basicAuth.username, req.basicAuth.password);
      const userExpr = emitSecretExpression(user, options.secretMode, lang, secretSpecs);
      const passExpr = pass ? emitSecretExpression(pass, options.secretMode, lang, secretSpecs) : '""';
      builderLines.push(
        lang === 'java'
          ? `            .defaultHeaders(headers -> headers.setBasicAuth(${userExpr}, ${passExpr}))`
          : `            .defaultHeaders { headers -> headers.setBasicAuth(${userExpr}, ${passExpr}) }`,
      );
    }

    for (const h of req.headers) {
      if (!isSensitiveHeader(h.key)) continue;
      const spec = buildHeaderSecret(req, h.key, h.value);
      const expr = emitSecretExpression(spec, options.secretMode, lang, secretSpecs);
      builderLines.push(`            .defaultHeader(${quoteString(h.key, lang)}, ${expr})`);
    }

    if (secretSpecs.length > 0) {
      imports.add('org.springframework.beans.factory.annotation.Value');
    }

    const factoryParams =
      secretSpecs.length > 0 ? formatSpringValueParams(secretSpecs, lang).join(', ') : '';

    if (lang === 'java') {
      beanConfigBlock = [
        '@Configuration',
        `public class ${configClassName} {`,
        '',
        '    @Bean',
        `    public ${interfaceName} ${beanName}(${factoryParams}) {`,
        '        RestClient restClient = RestClient.builder()',
        ...builderLines,
        `            .build()${semi}`,
        '',
        '        HttpServiceProxyFactory factory = HttpServiceProxyFactory',
        '            .builderFor(RestClientAdapter.create(restClient))',
        `            .build()${semi}`,
        '',
        `        return factory.createClient(${interfaceName}.class)${semi}`,
        '    }',
        '}',
      ].join('\n');
    } else {
      beanConfigBlock = [
        '@Configuration',
        `class ${configClassName} {`,
        '',
        '    @Bean',
        `    fun ${beanName}(${factoryParams}): ${interfaceName} {`,
        '        val restClient = RestClient.builder()',
        ...builderLines,
        '            .build()',
        '',
        '        val factory = HttpServiceProxyFactory',
        '            .builderFor(RestClientAdapter.create(restClient))',
        '            .build()',
        '',
        `        return factory.createClient(${interfaceName}::class.java)`,
        '    }',
        '}',
      ].join('\n');
    }
  }

  const sections: string[] = [];
  if (options.includeImports) {
    const impBlock = formatImports(imports, lang);
    if (impBlock) sections.push(impBlock);
  }
  sections.push(ifaceLines.join('\n'));
  if (beanConfigBlock) {
    sections.push(beanConfigBlock);
  }

  return {
    code: sections.join('\n\n'),
    suggestedFileName,
  };
}
