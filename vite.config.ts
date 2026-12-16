import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = `http://127.0.0.1:${env.API_PORT || '3001'}`;
  const proxy = { '/api': target, '/media': target };
  return {
    plugins: [react()],
    server: {
      proxy,
      fs: {
        deny: [
          '**/.env',
          '**/.env.*',
          '**/.git/**',
          '**/.data/**',
          '**/artifacts/**',
          '**/*.sqlite*',
          '**/*.{crt,pem,key}',
          '**/*.local',
        ],
      },
    },
    preview: { proxy },
  };
});
