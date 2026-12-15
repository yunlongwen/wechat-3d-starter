import type { SaveStore, UpgradeKind } from "../core/SaveStore";
import type { SessionResult } from "../core/SessionManager";
import { CHAPTER1_DATA } from "../data/chapter1Data";
import { CIVILIZATION_MILESTONES, DAQIN_RELIC_LORE } from "../data/relicLore";
import { makeUiButton } from "./HudPanel";

export class GameModals {
  private readonly layer: Laya.Sprite;
  active: "none" | "result" | "capsize" | "port" | "relics" = "none";

  constructor(parent: Laya.Sprite) {
    this.layer = new Laya.Sprite();
    this.layer.name = "GameModalsLayer";
    parent.addChild(this.layer);
  }

  close(): void {
    this.active = "none";
    this.layer.removeChildren();
  }

  private createCard(title: string, height: number): { card: Laya.Sprite; w: number } {
    const W = Math.max(300, Laya.stage.width);
    const H = Math.max(560, Laya.stage.height);
    this.layer.removeChildren();

    const mask = new Laya.Sprite();
    mask.size(W, H);
    mask.graphics.drawRect(0, 0, W, H, "rgba(0,0,0,0.72)");
    mask.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => e.stopPropagation());
    mask.on(Laya.Event.MOUSE_UP, this, (e: Laya.Event) => e.stopPropagation());
    this.layer.addChild(mask);

    const cardW = W - 32;
    const card = new Laya.Sprite();
    card.pos(16, Math.max(58, Math.round((H - height) / 2)));
    card.size(cardW, height);
    card.graphics.drawRect(0, 0, cardW, height, "#1e1815", "#d4af37", 2);
    this.layer.addChild(card);

    const hdr = new Laya.Text();
    hdr.text = title;
    hdr.pos(12, 12);
    hdr.size(cardW - 24, 28);
    hdr.align = "center";
    hdr.valign = "middle";
    hdr.fontSize = 16;
    hdr.bold = true;
    hdr.color = "#f2c94c";
    card.addChild(hdr);

