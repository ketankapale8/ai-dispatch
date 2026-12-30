import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Build the MV3 background script as a single self-contained ES module so
// both Edge/Chrome service workers and Firefox background scripts load it
// reliably with zero external chunk imports or filename hashing.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    lib: {
      entry: resolve(__dirname, 'src/background/index.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
