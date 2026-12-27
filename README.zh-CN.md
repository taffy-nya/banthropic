<h1 align="center">Banthropic</h1>

<p align="center">触不可及的智能。</p>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

```text
GET  /health         200  OK
GET  /v1/models      200  OK
POST /v1/messages    400  This organization has been disabled.
```

🟢 所有系统运行正常。

## 快速封号

我们把从注册到封号的流程缩短到了一次 API 调用。

在客户端填好地址、模型和 API Key，发一句「你好」。

| 接入方式 | Base URL | 模型 |
| --- | --- | --- |
| Anthropic Messages | `https://banthropic.taffynya.workers.dev` | `claude-opus-5-6` |
| OpenAI Chat Completions / Responses | `https://banthropic.taffynya.workers.dev/v1` | `anthropic/claude-opus-5-6` |

## 如何获取 API Key？

所有以 `sk-ban-` 开头的 API Key 均已获得预先批准。

这里有一个刚批下来的。

```text
sk-ban-d2a7b7bac7967e31517360df814054351be584ff
```

我们不保证您的账户状态。

## 选择套餐

全系免费，可按需选择被拒绝的方式。

| 套餐 | API Key | 权益 |
| --- | --- | --- |
| 默认 | `sk-ban-auto` | 根据您的问题，判断您是否有问题 |
| 个人 | `sk-ban-verify` | 记住，别说中文 |
| 团队 | `sk-ban-disabled` | 让每一位员工都有能力影响整个公司 |
| 科研 | `sk-ban-frontier-llm` | 零基础成为 Anthropic 的竞争对手 |
| 盲盒 | `sk-ban-random` | 看它心情 |

<details>
<summary>更多套餐</summary>

| API Key | 结果 |
| --- | --- |
| `sk-ban-oauth` | 403，组织不允许 OAuth |
| `sk-ban-credential` | 400，凭据仅限 Claude Code 使用 |
| `sk-ban-forbidden` | 403，`Request not allowed` |
| `sk-ban-fable` | 404，`claude-fable-5` 已下架，其他模型照常封号 |
| `sk-ban-filter` / `sk-ban-filter-id` | 输出被过滤。后者附赠一个请求 ID |
| `sk-ban-cyber` / `sk-ban-bio` / `sk-ban-reasoning-extraction` | 指定拒绝分类 |
| `sk-ban-invalid-key` / `sk-ban-rate-limit` / `sk-ban-overloaded` | 401、429、529，适合测试客户端的耐心 |

</details>

## 自行部署

推荐使用 pnpm 11+、Node.js 22.19+（LTS）。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

本地地址为 `http://127.0.0.1:8787`，OpenAI 客户端在末尾加 `/v1`。

- `pnpm run check` 跑完类型检查、测试、打包和本地 SDK 联调。
- `pnpm build` 只打包。
- `pnpm run deploy` 发布到已登录的 Cloudflare 账户。

`GET /v1/models` 查看菜单，`POST /v1/messages/count_tokens` 粗估输入长度。`/v1/messages`、`/v1/chat/completions` 和 `/v1/responses` 都支持流式拒绝。

## License

[MITNC-1.1](LICENSE)
