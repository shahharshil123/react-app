import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
    // Windows file events can be missed while a file is being rewritten, leaving Vite with a stale (empty)
    // module -> "does not provide an export named 'default'". Polling makes change detection reliable.
    watch: { usePolling: true, interval: 300 },
  },
});
