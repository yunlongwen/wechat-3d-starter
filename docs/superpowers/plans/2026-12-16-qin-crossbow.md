# 秦弩守关灰盒实施计划

[设计定稿](../specs/2026-12-16-qin-crossbow-design.md) · [设计讨论草稿](../specs/2026-12-16-game-design-draft.md)

1. 建 `tools/qin/` 临时工程骨架（复用 `client/` 启动场景与 M7 构建模式），纯几何体灰盒，不依赖 Blender 模型。
2. 灰盒 v1（本轮）：斜俯视相机 + 关隘地图 + 烽火台 HP；单指拖动走位；自动射箭（最近敌人，直线箭矢池）；步兵波次向烽火台推进；三波后胜利、烽火灭则失败；重试。
3. 更新 `wechat-preview.mjs`（`--qin`）、`playwright-smoke.mjs`、`tools/package.json`、预览技能表。
4. 构建双端，写 Playwright 回归（拖动、射箭、波次、胜利横幅），生成 `preview-qin.png`，文档落盘。
5. 下一轮：升级三选一、骑兵/巨狼/Boss、金币，再进入手感打磨与 Blender 建模。

## 灰盒 v2（已完成）

升级三选一（箭种×3 + 特性×3）、骑兵/巨狼/Boss、局内金币、种子生成，已交付并回归全绿，记录见 [验证文档](../validation/qin.md)。下一轮：手感打磨（击退/命中反馈/面板节奏）+ Blender 秦弩手与敌人建模，随后微信真机盲测「想再来一局」验收。
