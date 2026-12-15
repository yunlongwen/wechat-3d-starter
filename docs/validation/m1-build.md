# M1 验证记录：Linux 双端构建

日期：2026-12-14

主机：OpenCloudOS 9.4，x86_64，4 vCPU，无桌面会话；未发现可用 3D 加速设备

Node.js：v24.16.0 · npm：11.13.0 · LayaAir CLI：3.4.4 · 工程引擎：3.4.4

结论：**通过 CLI 构建层验收**，不代表小游戏已在微信运行时或手机上通过验证。

## 安装

官方 CLI 安装脚本由 `https://raw.githubusercontent.com/layabox/layaair-cli/refs/heads/master/install.sh` 获取，SHA-256：

```text
399809d83fa2cbdc6c9e79278151c111b8e8cafff4f263355090b676bbd9573f
```

安装脚本经检查后使用临时 HOME 执行，CLI 安装于 `$HOME/.local/share/game-layaair/`。候选版本 ZIP 经预检约 68 MB；该环境不能稳定访问 GitHub raw 的默认重定向路径，因此下载重试后从同一官方仓库的 `refs/heads/master/install.sh` 原始地址取得脚本。没有改变系统 Node.js、Shell 启动文件或项目依赖。

CLI 提供内置 `3D empty project` 模板。工程创建后，`client/client.laya` 声明版本 `3.4.4`。构建平台列表中 `web` 显示为 Web，`wxgame` 显示为 WeChat minigame。`wxgame` 是微信小游戏目标，不是普通微信小程序目标。

## 重现步骤

以下命令从仓库根目录运行。执行日志与构建物位于被 `.gitignore` 排除的 `artifacts/m1.47zvl1zT/` 下。

```bash
CLI="$HOME/.local/share/game-layaair/layaair"
"$CLI" create client -p "$PWD" -s -t '3D empty project'
"$CLI" build --list-platforms -p "$PWD/client"
for batch in first repeat; do
  OUT="$PWD/artifacts/m1.47zvl1zT/$batch"
  mkdir -p "$OUT/web" "$OUT/wechat"
  "$CLI" build web -p "$PWD/client" -o "$OUT/web"
  "$CLI" build wxgame -p "$PWD/client" -o "$OUT/wechat"
done
```

入口校验确认 `web/index.html` 非空、`wechat/game.js` 非空，且 `wechat/game.json` 可解析。空目录上的同一组校验按预期失败。

## 结果

| 批次 | Web 目录字节数 | Web 入口 | 微信目录字节数 | 微信入口与配置 |
|---|---:|---|---:|---|
| `first` | 2,644,326 | `artifacts/m1.47zvl1zT/first/web/index.html` | 2,724,585 | `artifacts/m1.47zvl1zT/first/wechat/game.js`，`game.json` 合法 JSON |
| `repeat` | 2,644,326 | `artifacts/m1.47zvl1zT/repeat/web/index.html` | 2,724,585 | `artifacts/m1.47zvl1zT/repeat/wechat/game.js`，`game.json` 合法 JSON |

两轮关键入口文件 SHA-256 完全一致，作为基础重复构建的核对，不承诺所有生成物在不同运行间完全确定：

| 文件 | SHA-256 |
|---|---|
| Web `index.html` | `1de81839142d48b0097c2986d2e997732e6386c4bdae5ba7821ad33631daeb4b` |
| 微信 `game.js` | `5ab73e82ca390fb0f6c674880478ada84df50980e9c06b89f2782408c818d41c` |
| 微信 `game.json` | `70c9c6133b1d2df9610525936f199680414875732bdfbd120b4e040652e88760` |

## 验收边界与下一步

- 已确认：在当前 Linux 主机上，LayaAir 3.4.4 CLI 可从内置 3D 空模板连续构建 Web 和微信小游戏产物。两轮结果均由 CLI 报告 `Build end, result=Success`，入口存在且微信 JSON 可解析。
- 尚未确认：小游戏在微信开发者工具或手机微信中的加载、交互、上传包体限制、运行时兼容、真机帧率和触控体验；尚未配置 `miniprogram-ci`、AppID、上传密钥或 IP 白名单。
- 当前构建目录大小是未压缩文件树统计，不等同微信上传包体大小。后续先加本地贴图和拖动立方体，再准备微信预览条件。
- 构建后主机约有 1.7 GiB available 内存和 15 GB 可用磁盘。后续把大型任务串行执行。
