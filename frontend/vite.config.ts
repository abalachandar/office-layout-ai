import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    // Pascal's packages read process.env.NODE_ENV. The runtime shim in
    // index.html covers bare `process` references; this replaces the common
    // env lookup at build time so their dev/prod branches resolve correctly.
    'process.env.NODE_ENV': JSON.stringify(mode),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
}))
