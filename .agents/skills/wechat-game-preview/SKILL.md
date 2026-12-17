---
name: wechat-game-preview
description: Use when this project's WeChat mini game needs a private preview QR code, a phone retest, or a refresh of an expired preview. 微信小游戏扫码预览、真机复测。
---

# 微信小游戏预览

从项目根目录运行。仅用 `ci.preview`，不上传版本、不提审、不发布。先确认需要复测的构建，避免把默认 M3 预览当成最新版本。

| 版本 | 构建目录 | 预览参数 | `artifacts/private/` 下的输出 |
|---|---|---|---|
| QIN 秦弩守关 | `artifacts/qin` | `--qin` | `preview-qin.png` |
| M7 跃浪信使 | `artifacts/m7` | `--m7` | `preview-m7.png` |
| M6 海上跳桥 | `artifacts/m6` | `--m6` | `preview-m6.png` |
| M5 木纹货箱 | `artifacts/m5.0.2` | `--wood` | `preview-m5-wood.png` |
| M5 初版货箱 | `artifacts/m5.0.1` | `--crate` | `preview-m5.png` |
| M4 远程贴图 | `artifacts/m4.0.2` | `--remote` | `preview-m4.png` |
| M3 本地交互 | `artifacts/m2.0.4` | 留空 | `preview.png` |

1. M6 单独运行 `npm run --prefix tools m6`，通过后直接进入第 2 步，用 `--m6` 替换示例参数。对 M5 木纹货箱运行以下检查。旧版按对应目录调整，初版货箱去掉 `--wood`，M4 只留 `--remote`，M3 去掉所有开关。若缺产物，参照 `docs/validation/m5-art.md` 构建当前版本，保留历史版本。

```bash
OUT="$PWD/artifacts/m5.0.2"
cmp "$OUT/web/js/bundle.js" "$OUT/wechat/js/bundle.js" && diff -qr "$OUT/web/resources" "$OUT/wechat/resources"
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$HOME/.local/share/game-chromium/chromium" npm run --prefix tools test:web -- "$OUT/web" --remote --crate --wood
```

2. 检查通过后，使用环境变量 `WX_APPID` 和 `WX_PRIVATE_KEY_PATH`。本机私钥路径为 `$HOME/.config/game-wechat/private.${WX_APPID}.key`，权限 `600`。不输出文件内容。预览命令只接收表中单个参数。

```bash
node tools/wechat-preview.mjs --wood
```

3. 确认命令成功并报告对应 PNG 路径。白名单错误时核对服务器实际出口 IP。二维码仅供有权限的测试者使用，不上传至素材桶。真机通过以用户反馈为准。
