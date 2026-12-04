# 多引擎搜索（秘塔 + Tavily）

状态：已接入，可单引擎或双引擎并行。配置入口在插件设置页，不需要改代码或环境文件。

## 1. 配置入口

设置 → 行业知识 → 高级部署配置 → **搜索引擎**

| 字段 | 说明 |
|---|---|
| 启用秘塔 / 启用 Tavily | 只有同时满足「启用」且「有 Key」的引擎才会被调用 |
| API Key | 保存在插件配置中（明文）。留空时读取环境变量 `METASO_API_KEY` / `TAVILY_API_KEY` |
| 搜索地址 | 留空使用官方默认地址；走代理或私有网关时填完整 URL |
| 结果数 | 单个引擎每次请求的结果条数（1–50；Tavily 实际最多 20） |
| 超时（毫秒） | 单引擎超时。一个引擎超时不会拖垮另一个 |
| Tavily 检索深度 | `basic` 更快；`advanced` 更准但按 2 次额度计费 |
| Tavily 主题 | `general` / `news` / `finance` |
| 自动设为默认网页搜索 | 默认开启。首次保存且至少一个引擎有 Key、而 DSH 的网页搜索提供方仍是「自动」时，自动切换到 `ik-multi`；用户已显式选择其他提供方时不覆盖 |

填完 Key 后，在同一个分组下方点「测试连接」：用当前草稿实际请求一次，不保存、不写库，并显示每个引擎的结果数与耗时。测试通过再保存。

默认地址：

- 秘塔：`https://metaso.cn/api/v1/search`
- Tavily：`https://api.tavily.com/search`

秘塔开放平台同时提供 `https://metaso.cn/api/open/search/v2`（`question` + `searchTopicId`，偏问答/专题）。当前适配器按 v1 搜索协议（`q`/`scope`/`size`）实现；如果你的 Key 只开通了 v2，请先确认返回结构再改地址，不要直接把 v1 请求发到 v2 端点。

## 2. 两条路径分别怎么生效

### 工厂路径（`industry_knowledge action="discover"`）

配置了引擎后，插件直接使用多引擎搜索，**不依赖 DSH 全局搜索设置**。

- 结果先合并、去重、排序，再交给原有的域名 allowlist 过滤。
- `search_logs.provider` 记为 `ik-multi`，`usage_json.engines` 记录每个引擎的条数、耗时和错误码。
- 原有的「一次逻辑搜索扣 1 次搜索预算」不变；多引擎意味着一次逻辑搜索会真实调用 1–2 个厂商接口。
- 没有配置任何引擎时，回退到宿主原来的 `ctx.web.search`，行为与之前一致。

### 交互路径（`knowledge_research`）

交互研究由宿主 Agent 自己执行 `web_search`，插件只负责回传核对与沉淀。要让这条路径用上多引擎：

1. 在插件设置中启用至少一个引擎并填 Key。
2. 通常不需要手动切换：默认开启的「自动设为默认网页搜索」会在保存后把 DSH 的提供方切到 `ik-multi`；只有关掉自动、或已被显式选择其他提供方时，才需要到 DSH Web 搜索设置里手动选。
3. 重挂载插件后生效（保存高级配置会自动触发）。

不选 `ik-multi` 时，宿主继续使用平台默认的 DeepSeek 搜索；插件仍然会在工厂路径使用多引擎。

**自动切换**：默认开启「自动设为默认网页搜索」。首次保存引擎配置后，如果 DSH 的网页搜索提供方仍是「自动」且至少一个引擎有 Key，插件会把 `web.searchProvider` 写成 `ik-multi`，不需要手动找菜单。若用户已经显式选了其他提供方，插件不会覆盖；关掉这个开关即可完全手动管理。

> 不在「安装瞬间」切换，是因为安装时还没有引擎 Key，`ik-multi` 不会被注册；此时把全局搜索指向它会让所有网页搜索报 `WEB_PROVIDER_CONFIGURED_MISSING`。首次保存 Key 是能保证可用的最早时机。

## 3. 合并策略

1. **并行请求**：已启用的引擎同时发出，各自独立超时（默认 8 秒）。
2. **归一化**：统一成 `{ url, title, snippet, publishedAt }`。
3. **URL 去重**：去掉 fragment、`utm_*`/`spm`/`from` 等跟踪参数、末尾斜杠，域名转小写；保留原始 URL 返回。
4. **RRF 融合**：每个来源得分 = Σ `1 / (60 + 该引擎内排名)`。两家都命中的来源自然排前面，避免不同厂商分数量纲不可比的问题。
5. **截断**：按请求的 `maxResults` 截断，返回 `truncated`。

排序并列时依次比较：最佳单引擎排名、URL，保证结果稳定可复现。

## 4. 失败与降级

- 单引擎失败（超时、401、429、5xx、返回体异常）只记一条 `engineStatus`，其他引擎照常返回。
- 所有引擎都失败时，工厂路径抛出第一个引擎的错误码；交互路径抛出 `WEB_PROVIDER_UNAVAILABLE` 或对应引擎错误码。
- 秘塔可能用 HTTP 200 + `errCode` 返回错误（例如 `2005` 表示 Key 无效）。适配器会识别并转成 `ENGINE_UNAUTHORIZED`，不会当成「搜索到 0 条」。
- 错误码：`ENGINE_UNAUTHORIZED`、`ENGINE_RATE_LIMITED`、`ENGINE_QUOTA_EXCEEDED`、`ENGINE_TIMEOUT`、`ENGINE_UNAVAILABLE`、`ENGINE_BAD_RESPONSE`、`ENGINE_INVALID_CONFIG`、`ENGINE_ABORTED`。

## 5. 安全与成本

- Key 存在插件配置里，属于 owner-only 配置；`describe()` 会把 Key 返回给设置页用于编辑。共享机器上建议改用环境变量，配置里留空。
- `baseUrl` 是可配置的出站地址，等价于允许 owner 指定任意 http(s) 端点；不要把它暴露给非 owner。
- 当前没有「每引擎每日预算」和自动熔断；预算仍按逻辑搜索次数计。下一版建议补：每引擎日限额、连续失败熔断、按引擎统计「每条有用来源的成本」。

## 6. 验证

```bash
# 单元测试（离线，使用注入的 fetch stub）
node --test spec/v1/tests/p3a/search-engines.test.mjs

# 全量测试
npm test

# 真实连通性（把 Key 换成自己的；只验证鉴权和返回结构，不落库）
curl -sS https://metaso.cn/api/v1/search \
  -H "Authorization: Bearer $METASO_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"q":"气派科技 2024 年年度报告","scope":"webpage","size":3,"includeSummary":false,"conciseSnippet":true}'

curl -sS https://api.tavily.com/search \
  -H "Authorization: Bearer $TAVILY_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"query":"气派科技 2024 年年度报告","max_results":3}'
```

## 7. 已知限制

- 只接入了「网页搜索」；秘塔的专题/问答 v2 接口、Tavily Extract/Crawl 未接入。
- 没有做转载谱系合并，只做了 URL 级去重；同一篇通稿被多个站点转载仍会算多个来源。来源独立性仍由工厂侧的 `fam:host.` 与人工核对负责。
- 没有重试与熔断；429/5xx 直接作为该引擎的本次失败。
- 没有搜索质量评测集；引擎效果仍需用真实问题跑分后再定白名单档位。
