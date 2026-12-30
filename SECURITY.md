# Security Policy

## Privacy Guarantee

**curl2spring**'s web application runs **100% client-side in your browser**. There is no backend server, no analytics, and no telemetry — pasted `curl` commands, headers, cookies, and API tokens never leave your machine.

> **Tip:** When opening a bug report or sharing a URL hash (`#state=...`), always replace real credentials or tokens with placeholder values.

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `0.1.x` | Yes |

## Reporting a Vulnerability

If you discover a security issue (for example, an XSS vector in the web UI, a secret-redaction bypass, or an unsafe shell/code escaping bug):

1. **Please do not open a public issue** for sensitive vulnerabilities.
2. Report it privately using **[GitHub Security Advisories](https://github.com/Denowen/curl2spring/security/advisories/new)**.
3. Include a minimal reproduction example (with redacted tokens), the affected package (`@curl2spring/core`, `curl2spring`, or `@curl2spring/web`), and expected vs. actual behavior.

You will receive a response as soon as possible, and confirmed issues will be patched in a timely release with credit if desired.
