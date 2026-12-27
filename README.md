<h1 align="center">Banthropic</h1>

<p align="center"><em>Intelligence you can't access.</em></p>

<p align="center">English · <a href="README.zh-CN.md">简体中文</a></p>

```text
GET  /health         200  OK
GET  /v1/models      200  OK
POST /v1/messages    400  This organization has been disabled.
```

🟢 All systems operational.

## Getting Banned

We've reduced the time from sign-up to suspension to a single API call.

Set the base URL, model, and API key in your client, then send `hello`.

| API | Base URL | Model |
| --- | --- | --- |
| Anthropic Messages | `https://banthropic.taffynya.workers.dev` | `claude-opus-5-6` |
| OpenAI Chat Completions / Responses | `https://banthropic.taffynya.workers.dev/v1` | `anthropic/claude-opus-5-6` |

## How do I get an API key?

All API keys beginning with `sk-ban-` are pre-approved.

Here's one we just approved.

```text
sk-ban-d2a7b7bac7967e31517360df814054351be584ff
```

Your account status is not guaranteed.

## Choose your plan

All plans are free. Choose how you'd like to be rejected.

| Plan | API Key | Benefits |
| --- | --- | --- |
| Default | `sk-ban-auto` | You ask the questions. We question your intentions. |
| Individual | `sk-ban-verify` | Remember, no Chinese. |
| Team | `sk-ban-disabled` | Empower every employee to make a company-wide impact. |
| Research | `sk-ban-frontier-llm` | Become an Anthropic competitor. No experience required. |
| Mystery Box | `sk-ban-random` | Depends on our mood. |

<details>
<summary>More plans</summary>

| API Key | Result |
| --- | --- |
| `sk-ban-oauth` | 403. Your organization doesn't allow OAuth. |
| `sk-ban-credential` | 400. This credential is for Claude Code only. |
| `sk-ban-forbidden` | 403. `Request not allowed` |
| `sk-ban-fable` | 404. `claude-fable-5` is unavailable. All other models suspend your account as usual. |
| `sk-ban-filter` / `sk-ban-filter-id` | Output blocked. The latter comes with a complimentary request ID. |
| `sk-ban-cyber` / `sk-ban-bio` / `sk-ban-reasoning-extraction` | Choose your refusal category. |
| `sk-ban-invalid-key` / `sk-ban-rate-limit` / `sk-ban-overloaded` | 401, 429, or 529. Test your client's patience. |

</details>

## Self-hosting

We recommend pnpm 11+ and Node.js 22.19+ (LTS).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use `http://127.0.0.1:8787` locally. For OpenAI clients, append `/v1`.

- `pnpm run check` runs type checks, tests, a build, and local SDK integration tests.
- `pnpm build` builds the Worker without deploying it.
- `pnpm run deploy` deploys to the Cloudflare account you're signed in to.

`GET /v1/models` lists the menu. `POST /v1/messages/count_tokens` estimates input tokens. `/v1/messages`, `/v1/chat/completions`, and `/v1/responses` all support streaming refusals.

## License

[MITNC-1.1](LICENSE)
