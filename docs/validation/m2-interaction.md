# M2 · 本地 3D 交互验收

2026-12-14 · `artifacts/m2.0.4/` · Web 交互及双端构建通过。微信真机运行、触控手感和前后台恢复待 M3 实测。

## 验收结果

LayaAir 3.4.4 在本机分别构建 `web` 和 `wxgame`。Web 入口 `web/index.html`、微信入口 `wechat/game.js` 均非空，`wechat/game.json` 可解析，方向为 `portrait`。两端的 `js/bundle.js` 和 `resources/checkerboard.png` 分别具有相同的 SHA-256。

Node.js 24.16.0 运行 7 项测试全部通过，覆盖场景启动脚本关联、水平和纵向移动、边界限位、其他指针的移动和按下、松手停止。

Playwright 1.66.0 驱动 Chromium 158.0.8127.0，通过 SwiftShader 渲染 WebGL。测试服务仅监听 `127.0.0.1` 随机端口。等待场景和玩家节点就绪、启动遮罩移除后再发送输入。未捕获页面异常或控制台错误。

| 输入 | 世界坐标 `(x, z)` | 结果 |
|---|---|---|
| 横屏 1000×750，鼠标从 `(250, 250)` 拖至 `(350, 300)` | `(0, 0)` → `(1.5, 0.75)` | 棋盘格方块向右下移动 |
| 松手后鼠标移至 `(500, 400)`，再等 100 ms | `(1.5, 0.75)` | 坐标保持不变 |
| 竖屏 390×844，模拟单指向左上拖动并发送 `touchcancel` | `(-0.09, -0.045)` | 取消前后坐标相同 |
| 用新触点向右下拖动并发送 `touchend` | `(0.705, 0.36)` | 新触点可接管移动 |

已查看 `artifacts/m2.0.4/web/screenshots/` 下的 `before.png`、`after.png` 和 `portrait.png`。三张截图都能辨认地面与方块上的棋盘格。竖屏输入由浏览器合成 `TouchEvent`，覆盖画布到游戏逻辑的事件处理。手机微信仍需独立验收。

## 复跑

在项目根目录使用已安装的 LayaAir CLI、工具依赖和 Chromium。若 `/tmp/chromium` 已清理，将环境变量改为可用的 Chromium 可执行文件路径。以下构建写入新目录，保留原始截图。

```bash
set -euo pipefail
node --experimental-strip-types --test tests/drag-movement.test.ts tests/scene-startup.test.mjs
CLI="$HOME/.local/share/game-layaair/layaair"
OUT=$(mktemp -d "$PWD/artifacts/m2.XXXXXXXX")
mkdir -p "$OUT/web" "$OUT/wechat"
"$CLI" build web -p "$PWD/client" -o "$OUT/web"
"$CLI" build wxgame -p "$PWD/client" -o "$OUT/wechat"
test -s "$OUT/wechat/game.js"
node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$OUT/wechat/game.json"
cmp "$OUT/web/js/bundle.js" "$OUT/wechat/js/bundle.js"
cmp "$OUT/web/resources/checkerboard.png" "$OUT/wechat/resources/checkerboard.png"
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium npm run --prefix tools test:web -- "$OUT/web"
```
