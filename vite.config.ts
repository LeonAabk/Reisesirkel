import { defineConfig } from 'vite';

// Siden ligger på aabakstudio.com/Reisesirkel/ (GitHub Pages under rot-domenet).
export default defineConfig({
  base: '/Reisesirkel/',
  // Kartbiblioteket (MapLibre) er stort i seg selv; det er forventet.
  build: { chunkSizeWarningLimit: 1200 },
});
