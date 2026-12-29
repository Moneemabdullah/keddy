# Contributing to Keddy

Thank you for considering contributing to Keddy! Keddy is a lightweight, privacy-focused microphone noise cancellation Chrome extension using RNNoise.

## Getting Started

### Prerequisites
- Node.js 20.19+ or 22.12+
- pnpm (recommended) or npm
- Chrome/Chromium browser

### Setup

```bash
# Clone the repository
git clone https://github.com/Moneemabdullah/keddy.git
cd keddy

# Install dependencies
pnpm install

# Build Phase 1 (web app)
pnpm build

# Build Phase 2 (Chrome extension)
cd extension
pnpm build:ext

# Load unpacked extension in Chrome
# Navigate to chrome://extensions/ → Developer mode → Load unpacked → select extension/dist/
```

## How to Contribute

1. **Fork the repository** and create your branch from `main`:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Make your changes** following the project conventions:
   - Prefer simple JavaScript over unnecessary frameworks
   - Avoid unnecessary dependencies
   - Do not introduce large AI models
   - Do not use GPU processing
   - Keep processing local; never upload or record microphone audio

3. **Build and test**:
   ```bash
   pnpm build
   cd extension
   pnpm build:ext && pnpm test && pnpm check:build
   pnpm exec playwright install chromium   # once
   pnpm test:e2e
   ```

4. **Commit with conventional commits**:
   ```bash
   git commit -m "feat: add offscreen audio processing"
   ```

5. **Push and open a Pull Request**:
   ```bash
   git push origin feature/your-feature-name
   ```

## Branch Naming

- `feature/<name>` — new features
- `fix/<name>` — bug fixes
- `docs/<name>` — documentation changes

## Commit Convention

Use conventional commits:
- `feat:` — new feature
- `fix:` — bug fix
- `docs:` — documentation changes
- `ci:` — CI/CD changes
- `refactor:` — code refactoring

## Pull Request Process

1. Open a PR against `main`
2. Ensure CI passes (builds, unit tests and browser tests)
3. Ensure `pnpm build` and `pnpm build:ext` pass locally
4. Request review from maintainers
5. Address review feedback

## Code Style

- No TypeScript (JavaScript only)
- ES modules (`"type": "module"`)
- No React or heavy frameworks
- Follow existing file patterns in `src/` and `extension/`

## Questions?

Open an issue or start a discussion on GitHub.
