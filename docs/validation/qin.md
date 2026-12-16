# QIN · 秦弩守关灰盒 v1

2026-12-16 · [设计定稿](../superpowers/specs/2026-12-16-qin-crossbow-design.md) · [实施计划](../superpowers/plans/2026-12-16-qin-crossbow.md)

## 灰盒 v1 内容

- 斜俯视长城关隘地图，中央烽火台（HP 条），关外敌军生成。
- 单指拖动走位（向上向关外、左右横移），自动射箭朝最近敌人，箭矢池 24 根直线弹道。
- 三波步兵潮（quick 模式 3/4/6，完整 8/14/18），第三波末出现小 Boss；敌人到达烽火台附近持续攻击。
- 烽火 HP 归零=「关破」失败，三波清完=「关隘守住」胜利，点击屏幕重试。
- 无升级三选一（v2）、无金币、无音效（复用 M7 管线的下轮接入），纯几何体灰盒。

复现：

```bash
node tools/qin/build.mjs
node tools/playwright-smoke.mjs artifacts/qin/web --qin
```

微信预览：`node tools/wechat-preview.mjs --qin`，私有码 `artifacts/private/preview-qin.png`。

## 本机结果

- 双端构建成功；Playwright 回归一次通过：初始位置断言、向上拖动位移、敌人出现、自动射箭、胜利横幅「关隘守住！」（quick 模式完整单局约 35 秒）。
- 截图 `artifacts/qin/web/screenshots/01-start.png`、`02-move.png`、`03-battle.png`、`04-win.png`。
- 真机待验：拖动跟手度、自动射箭手感、敌人潮压迫感、失败后是否想再来一局。

## 灰盒 v1.1 · 手感修正

按真机反馈修正四点：

1. 走位改为绝对映射（手指相对按下点的位移直接对应世界位移，映射比例与移动速度提升），不再累积漂移。
2. 弩模型挂在玩家身上并始终朝向最近敌人，箭从弩口射出、飞行时自旋，来源与弹道可辨认。
3. 命中反馈：敌人闪白 0.15 秒、金色火花、撞击音效（复用 `m7/land.wav`）、微信轻震动。
4. 敌人改为三方向涌来：正面（55%）与左右两翼（各 22.5%），需要选择拦截方向。

回归通过（拖动位移加大、胜利仍达成），预览码已刷新。真机再验：跟手度、打击感、左右来袭的走位决策是否成立。

## 灰盒 v2 · 升级构筑与敌人谱系

2026-12-16。按真机反馈「有提升，继续」进入 v2，实现设计定稿的局内构筑循环。

### 新增内容

- 升级三选一：击杀积累触发（每 4 杀一次），6 种升级随机三选一——箭种（穿透箭=链式贯穿下一目标 / 散射=一次三箭 / 爆裂箭=命中溅射 2.2 半径）与特性（疾射=攻速 +25% / 连弩=弹数 +1 / 会心=暴击 +25%）。选择时战斗暂停。
- 敌人谱系：步兵（慢/厚）→ 第 2 波加入骑兵（快/脆，蓝色）→ 第 3 波加入巨狼（快/灵活，灰色）+ 波末小 Boss（厚/慢，大红色）。波次内固定编成保证每局三类敌人与 Boss 必现。
- 局内金币：击杀掉落（步兵 1 / 骑兵 2 / 巨狼 2 / Boss 25），右上角显示，为外循环留接口。
- 种子生成：`?seed=N` 固定随机流（mulberry32），同种子整局可复现，供回归与平衡测试。

### 手感修正（v2 内联）

- 穿透箭原为直线贯穿，实测敌人不成线、极少二次命中；改为命中后自动锁定下一个敌人继续贯穿（链式穿透），机制可感知。
- 爆裂箭溅射半径 1.7 → 2.2，使群体命中更常见。

### 回归与复现

```bash
node tools/qin/build.mjs
node tools/playwright-smoke.mjs artifacts/qin/web --qin   # 自动注入 ?quick=1&seed=42
```

断言覆盖：初始状态（seed 解析、金币 0、无面板）、绝对映射拖动、金币累积、第 2 波骑兵、升级三选一弹出与点击生效、穿透/散射/爆裂效果计数、第 3 波巨狼与 Boss（`bossSpawned` 一次性标志，不受存活时间影响）、胜利横幅、种子可复现（同 seed 重载随机流一致、异 seed 不同）。连续两轮全绿，quick 模式整局约 35–40 秒。

