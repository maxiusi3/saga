# Mistral Voxtral 3.1 实测、合规上线与语音路线图

> 覆盖决策：`D1` 真实家族录音实测 · `D2` 隐私合规与生产切换 · `D3` 可插拔 ASR 架构解耦 · `D4` 搁置 `fishaudio/fish-realtime`

---

## 1. D1 — 真实家族录音实测指南

使用零依赖脚本 [mistral-voxtral-eval.mjs](file:///Users/eat/Documents/eatpotato/saga传奇/scripts/mistral-voxtral-eval.mjs)，在 `console.mistral.ai` 申请测试 Key 后即可直接测普通话、粤语与零样本声音克隆。

### 1.1 ASR 转录 + 说话人分离 + 人名热词偏置（`voxtral-small-transcribe-3-1`）

```bash
MISTRAL_API_KEY=your_mistral_key \
node scripts/mistral-voxtral-eval.mjs \
  --audio ./family-sample.m4a \
  --language zh \
  --bias "林伯,梅阿姨,汕头老街,华侨中学"
```

粤语样本将 `--language zh` 改为 `--language yue`（Voxtral 3.1 新增原生粤语支持）。脚本会自动启用 `timestamp_granularities=segment` 与 `diarize=true`，打印耗时、检测语种、全文、说话人时间轴及音频秒数用量。

### 1.2 TTS 零样本声音克隆（`voxtral-mini-tts-3-1`）

```bash
MISTRAL_API_KEY=your_mistral_key \
node scripts/mistral-voxtral-eval.mjs \
  --tts-text "孩子，这是我年轻时候在港口工作的一段回忆。" \
  --ref-audio ./elder-clean-10s.mp3 \
  --format mp3 \
  --tts-out ./voxtral-clone-test.mp3
```

- 预估参考价：按**输入字符数**计费，约 **\$13 / 百万字符**（`eu` / `us` 区域节点另加约 **10% 溢价，即 1.1×**）。
- `--ref-audio` 建议截取 3–25 秒无背景音乐的单人干声；也可用 `--voice-id` 调用预设或已保存音色。
- 测试用 `--region` 默认 `global`；若需测欧盟数据驻留节点，加 `--region eu`。

---

## 2. D2 — Mistral 隐私合规与生产切换清单

> [!WARNING]
> Mistral API 默认保留请求与响应数据 **30 天** 用于安全与滥用审计。完成以下步骤并拿到书面凭证前，禁止将真实家庭录音接入生产归档链路（系统也会 fail-closed 拦截）。
> 官方 ZDR 说明：https://help.mistral.ai/en/articles/347612-can-i-activate-zero-data-retention-zdr

### 2.1 在 `console.mistral.ai` 完成前置合规动作

1. **确认计费层级为 Pay-as-you-go**：官方政策规定 **Free 免费层级无法开通 ZDR**，必须先切至按量付费（Pay-as-you-go）。
2. **关闭模型训练与 Studio Observability 追踪**：进入组织/工作区 Admin Privacy 设置，关闭“使用 API 数据改进模型（Training Opt-In）”，并同时关闭 **Studio Observability traces**（Traces 不在 ZDR 保护范围内）。
3. **申请 Zero Data Retention (ZDR)**：通过 Mistral Help Center / Support 提交工单（说明处理家庭私密口述录音的合规场景），明确要求为当前 Org ID 开启 ZDR，并确认仅调用 GA 无状态端点（**Labs/Preview 模型、`/v1/files` 与 Batch API 均不享受 ZDR**）：
   - `/v1/audio/transcriptions`
   - `/v1/audio/speech`
4. **选择推理区域（Data Residency）**：
   - `eu`（推荐默认）→ `https://api.eu.mistral.ai/v1/audio/transcriptions`（欧盟/EFTA 推理，1.1× 定价）
   - `us` → `https://api.us.mistral.ai/v1/audio/transcriptions`（美国推理，1.1× 定价）
   - `global` → `https://api.mistral.ai/v1/audio/transcriptions`（无地域保证，1.0× 定价）
5. **留存书面凭证**：保存工单号、邮件确认或 DPA 版本编号作为 `evidenceReference`，并注意凭证有效期为 **90 天**（过期后 `verifyProviderPolicyEvidence` 会自动拒绝）。

### 2.2 `G2_ASR_POLICY_EVIDENCE` JSON 模板

以下结构严格匹配 [provider-policy-verification.ts](file:///Users/eat/Documents/eatpotato/saga传奇/packages/web/src/lib/server/provider-policy-verification.ts) 中的 `ProviderPolicyEvidence` 校验规则（单个 JSON 对象，非数组）：

```json
{
  "provider": "mistral",
  "accountOrOrgId": "REPLACE_WITH_MISTRAL_ORG_ID",
  "modelId": "voxtral-small-transcribe-3-1",
  "allowedRegions": ["eu"],
  "trainingOptOutConfirmed": true,
  "zeroDataRetentionConfirmed": true,
  "maxRetentionDaysAllowed": 0,
  "evidenceDate": "2026-12-22T00:00:00.000Z",
  "evidenceReference": "MISTRAL-ZDR-TICKET-REPLACE_ME"
}
```

> 若要同时让 `/api/admin/cutover-readiness` 探针识别 Mistral，将上述同一对象加入 `PROVIDER_POLICY_EVIDENCE_JSON` 数组即可。

### 2.3 Vercel 生产环境变量配置

```bash
G2_TRANSCRIPTION_ENABLED=true
G2_ASR_PROVIDER=mistral
G2_ASR_MODEL=voxtral-small-transcribe-3-1
G2_ASR_REGION=eu
MISTRAL_API_KEY=REPLACE_WITH_PRODUCTION_KEY
G2_ASR_POLICY_EVIDENCE='{"provider":"mistral","accountOrOrgId":"...","modelId":"voxtral-small-transcribe-3-1","allowedRegions":["eu"],"trainingOptOutConfirmed":true,"zeroDataRetentionConfirmed":true,"maxRetentionDaysAllowed":0,"evidenceDate":"2026-12-22T00:00:00.000Z","evidenceReference":"MISTRAL-ZDR-TICKET-..."}'
```

- 配置 `MISTRAL_API_KEY` 后，快速转写链路（`/api/ai/transcribe`、`/api/first-story/preview`、`/api/ai/health`）会自动优先切换至 Mistral Voxtral 3.1，默认使用 **`global` 端点（`https://api.mistral.ai`）** 以直接兼容 **Mistral Free 免费层级（无 ZDR）**；若同时配置了 `SILICONFLOW_API_KEY` 且未显式固定 `ASR_PROVIDER=mistral`，遇到 `429`/`402` 会零重试快速回退 SiliconFlow，遇到 `5xx`/网络故障会在主重试耗尽后自动回退。
- 正式归档转写（`/api/stories/[storyId]/transcribe`）**故意保持 fail-closed**：在升级 Pay-as-you-go、开启 ZDR 并填好 `G2_ASR_POLICY_EVIDENCE` 前，不会向 Mistral 发起正式归档请求；不设置 `G2_ASR_PROVIDER` 时，继续兼容原有的 `elevenlabs` / `scribe_v2` / `us`。
- 切换 `G2_ASR_PROVIDER`、`G2_ASR_MODEL`、`G2_ASR_REGION` 或 `accountOrOrgId` 任一字段时，`policyVersion` 哈希会自动变化，迫使用户对新服务商与处理区域重新显式勾选同意。
- 切换 `mistral` 后，服务端会自动以 best-effort 方式将项目名、故事标题与活跃成员 `display_name`（绝不包含邮箱）作为 `context_bias` 热词传给 Voxtral 3.1。

---

## 3. 有声传记 TTS（`voxtral-mini-tts-3-1` · `/api/stories/[storyId]/tts`）

- 已通过 [story-tts.ts](file:///Users/eat/Documents/eatpotato/saga传奇/packages/web/src/lib/server/story-tts.ts) 与 [route.ts](file:///Users/eat/Documents/eatpotato/saga传奇/packages/web/src/app/api/stories/[storyId]/tts/route.ts) 接入 `/v1/audio/speech`，支持预设音色（`preset`）与同故事已校验录音的零样本声音克隆（`story_audio_clone`）。
- **硬性合规门槛**：复用 Mistral **Pay-as-you-go + ZDR** 边界，**强制要求 `zeroDataRetentionConfirmed: true` 且 `trainingOptOutConfirmed: true`**（免费层级或非 ZDR 7 天留存凭证一律 fail-closed 拦截）；同时复用故事权限、删除墓碑与 SHA-256 源校验。
- 启用方式：完成 §2.1 ZDR 开通后，配置 `G2_TTS_ENABLED=true`、`G2_TTS_POLICY_EVIDENCE`（或放入 `PROVIDER_POLICY_EVIDENCE_JSON` 数组），即可立即开启：

```json
{
  "provider": "mistral",
  "accountOrOrgId": "REPLACE_WITH_MISTRAL_ORG_ID",
  "modelId": "voxtral-mini-tts-3-1",
  "allowedRegions": ["eu"],
  "trainingOptOutConfirmed": true,
  "zeroDataRetentionConfirmed": true,
  "maxRetentionDaysAllowed": 0,
  "evidenceDate": "2026-12-22T00:00:00.000Z",
  "evidenceReference": "MISTRAL-ZDR-TICKET-REPLACE_ME"
}
```

---

## 4. D4 — 远期路线图：搁置 `fishaudio/fish-realtime`

**当前决策**：**暂不投入研发接入**，仅作为远期“实时语音通话采访官”方向的技术储备。

### 4.1 搁置原因

- **定位错配**：`fishaudio/fish-realtime`（`Realtime1-Mini` 35B-A3B + `Realtime1-Mini-ATD` 4B 轮次检测）面向**全双工实时语音对话 Agent**，而非带说话人分离与归档级合规约束的离线转录 ASR。
- **基础设施冲突**：ATD 模块需 **8–12 GB VRAM**，完整推理 + TTS 管线需 **32–48 GB+ VRAM** 常驻 GPU，无法部署在当前 Vercel Serverless 架构上。
- **商业授权门槛**：社区协议对年营收超过 \$50 万或对外托管 API 场景需另购企业授权。

### 4.2 重启评估触发条件

当 UR Saga 从当前的文本版实时追问（`/api/ai/realtime-prompt`）升级为**双向语音通话 AI 采访官**，且已具备独立 GPU 推理节点（或第三方托管低延迟实时推理）时，优先重新评估 `Realtime1-Mini-ATD` 用于区分长辈“思考停顿”与“发言结束”，减少 AI 抢话。
