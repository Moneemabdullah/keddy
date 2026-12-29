import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { build } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const extensionRoot = path.dirname(__filename);
const distDir = path.resolve(extensionRoot, 'dist');

console.log('🔨 Building Keddy extension...');

// Step 1: Run Vite build for JS bundling
console.log('📦 Running Vite build...');
execSync('npx vite build', { cwd: extensionRoot, stdio: 'inherit' });

// Step 2: Bundle content scripts. Chrome loads them as classic scripts, so each
// must be one self-contained file with no import statements.
const contentScripts = {
  'content/isolated-content.js': 'content/isolated-content.js',
  'integration/main-world.js': 'integration/main-world-script.js',
};
for (const [output, input] of Object.entries(contentScripts)) {
  await build({
    configFile: false,
    root: extensionRoot,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      rollupOptions: {
        input: path.resolve(extensionRoot, input),
        output: { format: 'iife', entryFileNames: output },
      },
    },
  });
  console.log(`✓ Bundled ${output}`);
}

// Step 3: Copy static files (HTML, CSS, assets, manifest)
// Only copy non-JS files to avoid overwriting Vite's bundled output
function copyStaticFiles(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyStaticFiles(srcPath, destPath);
    } else if (!entry.name.endsWith('.js')) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Copy manifest.json
fs.copyFileSync(
  path.resolve(extensionRoot, 'manifest.json'),
  path.resolve(distDir, 'manifest.json')
);
console.log('✓ Copied manifest.json');

// Copy HTML and CSS from popup/
copyStaticFiles(
  path.resolve(extensionRoot, 'popup'),
  path.resolve(distDir, 'popup')
);
console.log('✓ Copied popup/');

// Copy HTML from offscreen/
copyStaticFiles(
  path.resolve(extensionRoot, 'offscreen'),
  path.resolve(distDir, 'offscreen')
);
console.log('✓ Copied offscreen/');

// Copy HTML and CSS from options/
copyStaticFiles(
  path.resolve(extensionRoot, 'options'),
  path.resolve(distDir, 'options')
);
console.log('✓ Copied options/');

// Copy HTML from permission/
copyStaticFiles(
  path.resolve(extensionRoot, 'permission'),
  path.resolve(distDir, 'permission')
);
console.log('✓ Copied permission/');

// Copy shared theme.css
copyStaticFiles(
  path.resolve(extensionRoot, 'shared'),
  path.resolve(distDir, 'shared')
);
console.log('✓ Copied shared/');

// Copy assets (WASM, worklet, logo) - include JS files for worklet
fs.cpSync(
  path.resolve(extensionRoot, 'assets'),
  path.resolve(distDir, 'assets'),
  { recursive: true }
);
console.log('✓ Copied assets/');

console.log('✅ Extension build complete!');
console.log(`📁 Output: ${distDir}`);
console.log('💡 Load dist/ in Chrome via chrome://extensions → Load unpacked');
