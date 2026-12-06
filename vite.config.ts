import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
// @ts-expect-error plain ESM script
import { buildBooks } from './scripts/build-books.mjs'

/** Rebuilds the catalogue + book text whenever a book in src/content/books changes. */
function books(): Plugin {
  return {
    name: 'midnight-rotunda-books',
    buildStart() { buildBooks() },
    configureServer(server) {
      const dir = 'src/content/books'
      server.watcher.add(dir)
      const rebuild = (file: string) => {
        if (!file.split('\\').join('/').includes(dir) || !file.endsWith('.md')) return
        try { buildBooks(); server.ws.send({ type: 'full-reload' }) } catch (e) { server.config.logger.error(String(e)) }
      }
      server.watcher.on('change', rebuild); server.watcher.on('add', rebuild); server.watcher.on('unlink', rebuild)
    },
  }
}

export default defineConfig({
  // GitHub Pages serves the site from /midnight-rotunda/ (set by the deploy workflow); '/' elsewhere
  base: process.env.BASE_PATH ?? '/',
  plugins: [books(), react()],
  server: { port: 5173, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
})
