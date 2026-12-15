// SPDX-License-Identifier: MIT
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

export default defineConfig({
  plugins: [react(), {
    name: 'canonical-distribution-notices',
    generateBundle() {
      const notices = {
        'STUDIO-LICENSE.txt': '../LICENSE.md',
        'INTER-OFL.txt': '../design/pocket-cad/fonts/INTER-OFL.txt',
        'IBM-PLEX-OFL.txt': '../design/pocket-cad/fonts/IBM-PLEX-OFL.txt',
        'POCKET-CAD-ICONS-LICENSE.txt': '../design/pocket-cad/icons/LICENSE',
        'FONT-PROVENANCE.json': '../design/pocket-cad/fonts/manifest.json',
        // EPSM Viewer comes from npm (published with provenance: `npm audit signatures`).
        'VIEWER-LICENSE.txt': './node_modules/@sb-chalmers/epsm-viewer/LICENSE',
        'VIEWER-NOTICES.md': './node_modules/@sb-chalmers/epsm-viewer/THIRD_PARTY_NOTICES.md',
        'THREE-LICENSE.txt': './node_modules/three/LICENSE',
        'THREE-MESH-BVH-LICENSE.txt': './node_modules/three-mesh-bvh/LICENSE',
      };
      for (const [name, source] of Object.entries(notices)) this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source: readFileSync(new URL(source, import.meta.url), 'utf8') });
    },
  }],
  // `npm run dev` with VITE_STUDIO_API=server talks to a local backend on port 8000
  // (the API and the SAML sign-in pages).
  server: { proxy: Object.fromEntries(['/api', '/saml2'].map(path => [path, { target: process.env.STUDIO_BACKEND_URL ?? 'http://127.0.0.1:8000', changeOrigin: false }])), fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
});
