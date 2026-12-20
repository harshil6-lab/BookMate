import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const template = readFileSync(new URL('../infrastructure/hosting.yaml', import.meta.url), 'utf8')
const code = template.match(/FunctionCode: \|\r?\n((?: {8}[^\n]*\n)+)/)?.[1]
assert.ok(code, 'The viewer request function is present')
const route = runInNewContext(`${code}\nhandler`)

test('extensionless SPA links and root share one shell without changing the query', () => {
  for (const uri of ['/', '/marketplace', '/account/rentals/', '/books/a.copy/detail']) {
    const querystring = { id: { value: 'sample' } }
    const request = route({ request: { uri, querystring } })
    assert.equal(request.uri, '/index.html')
    assert.equal(request.querystring, querystring)
  }
})

test('asset and well-known requests keep their original paths', () => {
  for (const uri of ['/assets/missing.js', '/assets/no-extension', '/images/no-extension', '/favicon.svg', '/favicon.ico', '/favicon-32x32.png', '/site.webmanifest', '/.well-known/security']) {
    assert.equal(route({ request: { uri } }).uri, uri)
  }
})
