import { resolve } from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative base ensures the built dist/ deploys cleanly to any subfolder
  // (e.g., https://www.eyejoy.com/lepark/ on Aruba) as well as local dev/preview.
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        play: resolve(__dirname, 'play/index.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
