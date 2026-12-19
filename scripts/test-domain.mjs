import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const cache = join(root, '.cache')
mkdirSync(cache, { recursive: true })
const output = mkdtempSync(join(cache, 'domain-'))

function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  return result.status ?? 1
}

try {
  const testDir = join(root, 'tests')
  const tests = readdirSync(testDir).filter(name => name.endsWith('.test.cjs')).sort()
  if (!tests.length) throw new Error('No domain test files found.')

  writeFileSync(join(output, 'package.json'), JSON.stringify({ type: 'commonjs' }))
  const compile = run([require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.test.json', '--outDir', output])
  process.exitCode = compile || run(['--test', ...tests.map(name => join(testDir, name))], {
    ...process.env,
    RENTAL_TEST_BUILD: join(output, 'src'),
  })
} finally {
  rmSync(output, { recursive: true, force: true })
}
