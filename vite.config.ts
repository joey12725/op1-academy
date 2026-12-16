import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    fs: {
      strict: true,
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/providers.json',
        '**/credentials.json',
        '**/registrations.json',
        '**/*.key',
        '**/.secrets/**',
      ],
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
})
