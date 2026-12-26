import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (path) => fileURLToPath(new URL(path, import.meta.url));

// «Дикий кемпинг» настроен под свет и тени three.js 0.170, а We're Here! — под 0.188.
// Поэтому импорты three из папки wild-camp и из самой 0.170 ведут в пакет three-170.
const ownThree = {
  name: 'own-three-per-game',
  enforce: 'pre',
  resolveId(id, importer, options) {
    if (!/^three(\/|$)/.test(id) || !/\/(wild-camp|three-170)\//.test(importer ?? '')) return null;
    return this.resolve(id.replace('three', 'three-170'), importer, { ...options, skipSelf: true });
  },
};

export default defineConfig({
  appType: 'mpa',
  plugins: [ownThree],
  server: { port: 8420 },
  preview: { port: 8420 },
  optimizeDeps: { exclude: ['three-170'] },
  build: {
    target: 'es2022', // верхнеуровневый await
    chunkSizeWarningLimit: 5000, // WASM-физика лежит внутри JS
    rollupOptions: {
      input: { home: page('index.html'), 'were-here': page('were-here/index.html'), 'wild-camp': page('wild-camp/index.html') },
    },
  },
});
