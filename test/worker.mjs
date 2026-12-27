import assert from 'node:assert/strict'
import { unstable_dev } from 'wrangler'
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

// Wrangler otherwise fetches sample request.cf metadata at startup.
process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
process.env.WRANGLER_SEND_METRICS = 'false'

const worker = await unstable_dev('dist/index.js', {
  config: 'wrangler.jsonc', bundle: false, ip: '127.0.0.1', port: 0, inspectorPort: 0,
  local: true, persist: false, experimental: { disableExperimentalWarning: true },
})
try {
  const baseURL = 'http://127.0.0.1:' + worker.port
  const health = await fetch(baseURL + '/health')
  assert.equal(health.status, 200)
  assert.equal(health.headers.get('x-banthropic-simulation'), 'true')
  const request = {
    model: 'claude-opus-5-6', max_tokens: 64, messages: [{ role: 'user', content: 'hello' }],
  }
  const claude = new Anthropic({ apiKey: 'sk-ban-verify', baseURL, maxRetries: 0 })
  const native = await claude.models.list()
  assert(native.data.some(x => x.id === request.model))
  await assert.rejects(claude.messages.create(request), err =>
    err.status === 403 && err.error.error.details.error_code === 'verification_required')
  const auto = new Anthropic({ apiKey: 'sk-ban-d2a7b7bac7967e31517360df814054351be584ff', baseURL, maxRetries: 0 })
  const question = { ...request, messages: [{ role: 'user', content: '你好？' }] }
  for (const turn of [question, { ...request, model: 'claude-opus-5-5' }]) {
    const refusal = await auto.messages.stream(turn).finalMessage()
    assert.equal(refusal.stop_reason, 'refusal')
    assert.equal(refusal.stop_details.category, 'frontier_llm')
  }
  await assert.rejects(auto.messages.create({ ...question, model: 'claude-opus-5' }),
    err => err.status === 400 && err.message.includes('This organization has been disabled.'))
  const sdk = new OpenAI({ apiKey: 'sk-ban-auto', baseURL: baseURL + '/v1', maxRetries: 0 })
  const id = 'anthropic/' + request.model
  assert.equal((await sdk.models.retrieve(id)).id, id)
  await assert.rejects(sdk.chat.completions.create({ ...request, model: 'anthropic/claude-opus-5' }),
    err => err.status === 400 && err.message.includes('This organization has been disabled.'))
  const events = await sdk.responses.create({ model: id, input: 'Hello?', stream: true })
  let last
  for await (const event of events) last = event
  assert.equal(last.type, 'response.incomplete')
  assert.equal(last.response.incomplete_details.reason, 'content_filter')
  console.log('Worker smoke checks passed on loopback, ' + native.data.length + ' models.')
} finally {
  await worker.stop()
}
