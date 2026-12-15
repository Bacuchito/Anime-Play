/**
 * Build con su propio directorio temporal.
 *
 * esbuild crea un fichero en %TEMP% y no puede borrarlo: Windows devuelve
 * "Acceso denegado" (lo retiene el antivirus). Se compila apuntando TEMP a una
 * carpeta propia fuera del repositorio.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// El antivirus bloquea los borrados en %TEMP%. Se usa una carpeta propia
// dentro de node_modules, que git ignora.
const tmp = join(process.cwd(), 'node_modules', '.tmp-build')
mkdirSync(tmp, { recursive: true })

const vite = join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js')
const resultado = spawnSync(process.execPath, [vite, 'build'], {
  stdio: 'inherit',
  env: { ...process.env, TEMP: tmp, TMP: tmp },
})

process.exit(resultado.status ?? 1)
