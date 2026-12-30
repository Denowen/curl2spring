import type { DtoGenerationResult, GeneratedDto, ParsedCurlRequest, TargetLanguage } from './types.js';
import {
  deriveDtoRootName,
  isValidUnescapedIdentifier,
  quoteString,
  sanitizeIdentifier,
  toPascalCase,
} from './utils.js';

interface DtoField {
  originalKey: string;
  fieldName: string;
  typeExpr: string;
  needsJsonProperty: boolean;
  nestedSchema?: DtoSchema;
}

interface DtoSchema {
  name: string;
  fields: DtoField[];
  isRoot: boolean;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isDynamicMap(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return true;
  return keys.every((k) => /^\d+$/.test(k) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(k));
}

function inferNumberType(n: number, lang: TargetLanguage): { type: string; expr: string } {
  if (Number.isInteger(n)) {
    if (n >= -2147483648 && n <= 2147483647) {
      return { type: lang === 'java' ? 'Integer' : 'Int', expr: String(n) };
    }
    return { type: 'Long', expr: `${n}L` };
  }
  return { type: 'Double', expr: String(n) };
}

function mergeArrayObjects(items: Array<Record<string, unknown>>): {
  merged: Record<string, unknown>;
  nullableKeys: Set<string>;
} {
  const merged: Record<string, unknown> = {};
  for (const item of items) {
    for (const [k, v] of Object.entries(item)) {
      if (!(k in merged) || merged[k] === null || merged[k] === undefined) {
        merged[k] = v;
      }
    }
  }
  const nullableKeys = new Set<string>();
  for (const k of Object.keys(merged)) {
    for (const item of items) {
      if (!(k in item) || item[k] === null || item[k] === undefined) {
        nullableKeys.add(k);
        break;
      }
    }
  }
  return { merged, nullableKeys };
}

function formatJavaListLiteral(elements: string[], imports: Set<string>): string {
  if (elements.some((e) => e === 'null')) {
    imports.add('java.util.Arrays');
    return `Arrays.asList(${elements.join(', ')})`;
  }
  imports.add('java.util.List');
  return `List.of(${elements.join(', ')})`;
}

export function generateDtos(
  req: ParsedCurlRequest,
  lang: TargetLanguage,
  options: { indent?: string; nestedStatic?: boolean; forcePublic?: boolean } = {},
): DtoGenerationResult {
  if (req.bodyKind !== 'json' || req.jsonBody === undefined) {
    return { dtos: [], imports: [] };
  }

  const rootValue = req.jsonBody;
  if (!isPlainObject(rootValue) && !(Array.isArray(rootValue) && rootValue.some(isPlainObject))) {
    return { dtos: [], imports: [] };
  }

  const imports = new Set<string>();
  const dtos: GeneratedDto[] = [];
  const usedNames = new Set<string>();
  const schemas: DtoSchema[] = [];

  const indent = options.indent ?? '';
  const isNested = Boolean(options.nestedStatic);
  const allowPublicRoot = options.forcePublic !== false && !isNested;

  const allocateName = (preferred: string): string => {
    const base = sanitizeIdentifier(preferred, lang, 'Payload', 'pascal').replace(/`/g, '');
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let counter = 2;
    while (usedNames.has(`${base}${counter}`)) {
      counter++;
    }
    const finalName = `${base}${counter}`;
    usedNames.add(finalName);
    return finalName;
  };

  const inferValueType = (
    value: unknown,
    hintName: string,
  ): { typeExpr: string; nestedSchema?: DtoSchema } => {
    if (value === null || value === undefined) {
      return { typeExpr: lang === 'java' ? 'Object' : 'Any?' };
    }
    if (typeof value === 'boolean') {
      return { typeExpr: 'Boolean' };
    }
    if (typeof value === 'number') {
      return { typeExpr: inferNumberType(value, lang).type };
    }
    if (typeof value === 'string') {
      return { typeExpr: 'String' };
    }
    if (Array.isArray(value)) {
      imports.add('java.util.List');
      if (value.length === 0) {
        return { typeExpr: lang === 'java' ? 'List<Object>' : 'List<Any?>' };
      }
      if (value.every(isPlainObject)) {
        const { merged, nullableKeys } = mergeArrayObjects(value);
        if (Object.keys(merged).length === 0 || isDynamicMap(merged)) {
          imports.add('java.util.Map');
          return {
            typeExpr: lang === 'java' ? 'List<Map<String, Object>>' : 'List<Map<String, Any?>>',
          };
        }
        const itemSchema = buildSchema(merged, `${hintName}Item`, false, nullableKeys);
        return { typeExpr: `List<${itemSchema.name}>`, nestedSchema: itemSchema };
      }

      const items = value.map((el) => inferValueType(el, `${hintName}Item`));
      const uniqueTypes = Array.from(new Set(items.map((it) => it.typeExpr)));
      const intType = lang === 'java' ? 'Integer' : 'Int';
      const elemType =
        uniqueTypes.length === 1
          ? uniqueTypes[0]!
          : uniqueTypes.length === 2 &&
              uniqueTypes.includes(intType) &&
              uniqueTypes.includes('Double')
            ? 'Double'
            : lang === 'java'
              ? 'Object'
              : 'Any?';
      return { typeExpr: `List<${elemType}>` };
    }
    if (isPlainObject(value)) {
      if (Object.keys(value).length === 0 || isDynamicMap(value)) {
        imports.add('java.util.Map');
        return { typeExpr: lang === 'java' ? 'Map<String, Object>' : 'Map<String, Any?>' };
      }
      const nestedSchema = buildSchema(value, hintName, false);
      return { typeExpr: nestedSchema.name, nestedSchema };
    }
    return { typeExpr: lang === 'java' ? 'Object' : 'Any?' };
  };

  const buildSchema = (
    obj: Record<string, unknown>,
    preferredName: string,
    isRoot: boolean,
    nullableKeys: Set<string> = new Set(),
  ): DtoSchema => {
    const name = allocateName(preferredName);
    const fields: DtoField[] = [];
    const nameCounts = new Map<string, number>();

    for (const [rawKey, rawVal] of Object.entries(obj)) {
      let fieldName = sanitizeIdentifier(rawKey, lang, 'value', 'camel');
      const count = (nameCounts.get(fieldName) ?? 0) + 1;
      nameCounts.set(fieldName, count);
      if (count > 1) {
        fieldName = fieldName.startsWith('`')
          ? `${fieldName.slice(0, -1)}${count}\``
          : `${fieldName}${count}`;
      }

      const plainFieldName = fieldName.replace(/`/g, '');
      const needsJsonProperty =
        rawKey !== plainFieldName || !isValidUnescapedIdentifier(rawKey, lang);
      if (needsJsonProperty) {
        imports.add('com.fasterxml.jackson.annotation.JsonProperty');
      }

      const inferred = inferValueType(rawVal, toPascalCase(rawKey) || 'Item');
      const isNullable = nullableKeys.has(rawKey) || rawVal === null || rawVal === undefined;
      const typeExpr =
        lang === 'kotlin' && isNullable && !inferred.typeExpr.endsWith('?')
          ? `${inferred.typeExpr}?`
          : inferred.typeExpr;

      fields.push({
        originalKey: rawKey,
        fieldName,
        typeExpr,
        needsJsonProperty,
        nestedSchema: inferred.nestedSchema,
      });
    }

    const schema: DtoSchema = { name, fields, isRoot };
    schemas.push(schema);
    return schema;
  };

  const renderSchemaInstance = (schema: DtoSchema, obj: Record<string, unknown>): string => {
    const args = schema.fields.map((f) => {
      const val = obj[f.originalKey];
      if (val === undefined || val === null) {
        return 'null';
      }
      if (f.nestedSchema && Array.isArray(val)) {
        const elExprs = val.map((el) =>
          isPlainObject(el) ? renderSchemaInstance(f.nestedSchema!, el) : renderLiteral(el, lang, imports),
        );
        return lang === 'java' ? formatJavaListLiteral(elExprs, imports) : `listOf(${elExprs.join(', ')})`;
      }
      if (f.nestedSchema && isPlainObject(val)) {
        return renderSchemaInstance(f.nestedSchema, val);
      }
      return renderLiteral(val, lang, imports);
    });
    return lang === 'java'
      ? `new ${schema.name}(${args.join(', ')})`
      : `${schema.name}(${args.join(', ')})`;
  };

  const rootPreferred = deriveDtoRootName(req);
  let rootTypeName: string;
  let instanceExpression: string;

  if (isPlainObject(rootValue)) {
    const rootSchema = buildSchema(rootValue, rootPreferred, true);
    rootTypeName = rootSchema.name;
    instanceExpression = renderSchemaInstance(rootSchema, rootValue);
  } else {
    const items = (rootValue as unknown[]).filter(isPlainObject);
    const { merged, nullableKeys } = mergeArrayObjects(items);
    const itemName = rootPreferred.endsWith('Request')
      ? rootPreferred.slice(0, -'Request'.length) + 'Item'
      : `${rootPreferred}Item`;
    const itemSchema = buildSchema(merged, itemName, true, nullableKeys);
    imports.add('java.util.List');
    rootTypeName = `List<${itemSchema.name}>`;
    const elExprs = items.map((item) => renderSchemaInstance(itemSchema, item));
    instanceExpression =
      lang === 'java' ? formatJavaListLiteral(elExprs, imports) : `listOf(${elExprs.join(', ')})`;
  }

  const orderedSchemas = [
    ...schemas.filter((s) => s.isRoot),
    ...schemas.filter((s) => !s.isRoot),
  ];

  for (const schema of orderedSchemas) {
    const visibility = allowPublicRoot && schema.isRoot ? 'public ' : '';
    dtos.push({
      name: schema.name,
      code: renderDto(schema.name, schema.fields, lang, indent, visibility),
      isRoot: schema.isRoot,
    });
  }

  return {
    dtos,
    rootTypeName,
    instanceExpression,
    imports: Array.from(imports),
  };
}

function renderDto(
  name: string,
  fields: DtoField[],
  lang: TargetLanguage,
  indent: string,
  visibility: string,
): string {
  if (fields.length === 0) {
    return lang === 'java'
      ? `${indent}${visibility}record ${name}() {}`
      : `${indent}class ${name}`;
  }

  const fieldLines = fields.map((f) => {
    const ann = f.needsJsonProperty
      ? `@JsonProperty("${f.originalKey.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}") `
      : '';
    if (lang === 'java') {
      return `${indent}    ${ann}${f.typeExpr} ${f.fieldName}`;
    }
    return `${indent}    ${ann}val ${f.fieldName}: ${f.typeExpr}`;
  });

  if (lang === 'java') {
    return `${indent}${visibility}record ${name}(\n${fieldLines.join(',\n')}\n${indent}) {}`;
  }
  return `${indent}data class ${name}(\n${fieldLines.join(',\n')}\n${indent})`;
}

function renderLiteral(value: unknown, lang: TargetLanguage, imports: Set<string>): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return inferNumberType(value, lang).expr;
  if (typeof value === 'string') return quoteString(value, lang);
  if (Array.isArray(value)) {
    const items = value.map((v) => renderLiteral(v, lang, imports));
    return lang === 'java' ? formatJavaListLiteral(items, imports) : `listOf(${items.join(', ')})`;
  }
  if (isPlainObject(value)) {
    return renderMapLiteral(value, lang, imports);
  }
  return 'null';
}

function renderMapLiteral(
  obj: Record<string, unknown>,
  lang: TargetLanguage,
  imports: Set<string>,
): string {
  imports.add('java.util.Map');
  const entries = Object.entries(obj);
  if (entries.length === 0) {
    return lang === 'java' ? 'Map.of()' : 'emptyMap()';
  }
  if (lang === 'java') {
    if (entries.length <= 10) {
      const pairs = entries.map(([k, v]) => `${quoteString(k, lang)}, ${renderLiteral(v, lang, imports)}`);
      return `Map.of(${pairs.join(', ')})`;
    }
    const pairs = entries.map(
      ([k, v]) => `Map.entry(${quoteString(k, lang)}, ${renderLiteral(v, lang, imports)})`,
    );
    return `Map.ofEntries(${pairs.join(', ')})`;
  }
  const pairs = entries.map(([k, v]) => `${quoteString(k, lang)} to ${renderLiteral(v, lang, imports)}`);
  return `mapOf(${pairs.join(', ')})`;
}
