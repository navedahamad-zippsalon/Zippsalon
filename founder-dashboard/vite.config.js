import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Enable React compilation and Tailwind CSS processing for the development server and production build.
export default defineConfig({
  plugins: [react(), tailwindcss()],
})