# WeChat 3D Starter

用 LayaAir 3.4.4 和 TypeScript 从同一个工程构建微信小游戏和 Web 版。在 Linux 上可通过命令行完成构建、浏览器回归和微信扫码预览。

示例中，拖动低多边形货箱可以移动它。点 **A** 和 **B** 加载两张远程贴图，点 **404** 模拟资源丢失，点 **Retry** 恢复上次选择，点 **Wood** 切回随包木纹。断网时仍可拖动。

## 快速开始

准备 Node.js 24、Python 3.11、Pillow 和 [LayaAir CLI](https://github.com/layabox/layaair-cli) 3.4.4。首次运行请在项目根目录执行下列命令。如 CLI 安装在其他位置，可将 `CLI` 设为其绝对路径。

```bash
set -e
npm ci --prefix tools
python3 -m venv .venv
.venv/bin/python -m pip install Pillow
.venv/bin/python tools/sample-wood.py
CLI="${CLI:-$HOME/.local/share/game-layaair/layaair}"
OUT="$PWD/artifacts/m5.0.2"
mkdir -p client/local "$OUT/web" "$OUT/wechat"
"$CLI" build web -p "$PWD/client" -o "$OUT/web"
"$CLI" build wxgame -p "$PWD/client" -o "$OUT/wechat"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$OUT/web"
```

在同一台机器上打开 `http://127.0.0.1:8080/`。需要在其他设备访问时，可以使用 SSH 端口转发。浏览器预览无需微信、云存储或图像模型凭据。

## 测试与真机预览

在另一个终端进入项目根目录，指定本机 Chromium 可执行文件。带 `--remote` 的检查会访问缤纷云的两张公开测试图和一个预期返回 404 的地址。离线检查可省略 `--remote`。

```bash
node --experimental-strip-types --test tests/*.test.*
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/path/to/chromium \
  npm run --prefix tools test:web -- "$PWD/artifacts/m5.0.2/web" --crate --wood --remote
```

微信预览需要自己的小游戏 AppID、代码上传私钥和出口 IP 白名单。私钥保存在工作区外，权限设为 `600`。设置 `WX_APPID` 和 `WX_PRIVATE_KEY_PATH` 后执行以下命令。预览工具会使用 Python 和 Pillow 检查二维码。

```bash
PATH="$PWD/.venv/bin:$PATH" node tools/wechat-preview.mjs --wood
```

二维码输出到 `artifacts/private/preview-m5-wood.png`，仅供有权限的测试者扫码。此操作不提审、不发布。

## M1–M5 阶段快照

| 目录 | 内容 |
| --- | --- |
| `client/` | 3D 场景、拖动逻辑、资源回退和原创 GLB 货箱 |
| `tools/` | Blender 建模、示例木纹生成、素材同步、浏览器回归和微信预览 |
| `tests/` | 游戏逻辑、构建资源、预览参数及可选会话工具测试 |
| `.agents/skills/` | 微信预览和缤纷云测试素材的操作说明 |
| `docs/` | [技术决策](docs/adr/0001-linux-wechat-3d.md)、[实施计划](docs/superpowers/plans/2026-12-14-wechat-3d.md)和[运行手册](docs/infrastructure.md) |

[M5 真机验收记录](docs/validation/m5-art.md)对应内部预览使用的 AI 木纹。公开版通过 `tools/sample-wood.py` 离线生成替代图，已有 `wood.jpg` 会保留。运行时无需 Blender 或方舟。第三方生图 Skill 的来源保留在 `skills-lock.json`，需要时单独安装。

远程示例使用公开测试桶。部署自己的素材时请同步修改 `client/src/RemoteTexture.ts`、`tools/assets-sync.mjs` 和 `tools/playwright-smoke.mjs` 中的地址，并配置微信合法域名。构建目录、预览码、密钥、原始生成图和本机缓存均不纳入版本控制。

`tools/context_guard.py` 是可选的本机会话维护工具，不参与游戏运行。相关测试需安装 `websockets` 16.1.1，执行 `python3 -m unittest discover -s tests -p 'test_context_guard.py'`。

## 许可

本项目的原创代码、文档和示例素材采用 [MIT 许可](LICENSE)。外部引擎、依赖和服务适用各自的许可与使用条款。
