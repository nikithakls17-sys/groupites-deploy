import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Dev only: forward /api calls and the Socket.io connection to the Express backend (backend/.env PORT)
  server: {
    // shared/categories.json lives next to frontend/, outside Vite's root
    fs: { allow: ['..'] },
    // GitHub Codespaces opens the dev server at https://<codespace>-5173.app.github.dev
    allowedHosts: ['.app.github.dev'],
    proxy: {
      '/api': 'http://localhost:5000',
      '/socket.io': { target: 'http://localhost:5000', ws: true },
    },
  },
})
