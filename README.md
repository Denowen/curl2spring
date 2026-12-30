# curl2spring

[![CI](https://github.com/Denowen/curl2spring/actions/workflows/ci.yml/badge.svg)](https://github.com/Denowen/curl2spring/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Spring Boot 3.2+ / 4.x](https://img.shields.io/badge/Spring%20Boot-3.2%2B%20%2F%204.x-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![100% Client-Side](https://img.shields.io/badge/Privacy-100%25%20Client--Side-blue)](#privacy--security)

**Convert any `curl` command into clean, idiomatic Spring `RestClient`, `WebClient`, or declarative `@HttpExchange` code — in Java or Kotlin, with automatic `record` / `data class` DTO generation.**

> **[Try the Live Web App](https://denowen.github.io/curl2spring/)** — zero install, works completely offline in your browser. Your tokens and payloads never leave your machine.

---

## Why curl2spring?

Existing tools like `curlconverter` generate classic `java.net.http.HttpClient`, `HttpURLConnection`, or `OkHttp` snippets — not modern Spring HTTP clients. Pasting `curl` commands into an LLM is slow, non-deterministic, and often hallucinates deprecated `RestTemplate` code or invalid fluent calls.

| Feature | `curl2spring` | `curlconverter` | LLM Chat |
| :--- | :---: | :---: | :---: |
| Spring `RestClient` (Boot 3.2+ / 4.x) | **Yes** | No | Sometimes |
| Spring `WebClient` (Reactive) | **Yes** | No | Sometimes |
| Spring `@HttpExchange` Interface + Proxy Factory | **Yes** | No | Rarely |
| Java **and** Kotlin output | **Yes** | Java only | Yes |
| Auto JSON → Java `record` / Kotlin `data class` DTO | **Yes** | No | Manual prompt |
| Auto secret redaction (`System.getenv` / `@Value`) | **Yes** | No | Manual |
| 100% deterministic & offline in browser | **Yes** | Yes | No |
| Reusable npm core package & CLI | **Yes** | Yes | No |

---

## Example

### Input `curl`

```bash
curl https://api.openai.com/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer sk-proj-example123" \
  -d '{
    "model": "gpt-4o-mini",
    "max_tokens": 256,
    "messages": [
      { "role": "user", "content": "Hello Spring!" }
    ]
  }'
```

### Output: Spring `@HttpExchange` (Java + `record` DTO)

```java
@HttpExchange("/v1")
public interface OpenAiClient {

    @PostExchange(url = "/chat/completions", contentType = MediaType.APPLICATION_JSON_VALUE)
    String createChatCompletion(
        @RequestBody CreateChatCompletionRequest request
    );

    record CreateChatCompletionRequest(
        String model,
        @JsonProperty("max_tokens") Integer maxTokens,
        List<MessagesItem> messages
    ) {}

    record MessagesItem(
        String role,
        String content
    ) {}
}
```

### Output: Spring `RestClient` (Java)

```java
RestClient restClient = RestClient.builder()
    .baseUrl("https://api.openai.com")
    .build();

String response = restClient.post()
    .uri("/v1/chat/completions")
    .headers(headers -> headers.setBearerAuth(System.getenv("OPENAI_API_KEY")))
    .contentType(MediaType.APPLICATION_JSON)
    .body(new CreateChatCompletionRequest(
        "gpt-4o-mini",
        256,
        List.of(new MessagesItem("user", "Hello Spring!"))
    ))
    .retrieve()
    .body(String.class);
```

---

## Features

- **Full cURL Flag Support:** `-X`, `-H`, `-d`, `--data-raw`, `--data-binary`, `--data-urlencode`, `--json`, `-u`, `--oauth2-bearer`, `-G`, `-I`, `-b`, `-F`/`--form-string`, `-A`, `-e`, `--url`, short-flag clustering (`-sSL`, `-sXPOST`), inline values (`-H"K: V"`), and multiline continuations (bash `\`, PowerShell `` ` ``, CMD `^`).
- **3 Modern Spring Targets:**
  - `RestClient` (Spring Framework 6.1+ / Boot 3.2+ / 4.x) — uses `HttpHeaders.COOKIE` (never invalid `.cookie()` calls on `RestClient`).
  - `WebClient` (Spring WebFlux) — uses reactive `.bodyToMono(...)` and `.cookie(...)`.
  - `@HttpExchange` declarative HTTP interface — with typed `@RequestBody`, `@RequestParam`, `@RequestHeader`, `@CookieValue`, `@RequestPart`, plus optional `HttpServiceProxyFactory` + `RestClientAdapter` `@Bean` wiring.
- **Java & Kotlin Support:** Idiomatic Java `record`s & Text Blocks (`"""`), and idiomatic Kotlin `data class`es, triple-quoted strings, and reified `.body<String>()` / `.bodyToMono<String>()` extensions.
- **Smart DTO Generation:** Recursively infers Java `record` or Kotlin `data class` DTOs from JSON payloads, automatically adds `@JsonProperty` for non-camelCase keys, escapes reserved keywords, handles `Integer`/`Long`/`Double`/`Boolean`/`List`/`Map`, and populates the constructor call directly.
- **Secret Protection:** Detects Bearer tokens, Basic auth, and sensitive headers (`Authorization`, `X-API-Key`, `API-Key`, etc.) and emits host-aware `System.getenv("OPENAI_API_KEY")` or `@Value("${openai.api-key}")` placeholders — or raw values when explicitly toggled.
- **Shareable URLs:** Encode your snippet and options in the URL hash (`#state=...`) with zero backend storage.

---

## CLI Usage

> **Note:** `curl2spring` is not published to the npm registry yet (`npx curl2spring` is planned for an upcoming release). For now, build and link it locally from this repository:

```bash
git clone https://github.com/Denowen/curl2spring.git
cd curl2spring
npm install && npm run build
npm link -w curl2spring
```

Or run it directly without linking: `node packages/cli/dist/index.js [options]`.

```bash
# Pipe a curl command from stdin
echo 'curl -H "Authorization: Bearer tok" https://api.github.com/user' | curl2spring

# Choose target, language, and secret mode
curl2spring --target http-exchange --lang kotlin --secrets spring-value -f request.sh

# Disable DTO generation or Bean config
curl2spring -t rest-client --no-dto --no-imports "curl -X DELETE https://api.example.com/items/42"
```

### Options

| Flag | Values | Default | Description |
| :--- | :--- | :--- | :--- |
| `-t, --target` | `rest-client`, `web-client`, `http-exchange` | `rest-client` | Target Spring HTTP client |
| `-l, --lang` | `java`, `kotlin` | `java` | Output language |
| `--dto` / `--no-dto` | boolean | `true` | Generate `record` / `data class` DTOs for JSON bodies |
| `--secrets` | `env`, `spring-value`, `none` | `env` | How to emit detected credentials & API keys |
| `--imports` / `--no-imports` | boolean | `true` | Include Java/Kotlin import statements |
| `--bean` / `--no-bean` | boolean | `true` | Include `@Bean` proxy factory snippet for `@HttpExchange` |
| `-f, --file` | `<path>` | — | Read cURL command from a file |
| `-v, --version` | — | — | Print CLI version |
| `-h, --help` | — | — | Show help message |

---

## Architecture

This repository is organized as an npm workspaces monorepo:

```text
curl2spring/
├── packages/
│   ├── core/   # @curl2spring/core — 100% browser-safe tokenizer, parser, DTO & code generators
│   ├── cli/    # curl2spring       — Node.js CLI wrapping @curl2spring/core
│   └── web/    # @curl2spring/web  — Vite + React static SPA deployed to GitHub Pages
└── .github/
    ├── workflows/   # CI (typecheck, test, build) & GitHub Pages deployment
    └── ISSUE_TEMPLATE/
```

Because `@curl2spring/core` has **zero Node-only dependencies**, the exact same engine runs in the browser, in the CLI, and can be embedded in future VS Code or IntelliJ tooling with no duplicated logic.

---

## Local Development

```bash
npm install        # Install workspace dependencies
npm run dev        # Start the web app in dev mode
npm run typecheck  # Type-check core, cli, and web
npm test           # Run Vitest unit & real-world API test suites
npm run build      # Build all three packages
```

---

## Privacy & Security

Everything in the web app executes **100% locally in your browser**. No analytics scripts, no backend server, and no external API calls are made with your pasted `curl` commands.

---

## Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines and how to add new real-world cURL test fixtures.

---

## License

[MIT](./LICENSE) © 2026 Denowen
