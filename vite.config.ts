import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = `http://127.0.0.1:${env.API_PORT || '3001'}`;
  return {
    plugins: [react()],
    server: { proxy: { '/api': target, '/media': target } },
    preview: { proxy: { '/api': target, '/media': target } },
  };
})
