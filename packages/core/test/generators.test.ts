import { describe, expect, it } from 'vitest';
import { convertCurl } from '@curl2spring/core';

const OPENAI_CURL = `curl https://api.openai.com/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-secret-123" \\
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'`;

describe('Spring code generators', () => {
  it('generates Java RestClient with env secret and record DTO', () => {
    const res = convertCurl(OPENAI_CURL, {
      target: 'rest-client',
      language: 'java',
      generateDto: true,
      secretMode: 'env',
    });
    expect(res.suggestedFileName).toBe('OpenAiClient.java');
    expect(res.code).toContain('RestClient.builder()');
    expect(res.code).toContain('.baseUrl("https://api.openai.com")');
    expect(res.code).toContain('headers.setBearerAuth(System.getenv("OPENAI_API_KEY"))');
    expect(res.code).toContain('public record CreateChatCompletionRequest(');
    expect(res.code).toContain('.body(String.class);');
    expect(res.code).not.toContain('sk-secret-123');
  });

  it('generates Kotlin RestClient with reified body<String>()', () => {
    const res = convertCurl(OPENAI_CURL, {
      target: 'rest-client',
      language: 'kotlin',
      generateDto: true,
      secretMode: 'env',
    });
    expect(res.suggestedFileName).toBe('OpenAiClient.kt');
    expect(res.code).toContain('import org.springframework.web.client.body');
    expect(res.code).toContain('System.getenv("OPENAI_API_KEY") ?: ""');
    expect(res.code).toContain('.body<String>()');
    expect(res.code).toContain('data class CreateChatCompletionRequest(');
  });

  it('never emits .cookie() on RestClient and uses HttpHeaders.COOKIE instead', () => {
    const curl = `curl -b "session=xyz; theme=dark" https://api.example.com/profile`;
    const restRes = convertCurl(curl, { target: 'rest-client', language: 'java' });
    expect(restRes.code).toContain('.header(HttpHeaders.COOKIE, "session=xyz; theme=dark")');
    expect(restRes.code).not.toContain('.cookie(');

    const webRes = convertCurl(curl, { target: 'web-client', language: 'java' });
    expect(webRes.code).toContain('.cookie("session", "xyz")');
    expect(webRes.code).toContain('.cookie("theme", "dark")');

    const exchangeRes = convertCurl(curl, { target: 'http-exchange', language: 'java' });
    expect(exchangeRes.code).toContain('@CookieValue("session") String session');
    expect(exchangeRes.code).toContain('@CookieValue("theme") String theme');
  });

  it('generates Java and Kotlin WebClient with reactive bodyToMono', () => {
    const javaRes = convertCurl(OPENAI_CURL, { target: 'web-client', language: 'java' });
    expect(javaRes.code).toContain('WebClient.builder()');
    expect(javaRes.code).toContain('.bodyValue(new CreateChatCompletionRequest(');
    expect(javaRes.code).toContain('.bodyToMono(String.class)');
    expect(javaRes.code).toContain('.block();');

    const ktRes = convertCurl(OPENAI_CURL, { target: 'web-client', language: 'kotlin' });
    expect(ktRes.code).toContain('import org.springframework.web.reactive.function.client.bodyToMono');
    expect(ktRes.code).toContain('.bodyToMono<String>()');
  });

  it('generates @HttpExchange interface with Bean config and supports toggling Bean config off', () => {
    const withBean = convertCurl(OPENAI_CURL, {
      target: 'http-exchange',
      language: 'java',
      includeBeanConfig: true,
      secretMode: 'spring-value',
    });
    expect(withBean.code).toContain('@HttpExchange("/v1")');
    expect(withBean.code).toContain('public interface OpenAiClient {');
    expect(withBean.code).toContain('@PostExchange(url = "/chat/completions", contentType = MediaType.APPLICATION_JSON_VALUE)');
    expect(withBean.code).toContain('HttpServiceProxyFactory');
    expect(withBean.code).toContain('RestClientAdapter.create(restClient)');
    expect(withBean.code).toContain('@Value("${openai.api-key}")');

    const withoutBean = convertCurl(OPENAI_CURL, {
      target: 'http-exchange',
      language: 'java',
      includeBeanConfig: false,
    });
    expect(withoutBean.code).not.toContain('HttpServiceProxyFactory');
    expect(withoutBean.code).toContain('@RequestHeader(HttpHeaders.AUTHORIZATION) String authorization');
  });

  it('supports raw secret mode when explicitly requested', () => {
    const res = convertCurl(OPENAI_CURL, {
      target: 'rest-client',
      language: 'java',
      secretMode: 'none',
    });
    expect(res.code).toContain('setBearerAuth("sk-secret-123")');
  });

  it('emits raw Text Block when generateDto is false', () => {
    const res = convertCurl(OPENAI_CURL, {
      target: 'rest-client',
      language: 'java',
      generateDto: false,
    });
    expect(res.code).not.toContain('record CreateChatCompletionRequest');
    expect(res.code).toContain('model');
  });

  it('generates form-urlencoded and multipart requests across all clients', () => {
    const formCurl = `curl -X POST https://auth.example.com/oauth/token -d "grant_type=client_credentials&scope=read"`;
    expect(convertCurl(formCurl, { target: 'rest-client' }).code).toContain('LinkedMultiValueMap');
    expect(convertCurl(formCurl, { target: 'web-client' }).code).toContain('BodyInserters.fromFormData(formData)');
    expect(convertCurl(formCurl, { target: 'http-exchange' }).code).toContain('MultiValueMap<String, String> formData');

    const mpCurl = `curl -X POST https://api.example.com/files -F "file=@./a.pdf;type=application/pdf" -F "tag=invoice"`;
    expect(convertCurl(mpCurl, { target: 'rest-client' }).code).toContain('MultipartBodyBuilder');
    expect(convertCurl(mpCurl, { target: 'web-client' }).code).toContain('BodyInserters.fromMultipartData');
    expect(convertCurl(mpCurl, { target: 'http-exchange' }).code).toContain('@RequestPart("file") Resource file');
  });

  it('omits imports cleanly when includeImports is false', () => {
    const res = convertCurl('curl https://api.github.com/zen', {
      target: 'rest-client',
      includeImports: false,
    });
    expect(res.code).not.toContain('import ');
  });

  it('emits empty password for Stripe-style Basic Auth (-u sk_test_123:)', () => {
    const stripeCurl = `curl https://api.stripe.com/v1/customers -u sk_test_123: -d email=jane@example.com`;

    const restRes = convertCurl(stripeCurl, { target: 'rest-client', language: 'java', secretMode: 'env' });
    expect(restRes.code).toContain('headers.setBasicAuth(System.getenv("STRIPE_API_KEY"), "")');

    const webRes = convertCurl(stripeCurl, { target: 'web-client', language: 'java', secretMode: 'env' });
    expect(webRes.code).toContain('headers.setBasicAuth(System.getenv("STRIPE_API_KEY"), "")');

    const exRes = convertCurl(stripeCurl, { target: 'http-exchange', language: 'java', secretMode: 'env' });
    expect(exRes.code).toContain('headers.setBasicAuth(System.getenv("STRIPE_API_KEY"), "")');

    const springValRes = convertCurl(stripeCurl, { target: 'rest-client', language: 'java', secretMode: 'spring-value' });
    expect(springValRes.code).toContain('@Value("${stripe.api-key}")');
    expect(springValRes.code).toContain('headers.setBasicAuth(stripeApiKey, "")');
  });

  it('uses .method(HttpMethod.GET/DELETE) when body is present on non-body verbs', () => {
    const getBodyCurl = `curl -X GET http://localhost:9200/orders/_search -H "Content-Type: application/json" -d '{"query":{"match_all":{}}}'`;
    const delBodyCurl = `curl -X DELETE https://api.example.com/v1/items -H "Content-Type: application/json" -d '{"ids":[1,2]}'`;

    const restGet = convertCurl(getBodyCurl, { target: 'rest-client', language: 'java' });
    expect(restGet.code).toContain('restClient.method(HttpMethod.GET)');
    expect(restGet.code).toContain('import org.springframework.http.HttpMethod;');
    expect(restGet.code).not.toContain('restClient.get()');

    const webDel = convertCurl(delBodyCurl, { target: 'web-client', language: 'java' });
    expect(webDel.code).toContain('webClient.method(HttpMethod.DELETE)');
    expect(webDel.code).not.toContain('webClient.delete()');
  });

  it('uses .header(HttpHeaders.CONTENT_TYPE, ...) instead of .contentType() on bodyless GET', () => {
    const curl = `curl -X GET https://api.example.com/v1/status -H "Content-Type: application/json"`;

    const restRes = convertCurl(curl, { target: 'rest-client', language: 'java' });
    expect(restRes.code).toContain('.header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)');
    expect(restRes.code).not.toContain('.contentType(');

    const webRes = convertCurl(curl, { target: 'web-client', language: 'java' });
    expect(webRes.code).toContain('.header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)');
    expect(webRes.code).not.toContain('.contentType(');
  });

  it('pretty-prints minified JSON as a multiline Text Block when generateDto is false', () => {
    const curl = `curl -X POST https://api.example.com/v1/items -H "Content-Type: application/json" -d '{"name":"widget","count":3}'`;
    const res = convertCurl(curl, { target: 'rest-client', language: 'java', generateDto: false });
    expect(res.code).toContain('"""\n');
    expect(res.code).toContain('        {\n          "name": "widget",\n          "count": 3\n        }');
  });

  it('marks only the root Java DTO record as public in RestClient and WebClient outputs', () => {
    const res = convertCurl(OPENAI_CURL, { target: 'rest-client', language: 'java', generateDto: true });
    expect(res.code).toContain('public record CreateChatCompletionRequest(');
    expect(res.code).toContain('\nrecord MessagesItem(');
    expect(res.code).not.toContain('public record MessagesItem(');
  });

  it('escapes both $ and triple quotes in Kotlin raw strings without double-escaping', () => {
    const curl = `curl -X POST https://api.example.com/v1/notes -H "Content-Type: text/plain" -d $'Price is $10\\nQuote: """hi"""'`;
    const res = convertCurl(curl, { target: 'rest-client', language: 'kotlin', generateDto: false });
    expect(res.code).toContain("${'$'}10");
    expect(res.code).toContain('${"\\"\\"\\""}hi${"\\"\\"\\""}');
    expect(res.code).not.toContain("${'$'}{\"\\\"\\\"\\\"\"}");
  });
});
