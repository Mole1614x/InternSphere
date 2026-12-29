import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // Server-only variable. Do not prefix private settings with VITE_.
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.API_PROXY_TARGET || 'http://127.0.0.1:8000';
  const proxy = Object.fromEntries(
    ['^/health(?:\\?|$)', '^/ready(?:\\?|$)', '^/api(?:/|$)'].map((path) => [
      path,
      { target, changeOrigin: true },
    ]),
  );
  return {
    plugins: [react(), tailwindcss()],
    server: { host: '127.0.0.1', strictPort: true, proxy },
    preview: { host: '127.0.0.1', strictPort: true, proxy },
  };
});
