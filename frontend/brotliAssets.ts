import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import type { Plugin } from 'vite'

const compress = promisify(brotliCompress)

export function brotliAssets(): Plugin {
  let assets = ''
  return {
    name: 'brotli-assets',
    apply: 'build',
    configResolved: (config) => {
      assets = resolve(config.root, config.build.outDir, config.build.assetsDir)
    },
    async closeBundle() {
      const names = (await readdir(assets)).filter((name) => /\.(?:js|mjs|css)$/.test(name))
      await Promise.all(
        names.map(async (name) => {
          const raw = await readFile(join(assets, name))
          const small = await compress(raw, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
          if (small.length < raw.length) {
            await writeFile(join(assets, `${name}.br`), small)
          }
        }),
      )
    },
  }
}
