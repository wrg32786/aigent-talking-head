// Builds the Studio page into ../public, which is committed so people who install Studio never run a build.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { astryxStylex } from '@astryxdesign/build/vite';
export default defineConfig({
  plugins: [...astryxStylex(), react()],
  publicDir: 'static',
  base: '/',
  build: {
    outDir: '../public', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200, reportCompressedSize: false,
    // src/panels.js is an entry of its own: the chat page (static/chat.html, not bundled) loads it as /assets/panels.js.
    // exports-only keeps every export of that file; Vite's default would drop the ones the app does not use.
    // studio.html is the new page, which the server sends for / only behind the switch (?ui=next or STUDIO_UI=next)
    rolldownOptions: { input: { index: 'index.html', studio: 'studio.html', panels: 'src/panels.js' }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: c => (c.name === 'panels' ? 'assets/panels.js' : c.name === 'studio' ? 'assets/studio.js' : 'assets/app.js'), chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]',
        // what both pages use (React, the Astryx theme) is one file, shared.js and shared.css; panels.js stays whole, with no imports
        codeSplitting: { groups: [{ name: 'shared', test: id => !/[\\/]panels\.js$/.test(id), minShareCount: 2 }] } } },
  },
});
