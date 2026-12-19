const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadSmokeCheck() {
  const modUrl = pathToFileURL(path.resolve(__dirname, '../smoke-check-production.mjs')).href
  return import(modUrl)
}

function mockResponse({ status = 200, body = '', json = null }) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => body,
    json: async () => (json !== null ? json : JSON.parse(body)),
  }
}

function buildValidFetch(overrides = {}) {
  return async (url) => {
    const { pathname } = new URL(url)
    if (overrides[pathname]) return overrides[pathname]()
    if (pathname === '/api/health') {
      return mockResponse({ status: 200, json: { status: 'ok', timestamp: 1 } })
    }
    if (pathname === '/zh-CN') {
      return mockResponse({
        status: 200,
        body: '<html><head><title>传奇 - Family Biography Platform</title></head><body><div data-saga-app="saga-web"></div><script>self.__next_f.push([1,"notFound: 404: This page could not be found."])</script></body></html>',
      })
    }
    return mockResponse({
      status: 200,
      body: '<html><head><title>Saga - Family Biography Platform</title></head><body><div data-saga-app="saga-web"></div></body></html>',
    })
  }
}

test('verifyProductionTarget passes when all 5 endpoints return valid Saga content', async () => {
  const { verifyProductionTarget } = await loadSmokeCheck()
  const report = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch(),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(report.ok, true)
  assert.equal(report.results.length, 5)
  assert.ok(report.results.every((r) => r.ok))
})

test('verifyProductionTarget fails when /en returns 404 or foreign project marker', async () => {
  const { verifyProductionTarget } = await loadSmokeCheck()
  const report = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch({
      '/en': () =>
        mockResponse({
          status: 404,
          body: '<html><head><title>Kinesiology with Erica</title></head><body>404: This page could not be found</body></html>',
        }),
    }),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(report.ok, false)
  const enResult = report.results.find((r) => r.path === '/en')
  assert.equal(enResult.ok, false)
  assert.match(enResult.error, /404/)

  const foreign200 = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch({
      '/en': () =>
        mockResponse({
          status: 200,
          body: '<html><head><title>Saga - Kinesiology with Erica</title></head><body><div data-saga-app="saga-web">Kinesiology with Erica</div></body></html>',
        }),
    }),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(foreign200.ok, false)
  assert.match(foreign200.results.find((r) => r.path === '/en').error, /Kinesiology with Erica/)
})

test('verifyProductionTarget fails when data-saga-app marker is missing', async () => {
  const { verifyProductionTarget } = await loadSmokeCheck()
  const report = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch({
      '/en/first-story': () =>
        mockResponse({
          status: 200,
          body: '<html><head><title>Saga</title></head><body>No marker</body></html>',
        }),
    }),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(report.ok, false)
  assert.match(report.results.find((r) => r.path === '/en/first-story').error, /data-saga-app/)
})

test('verifyProductionTarget fails when /api/health returns non-200 or invalid status', async () => {
  const { verifyProductionTarget } = await loadSmokeCheck()
  const non200 = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch({
      '/api/health': () => mockResponse({ status: 503, json: { status: 'error' } }),
    }),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(non200.ok, false)
  assert.match(non200.results.find((r) => r.path === '/api/health').error, /503/)

  const badJson = await verifyProductionTarget('https://yoursaga.de5.net', {
    fetchFn: buildValidFetch({
      '/api/health': () => mockResponse({ status: 200, json: { status: 'degraded' } }),
    }),
    retries: 0,
    retryDelayMs: 0,
  })
  assert.equal(badJson.ok, false)
  assert.match(badJson.results.find((r) => r.path === '/api/health').error, /ok/)
})
