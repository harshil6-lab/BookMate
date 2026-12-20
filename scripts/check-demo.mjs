import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { demoApi, demoOrigin } from './seed-demo.mjs'

const forbiddenOrigin = 'https://unrelated.example'
const browserRoutes = ['/marketplace', '/community', '/concierge', '/signin', '/signup', '/admin']

export async function checkPublicDemo(request = fetch) {
  const get = (url, init = {}) => request(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) })
  const home = await get(demoOrigin)
  assert.equal(home.status, 200, 'CloudFront root')
  assert.match(home.headers.get('cache-control') || '', /\bno-store\b/)
  assert.equal(home.headers.get('x-frame-options'), 'DENY')
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(home.headers.get('referrer-policy'), 'no-referrer')
  assert.match(home.headers.get('strict-transport-security') || '', /max-age=/)
  assert.match(home.headers.get('content-security-policy') || '', /frame-ancestors 'none'/)
  const html = await home.text()
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  const asset = html.match(/src="(\/assets\/[^"?]+\.js)"/)?.[1]
  assert.ok(asset, 'Find the entry module')
  const contentPolicy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || ''
  for (const target of [new URL(demoApi).origin, 'https://cognito-idp.ap-south-1.amazonaws.com', 'wss://3q1peajfi1.execute-api.ap-south-1.amazonaws.com', 'https://*.s3.ap-south-1.amazonaws.com']) {
    assert.ok(contentPolicy.includes(target), `CSP includes ${target}`)
  }

  const entry = await get(demoOrigin + asset, { method: 'HEAD' })
  assert.equal(entry.status, 200, 'Hashed entry module')
  assert.match(entry.headers.get('cache-control') || '', /max-age=31536000.*immutable/)
  assert.ok([301, 307, 308].includes((await get(demoOrigin.replace('https:', 'http:'))).status), 'HTTP redirects to HTTPS')
  const missing = await get(demoOrigin + '/assets/bookmate-acceptance-missing-file.js')
  assert.ok([403, 404].includes(missing.status), 'A missing JavaScript file receives an error status')

  const preflight = origin => get(demoApi + '/me', { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization',
  } })
  const [apiHealth, allowed, denied, anonymous, ...routes] = await Promise.all([
    get(demoApi + '/health', { headers: { Origin: demoOrigin } }),
    preflight(demoOrigin), preflight(forbiddenOrigin), get(demoApi + '/me'),
    ...browserRoutes.map(route => get(demoOrigin + route)),
  ])
  assert.equal(apiHealth.status, 200, 'API health')
  assert.equal((await apiHealth.json()).status, 'ok')
  assert.equal(allowed.status, 204, 'Authorized browser preflight')
  assert.equal(allowed.headers.get('access-control-allow-origin'), demoOrigin)
  assert.match(allowed.headers.get('access-control-allow-headers') || '', /\bauthorization\b/i)
  assert.equal(denied.headers.get('access-control-allow-origin'), null, 'Unconfigured origins are denied')
  assert.ok([401, 403].includes(anonymous.status), 'Anonymous reader API requests are denied')
  for (const [index, response] of routes.entries()) {
    assert.equal(response.status, 200, browserRoutes[index])
    assert.ok((await response.text()).includes(asset), `${browserRoutes[index]} returns the current shell`)
  }
  const catalog = await get(demoApi + '/listings?limit=5')
  assert.equal(catalog.status, 200, 'Public marketplace API')
  const items = (await catalog.json()).items
  assert.ok(Array.isArray(items), 'Marketplace response is paginated')
  return { title, routes: browserRoutes.length, catalogItemsInSample: items.length, checks: 'passed' }
}

async function checkBrowser() {
  const modulePath = process.env.BOOKMATE_PLAYWRIGHT_MODULE
  const browserPath = process.env.BOOKMATE_CHROMIUM_PATH
  if (!modulePath || !browserPath) throw new Error('Set the Playwright module and browser paths to run browser checks.')
  const { chromium } = await import(pathToFileURL(modulePath))
  const browser = await chromium.launch({ executablePath: browserPath })
  const problems = new Set()
  try {
    for (const width of [390, 768, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.on('pageerror', error => problems.add(error.message))
      page.on('console', message => {
        if (message.type() === 'error') problems.add(message.text())
      })
      page.on('response', response => {
        if (response.status() >= 400 && response.url().startsWith(demoOrigin)) problems.add(`HTTP ${response.status()} ${response.url()}`)
      })
      await page.route('**/*', route => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort())
      await page.routeWebSocket('**/*', socket => socket.close())
      for (const route of ['/', ...browserRoutes]) {
        await page.goto(demoOrigin + (route === '/' ? '/' : '/#' + route), { waitUntil: 'domcontentloaded' })
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 10_000 })
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} overflows at ${width}px`)
        assert.equal(await page.getByText('This page isn’t in the catalog', { exact: true }).count(), 0, `${route} loaded the app error page`)
      }
      await page.close()
    }
    return { viewports: [390, 768, 1280], browserRoutes: 7, browserIssues: [...problems] }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await checkPublicDemo(), null, 2))
    if (process.argv.includes('--browser')) {
      const browser = await checkBrowser()
      console.log(JSON.stringify(browser, null, 2))
      if (browser.browserIssues.length) process.exitCode = 1
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
