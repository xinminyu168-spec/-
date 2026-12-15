import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// mode "page"：给 Claude 页面用的版本，相对路径、不注册离线缓存脚本。
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  define: {
    __HOST_BUILD__: JSON.stringify(mode === 'page' ? 'page' : 'web'),
  },
  build: {
    outDir: mode === 'page' ? 'dist-page' : 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
}));
