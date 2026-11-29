import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { defineConfig } from 'vite'

const models = new URL('./public/models/', import.meta.url)

export default defineConfig({
  base: './',
  plugins: [{
    name: 'fender-compress-models',
    apply: 'build',
    buildStart() {
      for (const entry of readdirSync(models, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.glb')) continue
        this.emitFile({
          type: 'asset',
          fileName: `models/${entry.name}.gz`,
          source: gzipSync(readFileSync(new URL(entry.name, models))),
        })
      }
    },
  }],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/ },
            { name: 'three-webgl', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/ },
          ],
        },
      },
    },
  },
})
