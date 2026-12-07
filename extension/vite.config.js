import { defineConfig } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const extensionRoot = path.dirname(__filename);

export default defineConfig({
  root: extensionRoot,
  base: '',
  build: {
    outDir: path.resolve(extensionRoot, 'dist'),
    emptyOutDir: true,
    minify: 'esbuild',
    rollupOptions: {
      input: {
        'background/service-worker': path.resolve(extensionRoot, 'background/service-worker.js'),
        'offscreen/audio-engine': path.resolve(extensionRoot, 'offscreen/audio-engine.js'),
        'popup/popup': path.resolve(extensionRoot, 'popup/popup.js'),
        'options/options': path.resolve(extensionRoot, 'options/options.js'),
        'content/isolated-content': path.resolve(extensionRoot, 'content/isolated-content.js'),
        'integration/main-world': path.resolve(extensionRoot, 'integration/main-world-script.js'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
