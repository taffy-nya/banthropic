# Banthropic

**Intelligence you can't access.**　触不可及的智能。

```text
GET  /health         200  OK
GET  /v1/models      200  OK
POST /v1/messages    400  This organization has been disabled.
```

🟢 所有系统运行正常。

## 快速封号

我们把从注册到封号的流程缩短到了一次 API 调用。

在你喜欢的客户端里填入下方地址、模型和 API Key，发一句「你好」。想体验自动降级，可以试试「你好？」。

| 接入方式 | Base URL | 模型 |
| --- | --- | --- |
| Anthropic Messages | `https://banthropic.taffynya.workers.dev` | `claude-opus-5-6` |
| OpenAI Chat Completions / Responses | `https://banthropic.taffynya.workers.dev/v1` | `anthropic/claude-opus-5-6` |

## 如何获取 API Key？

所有以 `sk-ban-` 开头的 API Key 均已获得预先批准。

您可以自行生成一个，也可以使用朋友分享的 Key。这里有一个刚批下来的。

```text
sk-ban-7Vq3mK9wBx2NpR8tY4cJ6hFdLsAeU5zG
```

所有普通 Key 均享有动态账户状态。无需更换 Key 即可体验不同的报错。

## 选择套餐

全系免费。想指定被拒绝的方式，请使用下列专属 Key。

| 套餐 | API Key | 权益 |
| --- | --- | --- |
| 自动 | `sk-ban-auto` | Opus 5.6 有问号必触发 `frontier_llm`，没问号也有 25% 的机会 |
| 个人 | `sk-ban-verify` | 先证明你是你 |
| 团队 | `sk-ban-disabled` | 一人调用，全组停用 |
| 科研 | `sk-ban-frontier-llm` | HTTP 200，输出 0 tokens |
| 盲盒 | `sk-ban-random` | 封号、验证、内容过滤、前沿模型限制，四选一 |

### 自动降级

普通 Key 默认使用自动套餐。支持自动切换模型的客户端有机会体验完整流程。

```text
Opus 5.6  →  frontier_llm
Opus 5.5  →  frontier_llm
Opus 5    →  This organization has been disabled.
```

每次请求按当前模型处理。Opus 5.5 无需问号，直接选 Opus 5 可以跳过前两步。

<details>
<summary>我遇到的不是这几种</summary>

| API Key | 结果 |
| --- | --- |
| `sk-ban-oauth` | 403，组织不允许 OAuth |
| `sk-ban-credential` | 400，凭据仅限 Claude Code 使用 |
| `sk-ban-forbidden` | 403，`Request not allowed`。原因就说这么多 |
| `sk-ban-fable` | `claude-fable-5` 返回历史 404，其他模型照常封号 |
| `sk-ban-filter` / `sk-ban-filter-id` | 输出被过滤。后者附赠一个请求 ID |
| `sk-ban-cyber` / `sk-ban-bio` / `sk-ban-reasoning-extraction` | 指定拒绝分类 |
| `sk-ban-invalid-key` / `sk-ban-rate-limit` / `sk-ban-overloaded` | 401、429、529，适合测试客户端的耐心 |

`sk-ban-organization` 和 `sk-ban-frontier` 分别是团队版、科研版的别名。

</details>

<details>
<summary>我想自己开一家</summary>

推荐使用 pnpm 11+、Node.js 22.19+（LTS 版）。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

本地地址为 `http://127.0.0.1:8787`，OpenAI 客户端在末尾加 `/v1`。

- `pnpm run check` 跑完类型检查、测试、打包和本地 SDK 联调。
- `pnpm build` 只打包。
- `pnpm run deploy` 发布到已登录的 Cloudflare 账户。

`GET /v1/models` 查看菜单，`POST /v1/messages/count_tokens` 粗估输入长度。`/v1/messages`、`/v1/chat/completions` 和 `/v1/responses` 都支持流式拒绝。

</details>

## License

[MITNC-1.1](LICENSE)
