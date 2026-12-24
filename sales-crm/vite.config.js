import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Vite reads the settings returned by defineConfig() when starting or building the app.
// These plugins handle React, Tailwind styles, and the React compiler; no page calls this file.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),

    babel({ presets: [reactCompilerPreset()] })
  ],
})
