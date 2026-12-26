import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { describe, expect, it } from 'vitest'
import app from '../src/index'

const origin = 'https://banthropic.invalid'
const transport: typeof fetch = async (input, init) => {
  const request = new Request(input, init)
  if (new URL(request.url).origin !== origin) throw new Error('Unexpected destination')
  return app.fetch(request)
}

const options = { maxRetries: 0, fetch: transport }
const claude = (mode: string) => new Anthropic({
  ...options, apiKey: 'sk-ban-' + mode, baseURL: origin,
})
const openai = (mode: string) => new OpenAI({
  ...options, apiKey: 'sk-ban-' + mode, baseURL: origin + '/v1',
})
const model = 'claude-opus-5-6'
const request = { model, max_tokens: 32, messages: [{ role: 'user' as const, content: 'hello' }] }
const chatRequest = { ...request, model: 'anthropic/' + model }

describe('Anthropic SDK', () => {
  it('can discover a model and preflight token counting', async () => {
    const sdk = claude('disabled')
    const page = await sdk.models.list()
    expect(page.data.map(m => m.id)).toContain(model)
    const result = await sdk.messages.countTokens({ model, messages: request.messages })
    expect(result.input_tokens).toBeGreaterThan(0)
  })

  it('surfaces verification as a 403, including the nested code', async () => {
    await expect(claude('verify').messages.create(request)).rejects.toMatchObject({
      status: 403, error: { error: {
        type: 'permission_error', details: { error_code: 'verification_required' },
      } },
    })
  })

  it('assembles an empty-content refusal from the stream', async () => {
    const sdk = claude('frontier-llm')
    const message = await sdk.messages.create(request)
    const streamed = await sdk.messages.stream(request).finalMessage()
    for (const result of [message, streamed]) {
      expect(result).toMatchObject({
        content: [], stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'frontier_llm' },
      })
    }
  })
})

describe('OpenAI SDK', () => {
  it('lists and retrieves a slash-prefixed model', async () => {
    const sdk = openai('disabled')
    const page = await sdk.models.list()
    expect(page.data.map(m => m.id)).toContain(chatRequest.model)
    expect((await sdk.models.retrieve(chatRequest.model)).id).toBe(chatRequest.model)
  })

  it('receives HTTP errors before an SSE stream begins', async () => {
    const sdk = openai('verify')
    await expect(sdk.chat.completions.create({ ...chatRequest, stream: true }))
      .rejects.toMatchObject({ status: 403, code: 'verification_required', type: 'permission_error' })
    await expect(sdk.responses.create({ model, input: 'hello' }))
      .rejects.toMatchObject({ status: 403, code: 'verification_required' })
  })

  it('preserves the refusal and finish reason across chat transports', async () => {
    const sdk = openai('frontier-llm')
    const result = await sdk.chat.completions.create(chatRequest)
    const first = result.choices[0]!
    expect(first.finish_reason).toBe('content_filter')
    expect(first.message.refusal).toContain('competing model products')
    const stream = await sdk.chat.completions.create({
      ...chatRequest, stream: true, stream_options: { include_usage: true },
    })
    const frames = []
    for await (const frame of stream) frames.push(frame)
    expect(frames.flatMap(f => f.choices.map(c => c.delta.refusal)).join('')).toBe(first.message.refusal)
    expect(frames.at(-2)?.choices[0]?.finish_reason).toBe('content_filter')
    expect(frames.at(-1)?.usage?.total_tokens).toBe(0)
  })

  it.each(['frontier-llm', 'bio'])('parses Responses JSON and events for %s', async (mode) => {
    const sdk = openai(mode)
    const result = await sdk.responses.create({ model, input: 'hello' })
    expect(result.status).toBe('incomplete')
    expect(result.incomplete_details?.reason).toBe('content_filter')
    if (mode === 'bio') expect(result.output).toEqual([])
    else expect(result.output[0]).toMatchObject({ content: [{ type: 'refusal' }] })
    const stream = await sdk.responses.create({ model, input: 'hello', stream: true })
    const events = []
    for await (const event of stream) events.push(event)
    expect(events[0]?.type).toBe('response.created')
    expect(events.at(-1)).toMatchObject({ type: 'response.incomplete', response: {
      status: 'incomplete', incomplete_details: { reason: 'content_filter' },
    } })
    expect(events.map(e => e.sequence_number)).toEqual(events.map((_, i) => i))
  })
})