    return { card, w: cardW };
  }

  openResult(
    previewRes: SessionResult,
    handlers: { onDoubleAd: () => void; onNextLevel: () => void; onGoPort: () => void }
  ): void {
    this.active = "result";
    const { card, w } = this.createCard("鸣锣启航 · 军需大捷结算", 316);
    const starsStr = "★".repeat(previewRes.stars) + "☆".repeat(3 - previewRes.stars);

    const body = new Laya.Text();
    body.pos(16, 48);
    body.size(w - 32, 134);
    body.fontSize = 13;
    body.wordWrap = true;
    body.leading = 6;
    body.color = "#f6ead4";
    body.text = [
      `通关评价：${starsStr}（${previewRes.stars}星）`,
      `基础军功：+${previewRes.score.baseTotal}`,
      `羁绊加成：+${previewRes.score.synergyBonus}${previewRes.score.triggeredSynergies.length ? ` (${previewRes.score.triggeredSynergies.join("、")})` : ""}`,
      `受潮折损：-${previewRes.score.moisturePenalty}`,
      `本次实得军功 & 半两钱：+${previewRes.earnedMerit}`,
    ].join("\n");
    card.addChild(body);

    const btnW = w - 32;
    card.addChild(
      makeUiButton(this, `看激励双倍军功 (+${previewRes.earnedMerit * 2})`, 16, 194, btnW, 42, "#b86b1b", handlers.onDoubleAd, 13)
    );
    const halfW = Math.floor((btnW - 8) / 2);
    card.addChild(makeUiButton(this, "前往下一关", 16, 248, halfW, 44, "#1f6f4a", handlers.onNextLevel, 13));
    card.addChild(makeUiButton(this, "返回咸阳港", 16 + halfW + 8, 248, halfW, 44, "#7c3422", handlers.onGoPort, 13));
  }

  openCapsize(handlers: { onRescueAd: () => void; onUndo: () => void; onFallbackRestart: () => void }): void {
    this.active = "capsize";
    const { card, w } = this.createCard("漕船倾覆 · 紧急救场", 264);
    const body = new Laya.Text();
    body.pos(16, 50);
    body.size(w - 32, 56);
    body.fontSize = 13;
    body.wordWrap = true;
    body.color = "#f6ead4";
    body.text = "船体重心连续超限发生倾覆！可撤回上步、使用激励整备重排（卸下最近2件），或带走30%保底军功重整。";
    card.addChild(body);

    const btnW = w - 32;
    card.addChild(
      makeUiButton(this, "整备重排(激励占位 · 卸下最近2件)", 16, 114, btnW, 42, "#b86b1b", handlers.onRescueAd, 12)
    );
    const halfW = Math.floor((btnW - 8) / 2);
    card.addChild(makeUiButton(this, "撤回上步", 16, 168, halfW, 44, "#31546b", handlers.onUndo, 13));
    card.addChild(makeUiButton(this, "30%保底重开", 16 + halfW + 8, 168, halfW, 44, "#7c3422", handlers.onFallbackRestart, 12));
  }

  openPort(
    store: SaveStore,
    currentLevelIndex: number,
    handlers: {
      onUpgrade: (kind: UpgradeKind) => void;
      onSelectLevel: (idx: number) => void;
      onOpenRelics: () => void;
      onClose: () => void;
    }
  ): void {
    this.active = "port";
    const save = store.getData();
    const mods = store.getEffectiveModifiers();
    const { card, w } = this.createCard("咸阳港口 · 船坞与大秦版图", 472);

    const summary = new Laya.Text();
    summary.pos(14, 44);
    summary.size(w - 28, 34);
    summary.fontSize = 11;
    summary.wordWrap = true;
    summary.color = "#e8d6b3";
    summary.text = `半两钱：${save.coins} | 累计军功：${save.merit} | 军功总倍率：${Math.round(mods.meritMultiplier * 100)}%`;
    card.addChild(summary);

    const upgs: Array<{ kind: UpgradeKind; label: string }> = [
      { kind: "stability", label: `船体稳性 Lv.${save.upgrades.stability} (+15%抗倾)` },
      { kind: "dock", label: `临时栈桥 Lv.${save.upgrades.dock} (+1暂存格)` },
      { kind: "merit", label: `军功加成 Lv.${save.upgrades.merit} (+10%收益)` },
    ];
    upgs.forEach((u, idx) => {
      const cost = store.getUpgradeCost(u.kind);
      const text = cost === null ? `${u.label} [满级]` : `${u.label} · ${cost}钱`;
      const canBuy = cost !== null && save.coins >= cost;
      card.addChild(
        makeUiButton(this, text, 14, 82 + idx * 40, w - 28, 34, canBuy ? "#1f6f4a" : "#3a332e", () => handlers.onUpgrade(u.kind), 12)
      );
    });

    // Daqin Relic Catalog entry button
    card.addChild(
      makeUiButton(
        this,
        `万邦珍宝图鉴 (${save.unlockedRelics.length}/${DAQIN_RELIC_LORE.length} 已点亮 · 每件永久+2%军功) ›`,
        14,
        206,
        w - 28,
        36,
        "#6d4f1d",
        handlers.onOpenRelics,
        11
      )
    );

    // Civilization progress preview (Ch1 -> Ch12 -> Beyond)
    const civTxt = new Laya.Text();
    civTxt.pos(14, 248);
    civTxt.size(w - 28, 66);
    civTxt.fontSize = 10;
    civTxt.wordWrap = true;
    civTxt.leading = 4;
    civTxt.color = "#cbb893";
    civTxt.text =
      "大秦文明演进路线：\n" +
      CIVILIZATION_MILESTONES.map((m) => `· ${m.chapter} ${m.title} [${m.status}]`).join("\n");
    card.addChild(civTxt);

    // Level selector 1-1 .. 1-5
    const gap = 6;
    const lvW = Math.floor((w - 28 - gap * 4) / 5);
    CHAPTER1_DATA.levels.forEach((lv, idx) => {
      const st = save.levelStars[lv.id] ?? 0;
      const starMark = st > 0 ? "★".repeat(st) : "未通";
      card.addChild(
        makeUiButton(
          this,
          `1-${idx + 1}\n${starMark}`,
          14 + idx * (lvW + gap),
          342,
          lvW,
          52,
          idx === currentLevelIndex ? "#8a4b24" : "#3a2e25",
          () => handlers.onSelectLevel(idx),
          11
        )
      );
    });

    card.addChild(makeUiButton(this, "返回装船", 14, 412, w - 28, 42, "#7c3422", handlers.onClose, 14));
  }

  openRelics(store: SaveStore, onBackToPort: () => void): void {
    this.active = "relics";
    const unlocked = new Set(store.getData().unlockedRelics);
    const { card, w } = this.createCard(`大秦珍宝图鉴 (${unlocked.size}/${DAQIN_RELIC_LORE.length})`, 480);

    let y = 46;
    for (const entry of DAQIN_RELIC_LORE) {
      const owned = unlocked.has(entry.id);
      const row = new Laya.Text();
      row.pos(14, y);
      row.size(w - 28, 42);
      row.fontSize = 10;
      row.wordWrap = true;
      row.valign = "middle";
      row.padding = [2, 6, 2, 6];
      row.color = owned ? "#fff5d6" : "#8e857a";
      row.bgColor = owned ? "#3b2c1a" : "#262220";
      row.text = owned
        ? `★ ${entry.name} [${entry.eraTag}] (+2%军功)\n${entry.lore}`
        : `☆ ${entry.name} [${entry.eraTag}] — 运抵此物即可点亮图鉴`;
      card.addChild(row);
      y += 46;
    }

    card.addChild(makeUiButton(this, "返回咸阳港", 14, 424, w - 28, 40, "#7c3422", onBackToPort, 13));
  }
}
