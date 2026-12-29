# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 1.0.x   | :white_check_mark: |
| < 1.0   | :x:                |

## Reporting a Vulnerability

Keddy processes microphone audio locally and never uploads or shares your audio. If you discover a security vulnerability, please report it responsibly.

### How to Report

1. **Do not** create a public GitHub issue for security vulnerabilities.
2. Email the maintainer at the contact listed on the GitHub repository profile.
3. Include:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

### What to Expect

- We will acknowledge your report within 72 hours.
- We will investigate and provide a status update within 7 days.
- We will work with you to resolve the issue before any public disclosure.

## Security Considerations

### Audio Privacy
- All audio processing happens locally on your device
- No audio is recorded, uploaded, or shared
- No network requests are made for audio data

### Manifest Permissions
Keddy declares only the minimum required permissions:
- `offscreen` — Required for AudioWorklet / Web Audio API in offscreen document
- `storage` — Persistent user settings via chrome.storage.local

**No `"microphone"` permission** — not valid in Manifest V3. Microphone access is handled via `getUserMedia()` + browser permission dialog.

**Host permissions** — `meet.google.com`, `zoom.us` and `*.zoom.us` only.

**Content scripts** — On those sites only, Keddy replaces `getUserMedia` so the site receives processed microphone audio while Keddy is on. It does not read page content.

### Content Security Policy
```
script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; connect-src 'self'
```

### Dependency Security
Keddy uses `@sapphi-red/web-noise-suppressor@0.4.2` for RNNoise integration. Dependencies are monitored via Dependabot and CodeQL security analysis.

## Disclosure Policy

We follow coordinated disclosure:
1. Report received and acknowledged
2. Vulnerability confirmed and fix developed
3. Fix released in a new version
4. Public disclosure after fix is available

Thank you for helping keep Keddy secure and private.
