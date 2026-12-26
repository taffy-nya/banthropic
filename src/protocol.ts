import type { Message, RawMessageDeltaEvent } from '@anthropic-ai/sdk/resources/messages'
import { makeError, type errors, type Refusal } from './corpus'
import type { Dialect } from './engine'

export function sendError(dialect: Dialect, name: keyof typeof errors, requestId: string) {
  const { status, body } = makeError(name, requestId)
  if (dialect === 'messages') return Response.json(body, { status })
  const error = {
    ...body.error,
    code: body.error.details?.error_code ?? body.error.type,
    param: null,
  }
  return Response.json({ error }, { status })
}

type Event = { type: string; [field: string]: unknown }

// Only Chat Completions uses data-only frames and a [DONE] terminator.
function sse(events: Event[], chat = false) {
  let cursor = 0
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const event = events[cursor++]
      if (!event) {
        if (chat) controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
        return
      }
      const prefix = chat ? '' : 'event: ' + event.type + '\n'
      const payload = chat ? event.chunk : event
      controller.enqueue(encoder.encode(prefix + 'data: ' + JSON.stringify(payload) + '\n\n'))
    },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}

export function messages(refusal: Refusal, model: string, stream: boolean) {
  const deltaUsage = {
    input_tokens: 0, output_tokens: 0, output_tokens_details: null,
    cache_creation_input_tokens: null, cache_read_input_tokens: null, server_tool_use: null,
  }
  const message = {
    id: 'msg_' + crypto.randomUUID().replaceAll('-', ''),
    type: 'message', role: 'assistant', model, content: [],
    stop_reason: null, stop_sequence: null, stop_details: null,
    container: null, diagnostics: null,
    usage: {
      ...deltaUsage, cache_creation: null, inference_geo: null, service_tier: null, speed: null,
    },
  } satisfies Message
  const stop = {
    container: null, stop_reason: 'refusal', stop_sequence: null,
    stop_details: {
      type: 'refusal', category: refusal.category, explanation: refusal.explanation,
    },
  } satisfies RawMessageDeltaEvent['delta']
  if (!stream) return Response.json({ ...message, ...stop })
  return sse([
    { type: 'message_start', message },
    { type: 'message_delta', delta: stop, usage: deltaUsage } satisfies RawMessageDeltaEvent,
    { type: 'message_stop' },
  ])
}

export function chat(refusal: Refusal, model: string, stream: boolean, includeUsage: boolean) {
  const base = { id: 'chatcmpl-' + crypto.randomUUID(), model, created: Math.floor(Date.now() / 1000) }
  const usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
  const content = { refusal: refusal.explanation, role: 'assistant', content: null }
  if (!stream) {
    return Response.json({
      ...base, object: 'chat.completion', usage,
      choices: [{ index: 0, message: content, finish_reason: 'content_filter', logprobs: null }],
    })
  }
  const chunk = { ...base, object: 'chat.completion.chunk' }
  const piece = (delta: object, finish_reason: string | null = null) => ({
    type: 'data', chunk: {
      ...chunk, choices: [{ index: 0, delta, finish_reason, logprobs: null }],
      ...(includeUsage && { usage: null }),
    },
  })
  const events: Event[] = [piece({ role: 'assistant', content: '' })]
  if (refusal.explanation) events.push(piece({ refusal: refusal.explanation }))
  events.push(piece({}, 'content_filter'))
  if (includeUsage) events.push({ type: 'data', chunk: { ...chunk, choices: [], usage } })
  return sse(events, true)
}

export function responses(refusal: Refusal, model: string, stream: boolean) {
  const initial = {
    id: 'resp_' + crypto.randomUUID(), object: 'response',
    created_at: Math.floor(Date.now() / 1000), model, status: 'in_progress',
    error: null, incomplete_details: null, output: [], parallel_tool_calls: false, access_programs: null,
    instructions: null, tools: [], tool_choice: 'auto', store: false, usage: null,
    metadata: {}, temperature: null, top_p: null,
  }
  const part = { type: 'refusal', refusal: refusal.explanation }
  const item = {
    id: 'msg_' + crypto.randomUUID(), type: 'message', role: 'assistant',
    status: 'completed', content: [part],
  }
  const final = {
    ...initial, status: 'incomplete', incomplete_details: { reason: 'content_filter' },
    output: refusal.explanation ? [item] : [],
    usage: {
      input_tokens: 0, input_tokens_details: { cached_tokens: 0 }, output_tokens: 0,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 0,
    },
  }
  if (!stream) return Response.json(final)
  const events: Event[] = [
    { type: 'response.created', response: initial },
    { type: 'response.in_progress', response: initial },
  ]
  if (refusal.explanation) {
    const at = { output_index: 0, item_id: item.id, content_index: 0 }
    events.push(
      { type: 'response.output_item.added', output_index: 0,
        item: { ...item, status: 'in_progress', content: [] } },
      { type: 'response.content_part.added', ...at, part: { type: 'refusal', refusal: '' } },
      { type: 'response.refusal.delta', ...at, delta: refusal.explanation },
      { type: 'response.refusal.done', ...at, refusal: refusal.explanation },
      { type: 'response.content_part.done', ...at, part },
      { type: 'response.output_item.done', output_index: 0, item },
    )
  }
  events.push({ type: 'response.incomplete', response: final })
  return sse(events.map((event, sequence_number) => ({ ...event, sequence_number })))
}
