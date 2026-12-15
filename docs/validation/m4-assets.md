# M4 · 缤纷云远程贴图

2026-12-14 · 构建 `artifacts/m4.0.2/`。双端构建、Web 交互与公开下载通过。用户确认微信真机整体验收符合预期。

## 素材与同步

桶为 `wechat-game`，区域为 `cn-east-1`，S3 端点为 `https://s3.bitiful.net`。本次只在 `dev/probe/` 写入两张 128 × 128 PNG。开发目录由对象前缀形成，未改桶权限。客户端从 `https://wechat-game.s3.bitiful.net/dev/probe/<sha256>.png` 读取。

| 版本 | 图案 | 字节数 | SHA-256 |
|---|---|---:|---|
| A | 橙黄斜纹 | 3094 | `441b545b74aab8426acc49bd3995bd72ff26417d5167828d72e1895fd907cf1b` |
| B | 蓝底青色圆点 | 1320 | `421cdd6997312dcbac066d51806315fcc50dea9ac5b76cb800faf4b1927cb353` |

先列清单，首次同步新增 2 张，第二次新增 0 张。两次签名回读和独立的匿名 HTTPS 下载都通过 SHA-256 校验。写入凭据仅在同步进程中临时提供。上传工具检测到同名不同内容时退出，创建时发送 `If-None-Match: *`。

## 本机结果

Web 和微信小游戏的 `js/bundle.js` 相同。Web 首次加载 A 成功，模拟断网选择未缓存的 B 后自动切换本地棋盘格，仍可拖动。重新联网后点 Retry 显示 B，再点 A 回滚。点 404 请求 `missing.png` 返回 HTTP 404，恢复本地棋盘格。点 Retry 重新显示 A。两次有效下载均返回 HTTP 200。同一页面回滚 A 使用缓存。

初版中 LayaAir 缓存了离线请求的空结果。当前版本在失败后再次请求同一地址时跳过引擎缓存。截图见 `artifacts/m4.0.2/web/screenshots/` 下的 `remote-b.png`、`rollback-a.png` 和 `fallback.png`。

## 微信真机检查

北京时间 20:48 生成 `artifacts/private/preview-m4.png`，PNG 为 470 × 470，预览压缩包 2,372,464 字节。仅执行微信预览。微信后台合法域名尚未独立核对。

用户反馈“验证后，符合预期”。按整体验收记录，未收到逐步日志、机型和微信版本。手机冷启动和再次进入的实际下载次数、缓存命中情况未知。

| 操作 | 复测预期 |
|---|---|
| 首次扫码进入 | 出现 A 橙黄斜纹，可拖动 |
| 首次加载 B 前断网，点 B | 未缓存时显示 LOCAL 棋盘格，仍可拖动 |
| 联网点 Retry，再点 A | 显示 B 蓝底圆点，再回滚 A |
| 点 404，再点 Retry | LOCAL 棋盘格，随后恢复 A |
| 退出再进入 | A 正常显示，记录是否观察到再次下载 |

若 B 已有缓存，断网仍可能显示 B。此时记录为缓存命中，另用 404 检查回退。若首次联网也一直显示 LOCAL，核对微信后台下载合法域名 `https://wechat-game.s3.bitiful.net` 和真机报错。

## 复跑

```bash
node tools/assets-sync.mjs
node tools/assets-sync.mjs --verify
node --experimental-strip-types --test tests/*.test.*
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium npm run --prefix tools test:web -- --remote
```

写入时由服务器安全注入 `BITIFUL_ACCESS_KEY_ID` 和 `BITIFUL_SECRET_ACCESS_KEY`，执行 `node tools/assets-sync.mjs --apply`。重新生成微信预览码时沿用 M3 的 `WX_APPID` 和 `WX_PRIVATE_KEY_PATH`，执行 `node tools/wechat-preview.mjs --remote`。
