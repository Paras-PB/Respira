import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,8) || 'local';
export default defineConfig({
  define: { 'import.meta.env.VITE_RESPIRA_BUILD': JSON.stringify(build) },
  plugins: [react(), tailwindcss(), {
    name: 'respira-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const assets = ['/index.html','/manifest.webmanifest','/favicon.svg','/icon-192.png','/icon-512.png',
        ...Object.keys(bundle).filter(name=>name.startsWith('assets/')).map(name=>'/'+name)];
      const worker = readFileSync(new URL('./service-worker.js',import.meta.url),'utf8');
      const version = createHash('sha256').update(worker+JSON.stringify(assets)+build).digest('hex').slice(0,16);
      this.emitFile({type:'asset',fileName:'sw.js',
        source:'const version = "respira-'+version+'";\nconst assets = '+JSON.stringify(assets)+';\n'+worker});
    },
  }],
  resolve: {
    alias: {
      '@': path.resolve(path.dirname(fileURLToPath(import.meta.url)), './src'),
    },
  },
});
