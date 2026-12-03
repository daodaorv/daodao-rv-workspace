import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import uniModule from '@dcloudio/vite-plugin-uni'

const uni = uniModule.default || uniModule
const sharedUiPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../shared/ui')

export default defineConfig({
  plugins: [uni()],
  css: {
    preprocessorOptions: {
      scss: {
        includePaths: [sharedUiPath],
        loadPaths: [sharedUiPath]
      }
    }
  },
  server: {
    host: '0.0.0.0',
    port: 5174
  }
})
