import react from '@vitejs/plugin-react'
import { seyo } from 'seyojs/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), seyo()],
})
