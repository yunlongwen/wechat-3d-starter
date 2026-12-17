---
name: bitiful-assets
description: Use when checking or syncing this game's Bitiful development textures, verifying public SHA-256 hashes, or diagnosing A/B loading and rollback. 缤纷云开发素材同步、远程贴图校验。
---

# 缤纷云开发贴图

在项目根目录执行。`tools/assets-sync.mjs` 生成两张固定的测试 PNG，仅覆盖 `wechat-game/dev/probe/` 这一用途。它不会自动收集新贴图、模型或其他文件。

1. 先列出清单，确认 A、B 的大小和内容哈希路径。只读检查不需要凭据。

```bash
node tools/assets-sync.mjs
node tools/assets-sync.mjs --verify
```

2. 两张都通过公开下载和 SHA-256 校验即可完成读取检查。若请求失败，核对 `docs/validation/m4-assets.md` 的清单、网络与 HTTP 状态。不要为排错改变桶权限。
3. 仅在用户要求同步时，使用仓库外的 `$HOME/.config/game-bitiful/credentials.json`（目录 700、文件 600）或成对的 `BITIFUL_ACCESS_KEY_ID` 和 `BITIFUL_SECRET_ACCESS_KEY` 环境变量执行 `node tools/assets-sync.mjs --apply`。缺少配置时说明变量名，不索取密钥正文。遇到内容冲突立即停止。检查签名回读结果和新增数量，再执行 `--verify`。不要删除历史版本。
4. 验证客户端切换时运行 `node --experimental-strip-types --test tests/remote-texture.test.ts`，再按 `wechat-game-preview` 的 Web 检查复跑断网、重试和回滚。凭据与预览码不得进入客户端或素材桶。

秦弩守关的网格使用 `node tools/qin/sync-assets.mjs`，M7 使用 `node tools/m7/sync-assets.mjs`。它们共享上述配置。详见 `docs/infrastructure.md` 的缤纷云开发配置。
