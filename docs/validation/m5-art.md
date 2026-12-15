# M5 · 美术与项目 Skills

2026-12-15 · `artifacts/m5.0.2/` 已通过套餐生图、双端构建、Web 回归和微信真机整体验收。保留 `m5.0.1` 和 `m4.0.2` 供对照。

## 模型与贴图

`tools/build-crate.py` 使用 Blender 4.5.17 LTS 的后台 Python 模块从基础几何体制作原创货箱。没有导入第三方模型、贴图或商标。使用项目自制的 [M4 两版测试图](m4-assets.md)和本地棋盘格，无额外第三方素材授权依赖。

`client/assets/resources/crate.glb` 为 56,572 字节。箱体、边框、锁扣分别为 44、528、132 个三角面，总计 704。箱体缩放为 1，具有 UV。LayaAir 3.4.4 将模型导入为 `resources/crate@0.lh`、3 个网格和 3 个材质，共 59,829 字节。运行时只替换箱体材质，保留深色边框和金色锁扣。GLB 未内嵌远程贴图。

## 方舟 Agent Plan 验证

按[官方视觉模型说明](https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-visual-models)安装项目级 `byted-ark-seedream-skill` 5.2.6，来源记录在 `skills-lock.json`。本机通过 `ARK_API_KEY` 向单个进程注入项目专用密钥，文件位于工作区外的 `$HOME/.config/game-ark/agent-plan.key`，目录权限 `700`，文件权限 `600`。未改动全局模型配置。

使用 Skill 内置模型表和 `/api/plan/v3/images/generations` 提交一次请求。`doubao-seedream-5-0-flash` 成功返回一张 1024 × 1024 RGB PNG，下载状态为 `complete`。本次记录没有用量字段，AFP 单价、实际扣减和余额均未核实，可在[方舟控制台](https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-afp-credits-billing-rules)核对。未切换接口，未生成视频。

原图 `artifacts/private/seedream/2026-12-14/seedream_1797258313_1.png` 为 1,339,969 字节。用 Pillow 的 Lanczos 滤镜缩放并导出质量 88 的 512 × 512 JPEG，`client/assets/resources/wood.jpg` 为 31,404 字节，双端 SHA-256 均为 `a5c47904a3436ed621685c679247b1a0f1d015cfbe18b699b555052fcfbd6703`。木纹由文字提示生成，没有上传参考素材。当前只用于内部预览，商用授权与无缝平铺效果未独立核验。原图和生成元数据保留在私有目录。

从项目根目录复查模型和参数时使用以下离线命令。`--dry-run` 不校验账号。需要新图时才去掉 `--dry-run`，这会消耗套餐额度。额度不足时停止。

```bash
SKILL=.agents/skills/byted-ark-seedream-skill
node "$SKILL/scripts/sync-models.js" check --model flash
ARK_API_KEY="$(cat "$HOME/.config/game-ark/agent-plan.key")" \
ARK_SEEDREAM_SAVE_PATH="$PWD/artifacts/private/seedream" \
ARK_SEEDREAM_API_BASE_URL=https://ark.cn-beijing.volces.com/api/plan/v3 \
node "$SKILL/scripts/generate.js" --offline-models --dry-run --model flash --count 1 \
  --size 1K --output_format png --optimize false --watermark false \
  --prompt '正方形珊瑚橙木板游戏贴图，低对比度，均匀光照，无文字或边框'
```

## m5.0.2 验证结果

19 项测试通过。Web 和微信的脚本与资源一致。扫描项目源码、生成元数据和本轮双端产物，未发现本次方舟密钥。Web 验证首屏木纹、拖动、A/B 切换、断网回退、重试、404 回退和断网切回 Wood 通过。缤纷云两张原贴图匿名下载和哈希校验通过，未写入新对象。截图见 `artifacts/m5.0.2/web/screenshots/wood-offline.png`。

微信预览压缩包 2,423,874 字节。仅执行预览。扫码 `artifacts/private/preview-m5-wood.png` 后，确认初始显示橙色木纹，可拖动。依次点 A、B、404、Retry、Wood，预期分别显示橙黄斜纹、蓝色圆点、棋盘格、蓝色圆点、橙色木纹。

2026-12-15，用户针对上述木纹版微信预览反馈“验收通过”。按整体反馈记录，M5 完成。未采集逐步操作日志、机型和微信版本。

## m5.0.1 历史验证结果

- 18 项自动化测试通过。Web 和微信构建的 `js/bundle.js` 和 `resources/` 内容相同。
- Web 检查覆盖三个网格加载、鼠标拖动、竖屏触控取消与恢复。A 首次加载成功，断网切 B 显示本地棋盘格且仍能拖动，恢复后重试显示 B，可回滚 A。404 后重试恢复 A。HTTP 状态依次为 200、200、404。两张远程贴图均通过匿名下载及 SHA-256 校验。
- 截图见 `artifacts/m5.0.1/web/screenshots/remote-b.png`、`rollback-a.png`、`fallback.png`。
- 微信预览压缩包为 2,392,735 字节。北京时间 21:45 生成 `artifacts/private/preview-m5.png`，尺寸 470 × 470，权限 `600`。仅执行预览。待确认手机能看到货箱、拖动、切 A/B、点 404 回退、点 Retry 恢复。

## Skills

官方 `layabox/layaair-skills` 的 `layaair-cli` 要求 Node.js 20 或以上。本机 Node.js 24.16.0，已用 CLI 3.4.4 实际构建。`layaair-api-knowledge` 的稳定清单 `1ef612021c77` 包含 3.3.0 和 3.4.0，按其版本选择规则，目标 3.4.4 对应 3.4.0 快照。本次核对官方说明和清单，未安装官方 Skill 或下载数据库。实际开发使用本地 3.4.4 类型声明和导入产物。

`.agents/skills/bitiful-assets/` 和 `.agents/skills/wechat-game-preview/` 均通过 `quick_validate.py`。按说明复跑清单、匿名校验、贴图测试、Web 检查和微信预览。没有重新写入素材桶。

## 复跑

在项目根目录运行。Blender 环境为独立 Python 3.11 虚拟环境，安装 `bpy==4.5.17`。本机通过系统包 `libglvnd-glx` 补齐 `libGL.so.1`。仅重新建模时需要运行第一行。

```bash
"$HOME/.local/share/game-blender/venv/bin/python" tools/build-crate.py
node --experimental-strip-types --test tests/*.test.*
CLI="$HOME/.local/share/game-layaair/layaair"
OUT=$(mktemp -d "$PWD/artifacts/recheck.XXXXXXXX")
mkdir -p "$OUT/web" "$OUT/wechat"
"$CLI" build web -p "$PWD/client" -o "$OUT/web"
"$CLI" build wxgame -p "$PWD/client" -o "$OUT/wechat"
node tools/assets-sync.mjs --verify
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$HOME/.local/share/game-chromium/chromium" npm run --prefix tools test:web -- "$OUT/web" --remote --crate --wood
```

微信预览沿用 M3 的两个环境变量，按 `.agents/skills/wechat-game-preview/SKILL.md` 运行 `node tools/wechat-preview.mjs --wood`。此命令固定读取 `artifacts/m5.0.2/wechat`，不会自动选择复跑目录。预览码失效时可直接重跑预览命令。
