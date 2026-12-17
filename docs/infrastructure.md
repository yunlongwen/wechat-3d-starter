# 3D 微信小游戏基础设施运行手册

2026-12-15 · [项目首页](../README.md) · [技术决策](adr/0001-linux-wechat-3d.md) · [执行计划](superpowers/plans/2026-12-14-wechat-3d.md)

**M1 至 M5 已通过整体验收。** 本机可完成开发、建模、贴图生成、双端构建和微信预览。2026-12-15，用户确认木纹货箱版本 `m5.0.2` 通过微信真机验收。Mac 暂不参与。当前没有提审或发布。

## 组件和验证记录

| 环节 | 本机环境与入口 | 已验证的能力 |
|---|---|---|
| [M1 构建](validation/m1-build.md) | OpenCloudOS 9.4 x86_64、Node.js 24.16.0、LayaAir CLI 和引擎 3.4.4，工程在 `client/` | 同一套 TypeScript 代码输出 Web 与 `wxgame` |
| [M2 交互](validation/m2-interaction.md) | Playwright 1.66.0、Chromium 158.0.8127.0、SwiftShader | 本机回环地址验证首屏、拖动、松手和触摸取消 |
| [M3 预览](validation/m3-phone.md) | `miniprogram-ci` 2.1.31、`tools/wechat-preview.mjs` | 手机上已确认基础交互。工具只调用预览接口 |
| [M4 分发](validation/m4-assets.md) | 缤纷云 `wechat-game/dev/probe/`、`tools/assets-sync.mjs` | 两张公开测试图哈希一致，切换和回退通过真机整体验收 |
| [M5 美术](validation/m5-art.md) | Blender `bpy` 4.5.17、Pillow、Seedream Skill 5.2.6 | 704 个三角面的原创 GLB 货箱和 512 × 512 随包木纹，断网可显示 |

## 日常复查

在项目根目录用 Bash 顺序运行。`tools/node_modules` 缺失时先运行 `npm ci --prefix tools`。Chromium 可执行文件和软件渲染库已放到 `$HOME/.local/share/game-chromium/`。以下检查会读取缤纷云的两张测试图，更新本地截图，不会写入存储桶或调用图片模型。

```bash
set -e
node --experimental-strip-types --test tests/*.test.*
python3 -m unittest discover -s tests -p 'test_context_guard.py'
node tools/assets-sync.mjs --verify
OUT="$PWD/artifacts/m5.0.2"
cmp "$OUT/web/js/bundle.js" "$OUT/wechat/js/bundle.js"
diff -qr "$OUT/web/resources" "$OUT/wechat/resources"
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$HOME/.local/share/game-chromium/chromium"
npm run --prefix tools test:web -- "$OUT/web" --remote --crate --wood
```

本次结果为 19 项游戏和工具测试、5 项压缩规则测试通过。浏览器输出 `passed`，HTTP 顺序为 200、200、404，最后一次用于验证资源失效。截图在 `artifacts/m5.0.2/web/screenshots/`。软件渲染结果只用于功能回归，手机帧率需真机测量。

## 重新构建与预览

修改源码后运行以下命令，给新构建分配独立目录，保留已验收的版本。需要重新导出模型时，先执行 `"$HOME/.local/share/game-blender/venv/bin/python" tools/build-crate.py`。

```bash
set -e
CLI="$HOME/.local/share/game-layaair/layaair"
mkdir -p artifacts
OUT=$(mktemp -d "$PWD/artifacts/recheck.XXXXXXXX")
mkdir -p "$OUT/web" "$OUT/wechat"
"$CLI" build web -p "$PWD/client" -o "$OUT/web"
"$CLI" build wxgame -p "$PWD/client" -o "$OUT/wechat"
cmp "$OUT/web/js/bundle.js" "$OUT/wechat/js/bundle.js"
diff -qr "$OUT/web/resources" "$OUT/wechat/resources"
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$HOME/.local/share/game-chromium/chromium" \
  npm run --prefix tools test:web -- "$OUT/web" --remote --crate --wood
```

微信预览参数与构建版本固定对应，详见 [微信预览 Skill](../.agents/skills/wechat-game-preview/SKILL.md)。`--wood` 始终读取 `artifacts/m5.0.2/wechat`。新版本需要同步更新 `tools/wechat-preview.mjs` 的版本映射及对应测试。仅刷新当前预览码时，设置本项目的 `WX_APPID` 后运行以下命令。

```bash
WX_PRIVATE_KEY_PATH="$HOME/.config/game-wechat/private.${WX_APPID:?请先导出 WX_APPID}.key" \
  node tools/wechat-preview.mjs --wood
```

预览图为 `artifacts/private/preview-m5-wood.png`，仅供有权限的测试者使用。复测时扫码拖动橙色木纹货箱，再依次点 **A → B → 404 → Retry → Wood**。预期看到橙黄斜纹、蓝色圆点、本地棋盘格、蓝色圆点和初始木纹。首次验收结果见 [M5 验证记录](validation/m5-art.md)。

