import type { ModelInfo } from '@anthropic-ai/sdk/resources/models'

// Both model catalogs use the snapshot date in place of individual release dates.
const snapshot = '2026-12-26T00:00:00Z'
const names = [
  'Claude Opus 5.6', 'Claude Sonnet 5.6', 'Claude Haiku 5.5', 'Claude Fable 5.2',
  'Claude Opus 5.5', 'Claude Sonnet 5.5', 'Claude Opus 5', 'Claude Fable 5',
  'Claude Opus 4.8', 'Claude Sonnet 4.6', 'Claude Haiku 4.5',
]

const ids = new Map(names.map(name => [name.toLowerCase().replace(/[ .]/g, '-'), name]))

export function resolveModel(raw: unknown) {
  if (typeof raw !== 'string') return
  const id = raw.replace(/^anthropic\//, '').replace(/(\d)\.(\d)$/, '$1-$2')
  if (ids.has(id)) return id
}

export function describe(id: string, native: boolean) {
  if (native) {
    return {
      id, type: 'model', display_name: ids.get(id)!, created_at: snapshot,
      capabilities: null, line: null, lifecycle: 'active', deprecated_at: null,
      retires_at: null, max_input_tokens: null, max_tokens: null,
    } satisfies ModelInfo
  }
  return {
    id: 'anthropic/' + id, object: 'model', owned_by: 'anthropic',
    created: Date.parse(snapshot) / 1000,
  }
}

export function listModels(native: boolean) {
  const data = Array.from(ids.keys(), id => describe(id, native))
  if (!native) return { object: 'list', data }
  return { data, first_id: data[0]?.id, last_id: data.at(-1)?.id, has_more: false }
}
