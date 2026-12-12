import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// strictPort: the dev server must stay on 5173, the only origin the API's CORS
// allows (CLIENT_ORIGIN=http://localhost:5173). If 5173 is busy, fail instead of moving.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
