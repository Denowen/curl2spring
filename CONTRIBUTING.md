# Contributing to curl2spring

Thanks for your interest in contributing to **curl2spring**!

## Getting Started

1. Fork the repository and clone it locally.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run checks before opening a pull request:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Monorepo Structure

- `packages/core` — Pure TypeScript tokenizer, parser, secret detector, DTO generator, and Spring code generators. **Must remain 100% browser-compatible** (no `fs`, `path`, `process`, or `Buffer` imports).
- `packages/cli` — Command-line wrapper around `@curl2spring/core`.
- `packages/web` — Static Vite + React web application for GitHub Pages.

## Adding cURL Flag Support or Bug Fixes

When fixing a parsing edge case or adding a new cURL flag:
1. Add a unit test in `packages/core/test/parser.test.ts` or `packages/core/test/tokenizer.test.ts`.
2. If it comes from a real-world API (Stripe, GitHub, OpenAI, Slack, etc.), add a fixture to `packages/core/test/real-world.test.ts`.
3. Ensure generated Spring code uses valid APIs for Spring Boot 3.2+ / 4.x (`RestClient`, `WebClient`, `@HttpExchange`).

## Code Style

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
- Keep functions small, deterministic, and clearly typed.
- Never commit secrets or real API keys in tests or examples.
