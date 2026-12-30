import { describe, expect, it } from 'vitest';
import { generateDtos, parseCurl } from '@curl2spring/core';

describe('generateDtos', () => {
  it('generates Java record DTOs with nested objects, arrays, and @JsonProperty', () => {
    const req = parseCurl(`curl -X POST https://api.openai.com/v1/chat/completions \
      -H "Content-Type: application/json" \
      -d '{"model":"gpt-4o","max_tokens":512,"temperature":0.5,"stream":false,"big_id":9999999999,"extra":null,"messages":[{"role":"user","content":"Hi"}]}'`);

    const result = generateDtos(req, 'java');
    expect(result.dtos.length).toBe(2);
    expect(result.rootTypeName).toBe('CreateChatCompletionRequest');

    const rootCode = result.dtos[0]!.code;
    expect(rootCode).toContain('public record CreateChatCompletionRequest(');
    expect(rootCode).toContain('String model');
    expect(rootCode).toContain('@JsonProperty("max_tokens") Integer maxTokens');
    expect(rootCode).toContain('Double temperature');
    expect(rootCode).toContain('Boolean stream');
    expect(rootCode).toContain('@JsonProperty("big_id") Long bigId');
    expect(rootCode).toContain('Object extra');
    expect(rootCode).toContain('List<MessagesItem> messages');

    expect(result.instanceExpression).toContain('new CreateChatCompletionRequest(');
    expect(result.instanceExpression).toContain('9999999999L');
    expect(result.instanceExpression).toContain('List.of(new MessagesItem("user", "Hi"))');
  });

  it('generates Kotlin data classes with Int, Any?, and listOf', () => {
    const req = parseCurl(`curl -X POST https://api.example.com/v1/users \
      -H "Content-Type: application/json" \
      -d '{"user_name":"ada","age":36,"note":null,"tags":["admin","dev"]}'`);

    const result = generateDtos(req, 'kotlin');
    const code = result.dtos[0]!.code;
    expect(code).toContain('data class CreateUserRequest(');
    expect(code).toContain('@JsonProperty("user_name") val userName: String');
    expect(code).toContain('val age: Int');
    expect(code).toContain('val note: Any?');
    expect(code).toContain('val tags: List<String>');
    expect(result.instanceExpression).toContain('listOf("admin", "dev")');
  });

  it('sanitizes Java and Kotlin reserved keywords safely', () => {
    const req = parseCurl(`curl -X POST https://api.example.com/v1/events \
      -H "Content-Type: application/json" \
      -d '{"class":"info","default":true,"val":"x","object":"order"}'`);

    const javaRes = generateDtos(req, 'java');
    expect(javaRes.dtos[0]!.code).toContain('@JsonProperty("class") String classValue');
    expect(javaRes.dtos[0]!.code).toContain('@JsonProperty("default") Boolean defaultValue');

    const ktRes = generateDtos(req, 'kotlin');
    expect(ktRes.dtos[0]!.code).toContain('@JsonProperty("class") val `class`: String');
    expect(ktRes.dtos[0]!.code).toContain('@JsonProperty("val") val `val`: String');
    expect(ktRes.dtos[0]!.code).toContain('@JsonProperty("object") val `object`: String');
  });

  it('handles top-level JSON array of objects and marks optional Kotlin fields nullable', () => {
    const req = parseCurl(`curl -X POST https://api.example.com/v1/bulk \
      -H "Content-Type: application/json" \
      -d '[{"id":1,"name":"a"},{"id":2,"name":"b","active":true}]'`);

    const javaRes = generateDtos(req, 'java');
    expect(javaRes.rootTypeName).toBe('List<CreateBulkItem>');
    expect(javaRes.dtos[0]!.code).toContain('Boolean active');
    expect(javaRes.instanceExpression).toContain('List.of(new CreateBulkItem(1, "a", null)');

    const ktRes = generateDtos(req, 'kotlin');
    expect(ktRes.dtos[0]!.code).toContain('val id: Int');
    expect(ktRes.dtos[0]!.code).toContain('val active: Boolean?');
  });

  it('uses Arrays.asList instead of List.of when Java array contains null', () => {
    const req = parseCurl(`curl -X POST https://api.example.com/v1/tags \
      -H "Content-Type: application/json" \
      -d '{"tags":["alpha",null,"beta"]}'`);

    const res = generateDtos(req, 'java');
    expect(res.imports).toContain('java.util.Arrays');
    expect(res.instanceExpression).toContain('Arrays.asList("alpha", null, "beta")');
    expect(res.instanceExpression).not.toContain('List.of("alpha", null');
  });
});
