#!/usr/bin/env node
import { pathToFileURL } from 'node:url'

const APP_MARKER = 'data-saga-app="saga-web"'
const FORBIDDEN_MARKERS = [
  'Kinesiology with Erica',
  'Live payments are disabled',
]
const FORBIDDEN_TITLE_MARKERS = [
  '404: This page could not be found',
]

function normalizeTargetUrl(rawUrl) {
  let parsed
  try {
    parsed = new URL(String(rawUrl || '').trim())
  } catch {
    throw new Error(`Invalid smoke-check base URL: ${rawUrl}`)
  }
  const isLoopbackHttp =
    parsed.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
  if (parsed.protocol !== 'https:' && !isLoopbackHttp) {
    throw new Error(`Smoke-check URL must use https:// (or loopback http://): ${rawUrl}`)
  }
  if (parsed.username || parsed.password) {
    throw new Error('Smoke-check URL must not include credentials')
  }
  return parsed.origin
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return match ? match[1].trim() : ''
}

function findForbiddenMarker(html) {
  const title = extractTitle(html)
  const badTitle = FORBIDDEN_TITLE_MARKERS.find((marker) => title.includes(marker))
  if (badTitle) return badTitle
  return FORBIDDEN_MARKERS.find((marker) => html.includes(marker)) || null
}

async function fetchWithRetry(fetchFn, url, { retries, retryDelayMs, timeoutMs }) {
  let lastError = null
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        return await fetchFn(url, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: { 'User-Agent': 'saga-smoke-check/1.0' },
        })
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      lastError = error
      if (attempt < retries && retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
      }
    }
  }
  throw lastError || new Error(`Failed to fetch ${url}`)
}

export async function verifyProductionTarget(rawBaseUrl, options = {}) {
  const baseUrl = normalizeTargetUrl(rawBaseUrl)
  const fetchFn = options.fetchFn || globalThis.fetch
  const retries = options.retries ?? 3
  const retryDelayMs = options.retryDelayMs ?? 5000
  const timeoutMs = options.timeoutMs ?? 15000

  const checks = [
    {
      name: 'root redirect',
      path: '/',
      validate: async (res) => {
        if (res.status !== 200) return `expected HTTP 200 after redirect, got ${res.status}`
        const html = await res.text()
        if (!html.includes(APP_MARKER)) return `missing app marker ${APP_MARKER}`
        const bad = findForbiddenMarker(html)
        if (bad) return `found forbidden content: "${bad}"`
        return null
      },
    },
    {
      name: 'English home',
      path: '/en',
      validate: async (res) => {
        if (res.status !== 200) return `expected HTTP 200, got ${res.status}`
        const html = await res.text()
        const title = extractTitle(html)
        if (!/Saga/i.test(title)) return `expected <title> matching /Saga/i, got "${title}"`
        if (!html.includes(APP_MARKER)) return `missing app marker ${APP_MARKER}`
        const bad = findForbiddenMarker(html)
        if (bad) return `found forbidden content: "${bad}"`
        return null
      },
    },
    {
      name: 'Chinese home',
      path: '/zh-CN',
      validate: async (res) => {
        if (res.status !== 200) return `expected HTTP 200, got ${res.status}`
        const html = await res.text()
        const title = extractTitle(html)
        if (!/Saga|传奇/i.test(title)) return `expected <title> matching /Saga|传奇/i, got "${title}"`
        if (!html.includes(APP_MARKER)) return `missing app marker ${APP_MARKER}`
        const bad = findForbiddenMarker(html)
        if (bad) return `found forbidden content: "${bad}"`
        return null
      },
    },
    {
      name: 'First-story experience',
      path: '/en/first-story',
      validate: async (res) => {
        if (res.status !== 200) return `expected HTTP 200, got ${res.status}`
        const html = await res.text()
        if (!html.includes(APP_MARKER)) return `missing app marker ${APP_MARKER}`
        const bad = findForbiddenMarker(html)
        if (bad) return `found forbidden content: "${bad}"`
        return null
      },
    },
    {
      name: 'API health',
      path: '/api/health',
      validate: async (res) => {
        if (res.status !== 200) return `expected HTTP 200, got ${res.status}`
        let json
        try {
          json = await res.json()
        } catch {
          return 'expected valid JSON body'
        }
        if (json?.status !== 'ok') return `expected status="ok", got ${JSON.stringify(json?.status)}`
        return null
      },
    },
  ]

  const results = []
  for (const check of checks) {
    const url = `${baseUrl}${check.path}`
    try {
      const response = await fetchWithRetry(fetchFn, url, { retries, retryDelayMs, timeoutMs })
      const error = await check.validate(response)
      results.push({ name: check.name, path: check.path, url, ok: !error, error })
    } catch (error) {
      results.push({
        name: check.name,
        path: check.path,
        url,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return {
    baseUrl,
    ok: results.every((item) => item.ok),
    results,
  }
}

async function runCli() {
  const target = process.argv[2]
  if (!target) {
    console.error('Usage: node scripts/smoke-check-production.mjs <https://domain>')
    process.exitCode = 1
    return
  }
  try {
    const report = await verifyProductionTarget(target)
    for (const item of report.results) {
      if (item.ok) {
        console.log(`PASS ${item.path} (${item.name})`)
      } else {
        console.error(`FAIL ${item.path} (${item.name}): ${item.error}`)
      }
    }
    if (!report.ok) {
      process.exitCode = 1
    }
  } catch (error) {
    console.error(`FAIL smoke-check: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectExecution) {
  runCli()
}
