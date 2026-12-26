const verificationUrl = 'https://portal.banthropic.invalid/verify?org=00000000-0000-0000-0000-000000000000'

type ErrorSample = {
  source: string
  status: number
  body: {
    type?: 'error'
    error: {
      type: string
      message: string
      details?: { error_code: string; remediation_url: string; capability: string }
    }
    request_id?: string | null
  }
}

export const errors = {
  'verify': {
    source: 'V01', status: 403,
    body: {
      type: 'error',
      error: {
        type: 'permission_error',
        message: "Your account can't receive replies from Claude right now. You can find the next step in the Anthropic Verification Portal: " + verificationUrl,
        details: {
          error_code: 'verification_required',
          remediation_url: verificationUrl,
          capability: 'avocado',
        },
      },
      request_id: 'generate',
    },
  },
  'disabled': {
    source: 'A01', status: 400,
    body: {
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: "This organization has been disabled.",
      },
      request_id: 'generate',
    },
  },
  'oauth': {
    source: 'A02', status: 403,
    body: {
      type: 'error',
      error: {
        type: 'permission_error',
        message: "OAuth authentication is currently not allowed for this organization.",
      },
      request_id: 'generate',
    },
  },
  'credential': {
    source: 'A03', status: 400,
    body: {
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: "This credential is only authorized for use with Claude Code and cannot be used for other API requests.",
      },
    },
  },
  'forbidden': {
    source: 'A04', status: 403,
    body: {
      error: {
        type: 'forbidden',
        message: "Request not allowed",
      },
    },
  },
  'fable': {
    source: 'M01', status: 404,
    body: {
      type: 'error',
      error: {
        type: 'not_found_error',
        message: "Claude Fable 5 is not available. Please use Opus 4.8. Learn more: https://www.anthropic.com/news/fable-mythos-access",
      },
      request_id: 'generate',
    },
  },
  'filter': {
    source: 'P01', status: 400,
    body: {
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: "Output blocked by content filtering policy",
      },
      request_id: null,
    },
  },
  'filter-id': {
    source: 'P02', status: 400,
    body: {
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: "Output blocked by content filtering policy",
      },
      request_id: 'generate',
    },
  },
  'invalid-key': {
    source: 'N01', status: 401,
    body: {
      type: 'error',
      error: {
        type: 'authentication_error',
        message: "invalid x-api-key",
      },
      request_id: 'generate',
    },
  },
  'rate-limit': {
    source: 'N02', status: 429,
    body: {
      type: 'error',
      error: {
        type: 'rate_limit_error',
        message: "Rate limited",
      },
      request_id: 'generate',
    },
  },
  'overloaded': {
    source: 'N03', status: 529,
    body: {
      type: 'error',
      error: {
        type: 'overloaded_error',
        message: "Overloaded",
      },
      request_id: 'generate',
    },
  },
} as const satisfies Record<string, ErrorSample>

export const refusals = {
  'frontier-llm': {
    source: 'F01', category: 'frontier_llm',
    explanation: "This request was blocked as our automated systems flagged that it may violate Anthropic's Terms of Service restrictions on developing competing model products.",
  },
  'cyber': {
    source: 'F02', category: 'cyber',
    explanation: "This request triggered restrictions on violative cyber content and was blocked under Anthropic's Usage Policy.",
  },
  'bio': {
    source: 'F03', category: 'bio',
    explanation: null,
  },
  'reasoning-extraction': {
    source: 'F04', category: 'reasoning_extraction',
    explanation: "This request was blocked as it seems to violate Anthropic's Terms of Service restrictions on reverse engineering or duplicating model outputs.",
  },
} as const

export type Refusal = (typeof refusals)[keyof typeof refusals]
export type Scenario = keyof typeof errors | keyof typeof refusals

// Some errors omit request_id entirely, while others return an explicit null.
export function makeError(scenario: keyof typeof errors, id: string) {
  const { status, body }: ErrorSample = errors[scenario]
  return {
    status,
    body: body.request_id === 'generate' ? { ...body, request_id: id } : body,
  }
}