### 真机待验

- 升级面板弹出节奏（4 杀一次是否过快）、三选一读图成本。
- 穿透链式贯穿 / 爆裂溅射 / 连弩多箭的打击感与画面负担。
- 骑兵与巨狼的速度差是否带来新的拦截决策。

## 美术 v3 · 卡通低多边形落地

2026-12-16。用户反馈「还是 demo 的球，不是卡通低多边形画面」，本轮把灰盒占位几何体全部替换为真实低多边形模型，并修复镜头与两处 UI 渲染缺陷。

### 建模（Blender bpy → GLB → LayaAir 自动导入）

`tools/qin/build-models.py` 使用 `$HOME/.local/share/game-blender/venv` 的 Blender 4.5.17 生成 12 个原创低多边形 GLB（`tools/qin/assets/`，平面着色、按材质合并、sRGB 转线性配色）：

- 角色：`player`（秦弩手：铁甲/红袍/铜冠）、`crossbow`（秦弩：弩臂+弦+弩矢）
- 敌人：`infantry`（六国步兵：矛+盾+盔）、`cavalry`（骑兵：战马+骑手+长枪）、`wolf`（巨狼：灰毛+红眼+獠牙）、`boss`（六国大将：重甲+双角盔+战钺+披风）
- 场景：`beacon`（烽火台：阶梯石座+铜火盆）、`tower`（箭楼：石台+木廊+攒尖顶）、`rampart`（长城垛口 4 单位段）、`banner`（秦旗：黑旗+铜纹+红边）、`mountain`（远山）、`arrow`（弩矢）

`tools/qin/build.mjs` 把 GLB 复制进临时工程 `assets/resources/`，LayaAir CLI 构建时自动导入为 `resources/<name>@0.lh`（Web 与微信产物一致）；`Main.ts` 运行时用 `Laya.loader.load("resources/<name>@0.lh", HIERARCHY)` 取 Prefab 实例化，加载失败时保留灰盒几何体兜底。

### 场景与镜头修正

- 修复镜头反向 bug：原相机在 z=-9 朝 -Z 看，玩家（z=-3）与烽火台（z=0）实际在相机身后，画面只看到空地与远景球。现相机 `(0,12,7)` 俯角 38.7°，正对关外：底部烽火台、中部石台/玩家、箭楼与垛口、土路战场、远山完整入画。
- 竖屏布局重排：石质关隘平台（顶面 y=0）、中央烽火台、关门两侧箭楼（±4.7,-10）、前置垛口墙、左右与后侧垛口、四角秦旗（轻微摆动动画）、远山 7 座、木箱道具、土路连接关门与战场。
- 敌人刷怪点拉近至 z=-24 / 侧翼 ±9（z=-16..-22），箭矢射程 1.0s，交战发生在画面中段；模型就绪前不刷怪（避免首帧兜底球）。
- 玩家模型放大 1.2×、烽火台 0.8×，敌人类型缩放 1.0–1.15。

### 顺手修复

- 升级卡片隐藏只改了标记未改精灵（`card.sprite.visible`），导致点选后卡片残留——统一 `hideCards()`。
- Laya 3 `Text.bgColor` 会导致文字不渲染（提示条与胜利横幅消失）——改为独立背景 Sprite。
- 胜利/失败时隐藏升级面板并把结果横幅提到最上层。

### 验证

```bash
"$HOME/.local/share/game-blender/venv/bin/python" tools/qin/build-models.py
node tools/qin/build.mjs
node tools/playwright-smoke.mjs artifacts/qin/web --qin
```

回归新增断言：12 个模型全部加载成功（`models.player/crossbow/infantry/cavalry/wolf/boss/beacon/tower/rampart/banner/mountain/arrow === true`）、胜利横幅 `ResultText.visible === true`；原有走位/金币/骑兵/升级/穿透/巨狼/Boss/种子复现断言全部通过。截图 `artifacts/qin/web/screenshots/01-start.png`、`03-battle.png`、`04-upgrade.png`、`05-after-upgrade.png`、`06-win.png` 已更新（无头环境缺中文字体显示方框，真机字体正常）。

### 待真机确认

- 低多边形模型观感、配色与体积比例；箭矢/敌人朝向是否正确。
- 微信小游戏端加载 12 个 GLB 的耗时与帧率。