## 素材与凭据

- 图片走 [Agent Plan Seedream Skill](https://skills.volces.com/skills/volcengine/agentplan)，需按需单独安装。验收时生成一张 1K PNG，压缩后的 `client/assets/resources/wood.jpg` 为 31,404 字节。开源版使用 [本地生成的示例图](../README.md)。参数复查使用 [M5 的离线命令](validation/m5-art.md)。视频、AFP 计价和实际扣减尚未核实。
- 缤纷云的本机配置和用法见下方「缤纷云开发配置」。
- 微信私钥和方舟密钥留在工作区外，文件权限 `600`。方舟密钥位于 `$HOME/.config/game-ark/agent-plan.key`，仅向生成进程提供 `ARK_API_KEY`。曾发在聊天中的密钥建议轮换。原稿、生成元数据和预览码留在 `artifacts/private/`，不要上传公开桶。

## 缤纷云开发配置

本机将游戏开发凭据保存在 `/root/.config/game-bitiful/credentials.json`，通用路径为 `$HOME/.config/game-bitiful/credentials.json`。这是仓库外的明文 JSON，目录权限 `700`，文件权限 `600`，由运行同步工具的用户持有。只记录两个字符串字段 `BITIFUL_ACCESS_KEY_ID` 和 `BITIFUL_SECRET_ACCESS_KEY`。不要把内容复制到仓库、客户端、日志或素材桶。

`tools/bitiful-config.mjs` 由 M4、M7、秦弩守关的同步脚本共用。成对的同名环境变量优先，两项都未设置时自动读文件。只设置一项会报错。换机时需单独配置。轮换密钥时在本机同时更新两项并保持权限，下次运行即生效。

- 桶 `wechat-game`，区域 `cn-east-1`，S3 端点 `https://s3.bitiful.net`。公开读取域名 `https://wechat-game.s3.bitiful.net`。
- `node tools/assets-sync.mjs --verify` 匿名校验已有测试图，不检查写入权限。`node tools/qin/sync-assets.mjs` 仅列出本轮网格清单。
- 需要同步时，在完整的双端构建后执行 `node tools/qin/sync-assets.mjs --apply`，仅向 `qin/meshes/` 新增内容哈希命名的网格，回读验证后准备微信主包。`--prepare` 仅验证现有远程文件并准备主包。独立本地预览可在新构建后使用 `node tools/qin/preview-local.mjs`。

## 仅本次 Codex 对话的自动压缩

已启用一个 systemd 用户服务实例，实例名绑定本次会话 ID。脚本在 `tools/context_guard.py`，服务模板在 `tools/game-context@.service`。部署副本在 `$HOME/.local/share/game-context/` 和 `$HOME/.config/systemd/user/`。使用 Python 3.11 和 `websockets` 16.1.1，按本机 Codex CLI 0.174.0 和 App Server 0.172.0 的事件格式验证。

- 每 5 秒检查本会话日志是否变化。自最近一次 `compacted` 起，每个 `UserMessage` 计一次。消息数达到 40，或用户发言后出现带 `error` 的 `task_complete`，就等待会话空闲并请求一次 `thread/compact/start`。工具报错和自动重试后成功的请求不会单独触发。
- 服务核对线程 ID 和日志路径。只保存已请求的轮次 ID 到 `$HOME/.local/state/game-context/`，不另存对话正文。压缩成功后重新计数。同一轮已被接受的请求不重复提交，压缩本身失败时可手动执行 `/compact`。
- 本机已验证服务启动、会话读取和历史事件计数。40 次阈值及异常分支使用模拟测试，仍待自然触发验证真实压缩。服务依赖本机会话日志和 App Server 可用，无法保证在下一条消息前完成，也未证实压缩会重置服务商的对话配额。

在本会话的终端环境下检查状态。`--status` 只读，不提交压缩。独立终端可以从 `systemctl --user list-units 'game-context@*'` 查看已启用的实例名，取 `@` 和 `.service` 之间的 ID。

```bash
unit="game-context@${CODEX_THREAD_ID:?需要本次会话 ID}.service"
systemctl --user is-active "$unit"
python3 -EP "$HOME/.local/share/game-context/context_guard.py" "$CODEX_THREAD_ID" --status
journalctl --user -u "$unit" -n 10 --no-pager
```

停用本会话的规则可运行 `systemctl --user disable --now "$unit"`。更新或重装同一实例时，先确认 `CODEX_THREAD_ID` 指向原会话，再执行以下命令。

```bash
unit="game-context@${CODEX_THREAD_ID:?需要本次会话 ID}.service"
install -d -m 700 "$HOME/.local/share/game-context" "$HOME/.config/systemd/user"
install -m 600 tools/context_guard.py "$HOME/.local/share/game-context/"
install -m 600 tools/game-context@.service "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable "$unit"
systemctl --user restart "$unit"
```
