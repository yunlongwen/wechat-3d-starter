# 《大秦收纳港》7 天首个可玩原型验收记录

- **验收日期**：2026-12-15
- **对应计划**：`docs/design/7-day-prototype-plan.md`
- **构建产物目录**（已由 `.gitignore` 忽略，保留原有 M1–M5 验收目录不动）：
  - Web 构建：`/root/workspace/game/artifacts/daqin-day7/web`（**2.8 MB**）
  - 微信小游戏（`wxgame`）构建：`/root/workspace/game/artifacts/daqin-day7/wechat`（**2.9 MB**，低于 4 MB 首包红线）

## 一、自动化测试结果

执行 `node --test tests/*.test.*`：
- **总计 36 项测试，36 通过 / 0 失败**。
- 涵盖：
  - `tests/cargo-grid.test.ts`（Slice 1–5：3D 占格、越界/重叠、Y 轴旋转、多层底面支撑、重货压易碎拦截、怕潮水线层扣分、3D 六邻域相邻羁绊）
  - `tests/balance-solver.test.ts`（Slice 6–7：解析横纵倾力矩、高层放大、安全/预警/危急三态、1 步纠偏与倾覆判定）
  - `tests/chapter1-data.test.ts`（Slice 8：第 1 章 8 种大秦货件、5 个递进关卡及 `chapter1.json` / `chapter1Data.ts` 严格同步校验）
  - `tests/boat-rig.test.ts`（Day 2：船体目标倾角映射、平滑插值、网格→船舱局部坐标、Low-Poly 秦风材质映射）
  - `tests/grid-picker.test.ts`（Day 3：合法落点枚举、±35° 视角限幅、切层透视透明度）
  - `tests/session-manager.test.ts`（Day 4–5：3 选 1 手牌 + 预告 + 临时码头 + 撤回 + 1 星鸣锣启航 + 3 个自愿激励点占位 + 软失败 30% 保底）
  - `tests/save-store.test.ts`（Day 6：跨端存档、最高星级/大秦珍宝图鉴、稳性/栈桥/军功倍率升级生效）
  - 仓库原有 10 项基线测试与资产/预览测试全部零回归通过。

## 二、构建与包体验收

- `layaair build web -p client -o artifacts/daqin-day7/web` → `result=Success`（2.8 MB）
- `layaair build wxgame -p client -o artifacts/daqin-day7/wechat` → `result=Success`（2.9 MB）

## 三、待真机/人工试玩复核的 4 个核心假设

1. **15 秒可读性**：首次进入无需长教程是否能立刻看懂装船、重心罗盘与鸣锣启航；
2. **3D 真实决策感**：第 4–5 关的“重货压舱 + 易碎盐罐 + 怕潮竹简 + L 型车架”是否形成清晰的三维排布思考；
3. **1–3 分钟推运气爽感**：达标 1 星后是否有动力继续多塞高价值器物冲三星；
4. **真机手感**：下一步可直接通过微信开发者工具或 `tools/wechat-preview.mjs` 扫码体验真机点击落位与船体倾斜手感。
