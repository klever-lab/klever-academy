import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = `http://127.0.0.1:${process.env.ACADEMY_PORT || 5174}`;

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: Number(process.env.ACADEMY_WEB_PORT || 5173),
    strictPort: true,
    proxy: { '/api': apiTarget, '/healthz': apiTarget },
  },
});
