import type { SaveData } from "../core/SaveStore";
import type { SessionSnapshot } from "../core/SessionManager";
import type { LevelConfig } from "../data/chapter1Data";
import { getCargoVisualSpec } from "../scene/CargoMeshFactory";

export interface HudCallbacks {
  onSelectHand: (index: number) => void;
  onRotate: () => void;
  onConfirmPlace: () => void;
  onCycleLayer: () => void;
  onUndo: () => void;
  onToggleDock: () => void;
  onExtraDockAd: () => void;
  onDepart: () => void;
  onOpenPort: () => void;
  onToggleMute: () => void;
}

export function makeUiButton(
  owner: unknown,
  label: string,
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  onClick: () => void,
  fontSize = 12
): Laya.Text {
  const btn = new Laya.Text();
  btn.text = label;
  btn.pos(x, y);
  btn.size(w, h);
  btn.align = "center";
  btn.valign = "middle";
  btn.fontSize = fontSize;
  btn.bold = true;
  btn.wordWrap = true;
  btn.color = "#f6ead4";
  btn.bgColor = bg;
  btn.on(Laya.Event.MOUSE_DOWN, owner, (e: Laya.Event) => e.stopPropagation());
  btn.on(Laya.Event.MOUSE_UP, owner, (e: Laya.Event) => e.stopPropagation());
  btn.on(Laya.Event.CLICK, owner, (e: Laya.Event) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

export class HudPanel {
  readonly root: Laya.Sprite;
  private readonly callbacks: HudCallbacks;

  private starBarCanvas!: Laya.Sprite;
  private compassCanvas!: Laya.Sprite;
  private titleText!: Laya.Text;
  private coinsText!: Laya.Text;
  private muteBtn!: Laya.Text;
  private starLabelText!: Laya.Text;
  private toastText!: Laya.Text;
  private handButtons: Laya.Text[] = [];
  private previewBadgeText!: Laya.Text;
  private dockButton!: Laya.Text;
  private extraDockAdBtn!: Laya.Text;
  private layerButton!: Laya.Text;
  private departButton!: Laya.Text;
  private placeButton!: Laya.Text;

  constructor(parent: Laya.Sprite, callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.root = new Laya.Sprite();
    this.root.name = "DaqinHudPanel";
    parent.addChild(this.root);
    this.rebuildLayout();
  }

  private resolveTopSafeY(stageW: number): number {
    let topSafeY = 48;
    const g = globalThis as any;
    if (typeof g.wx !== "undefined" && typeof g.wx.getMenuButtonBoundingClientRect === "function") {
      try {
        const rect = g.wx.getMenuButtonBoundingClientRect();
        const sys = typeof g.wx.getSystemInfoSync === "function" ? g.wx.getSystemInfoSync() : null;
        const screenW = sys?.windowWidth || 390;
        if (rect && typeof rect.bottom === "number") {
          topSafeY = Math.max(48, Math.round((rect.bottom * stageW) / screenW) + 8);
        }
      } catch {
        topSafeY = 88;
      }
    }
    return topSafeY;
  }

  rebuildLayout(): void {
    this.root.removeChildren();
    const W = Math.max(300, Laya.stage.width);
    const H = Math.max(560, Laya.stage.height);
    const pad = 10;
    const innerW = W - pad * 2;
    const topSafeY = this.resolveTopSafeY(W);

    // Top bar: Title + Coins + Mute + Port button (all safely below WeChat capsule)
    const portBtnW = 58;
    const muteBtnW = 34;
    const coinsW = 78;
    const titleW = innerW - portBtnW - muteBtnW - coinsW - 18;

    this.titleText = new Laya.Text();
    this.titleText.pos(pad, topSafeY);
    this.titleText.size(titleW, 30);
    this.titleText.fontSize = 13;
    this.titleText.bold = true;
    this.titleText.valign = "middle";
    this.titleText.color = "#f6ead4";
    this.titleText.bgColor = "#1f1a16";
    this.titleText.padding = [0, 6, 0, 6];
    this.root.addChild(this.titleText);

    this.coinsText = new Laya.Text();
    this.coinsText.pos(pad + titleW + 6, topSafeY);
    this.coinsText.size(coinsW, 30);
    this.coinsText.fontSize = 12;
    this.coinsText.bold = true;
    this.coinsText.align = "center";
    this.coinsText.valign = "middle";
    this.coinsText.color = "#f2c94c";
    this.coinsText.bgColor = "#2a2219";
    this.root.addChild(this.coinsText);

    this.muteBtn = makeUiButton(
      this,
      "音",
      pad + titleW + coinsW + 12,
      topSafeY,
      muteBtnW,
      30,
      "#362e29",
      () => this.callbacks.onToggleMute(),
      12
    );
    this.root.addChild(this.muteBtn);

    this.root.addChild(
      makeUiButton(
        this,
        "咸阳港",
        pad + titleW + coinsW + muteBtnW + 18,
        topSafeY,
        portBtnW,
        30,
        "#7c3422",
        () => this.callbacks.onOpenPort(),
        12
      )
    );

    // Stepped 1/2/3 Star Progress Bar + Visual 2D Balance Compass
    const barY = topSafeY + 36;
    const barW = innerW - 84;
    this.starBarCanvas = new Laya.Sprite();
    this.starBarCanvas.pos(pad, barY);
    this.root.addChild(this.starBarCanvas);

    this.starLabelText = new Laya.Text();
    this.starLabelText.pos(pad, barY + 18);
    this.starLabelText.size(barW, 18);
    this.starLabelText.fontSize = 11;
    this.starLabelText.color = "#e8d6b3";
    this.root.addChild(this.starLabelText);

    this.compassCanvas = new Laya.Sprite();
    this.compassCanvas.pos(W - pad - 74, barY);
    this.root.addChild(this.compassCanvas);

    // Wrapped feedback / tutorial banner
    this.toastText = new Laya.Text();
    this.toastText.pos(pad, barY + 40);
    this.toastText.size(barW, 36);
    this.toastText.fontSize = 11;
    this.toastText.wordWrap = true;
    this.toastText.valign = "middle";
    this.toastText.color = "#fff7e6";
    this.toastText.bgColor = "#3d231c";
    this.toastText.padding = [3, 6, 3, 6];
    this.root.addChild(this.toastText);

    // Bottom Responsive Deck
    const bottomH = 166;
    const bottomY = H - bottomH - 12;
    const gap = 6;

    const previewW = 54;
    const cardW = Math.floor((innerW - previewW - gap * 3) / 3);
    this.handButtons = [];
    for (let i = 0; i < 3; i++) {
      const btn = makeUiButton(
        this,
        `货${i + 1}`,
        pad + i * (cardW + gap),
        bottomY,
        cardW,
        52,
        "#3a2e25",
        () => this.callbacks.onSelectHand(i),
        11
      );
      this.handButtons.push(btn);
      this.root.addChild(btn);
    }

    this.previewBadgeText = new Laya.Text();
    this.previewBadgeText.pos(pad + 3 * (cardW + gap), bottomY);
    this.previewBadgeText.size(previewW, 52);
    this.previewBadgeText.align = "center";
    this.previewBadgeText.valign = "middle";
    this.previewBadgeText.wordWrap = true;
    this.previewBadgeText.fontSize = 10;
    this.previewBadgeText.color = "#d6c5a5";
    this.previewBadgeText.bgColor = "#241f1c";
    this.root.addChild(this.previewBadgeText);

    const row2Y = bottomY + 58;
    const btn4W = Math.floor((innerW - gap * 3) / 4);
    this.root.addChild(
      makeUiButton(this, "旋转90°", pad, row2Y, btn4W, 44, "#6e3b23", () => this.callbacks.onRotate(), 12)
    );
    this.placeButton = makeUiButton(
      this,
      "装船落位",
      pad + (btn4W + gap),
      row2Y,
      btn4W,
      44,
      "#1f6f4a",
      () => this.callbacks.onConfirmPlace(),
      12
    );
    this.root.addChild(this.placeButton);
    this.layerButton = makeUiButton(
      this,
      "全层视图",
      pad + 2 * (btn4W + gap),
      row2Y,
      btn4W,
      44,
      "#4a4458",
      () => this.callbacks.onCycleLayer(),
      12
    );
    this.root.addChild(this.layerButton);
    this.root.addChild(
      makeUiButton(this, "撤回", pad + 3 * (btn4W + gap), row2Y, btn4W, 44, "#523a3a", () => this.callbacks.onUndo(), 12)
    );

    const row3Y = row2Y + 50;
    const dockW = Math.floor(innerW * 0.30);
    const adW = Math.floor(innerW * 0.30);
    const depW = innerW - dockW - adW - gap * 2;
    this.dockButton = makeUiButton(this, "暂存码头", pad, row3Y, dockW, 46, "#5c4a2e", () => this.callbacks.onToggleDock(), 12);
    this.root.addChild(this.dockButton);
    this.extraDockAdBtn = makeUiButton(this, "+浮桥(激励)", pad + dockW + gap, row3Y, adW, 46, "#3c5268", () => this.callbacks.onExtraDockAd(), 11);
    this.root.addChild(this.extraDockAdBtn);
    this.departButton = makeUiButton(this, "鸣锣启航", pad + dockW + adW + gap * 2, row3Y, depW, 46, "#443a36", () => this.callbacks.onDepart(), 14);
    this.root.addChild(this.departButton);
  }

  update(params: {
    levelIndex: number;
    level: LevelConfig;
    snapshot: SessionSnapshot;
    save: SaveData;
    selectedSource: "hand" | "dock";
    selectedIndex: number;
    previewValid: boolean;
    activeLayer: number | null;
    muted: boolean;
    message?: string;
  }): void {
    const { levelIndex, level, snapshot, save, selectedSource, selectedIndex, previewValid, activeLayer, muted, message } = params;
    this.titleText.text = `1-${levelIndex + 1} ${level.title}`;
    this.coinsText.text = `半两 ${save.coins}`;
    this.muteBtn.text = muted ? "静" : "音";
    this.muteBtn.bgColor = muted ? "#4a2424" : "#362e29";

    this.drawStarBar(snapshot.score.finalScore, level.starTargets);
    this.drawCompass(
      snapshot.balance.rollMoment,
      snapshot.balance.pitchMoment,
      snapshot.balance.rollRatio,
      snapshot.balance.pitchRatio,
      snapshot.balance.status
    );

    if (message !== undefined) {
      this.toastText.text = message;
    }

    for (let i = 0; i < 3; i++) {
      const btn = this.handButtons[i];
      const item = snapshot.hand[i];
      if (!btn) continue;
      if (item) {
        const badge = getCargoVisualSpec(item).tagBadge;
        const selected = selectedSource === "hand" && selectedIndex === i;
        btn.text = `${selected ? "▶" : ""}${item.name}${badge ? `[${badge}]` : ""}\n重${item.weight} 功${item.baseScore}`;
        btn.bgColor = selected ? "#8a4b24" : "#3a2e25";
      } else {
        btn.text = "（空）";
        btn.bgColor = "#24201d";
      }
    }

    this.previewBadgeText.text = `下件\n${snapshot.nextPreview ? snapshot.nextPreview.name.slice(0, 4) : "无"}`;
    this.dockButton.text = `码头(${snapshot.dock.length}/${snapshot.dockCapacity})`;
    this.dockButton.bgColor = selectedSource === "dock" ? "#8a4b24" : "#5c4a2e";
    this.extraDockAdBtn.bgColor = snapshot.extraDockAdUsed ? "#2a2d30" : "#3c5268";
    this.layerButton.text = activeLayer === null ? "全层视图" : `聚焦第${activeLayer + 1}层`;
    this.placeButton.bgColor = previewValid ? "#1f6f4a" : "#6e2c2a";
    this.departButton.bgColor = snapshot.canDepart ? "#b83227" : "#443a36";
  }

  private drawStarBar(score: number, targets: [number, number, number]): void {
    const W = Math.max(300, Laya.stage.width);
    const barW = W - 20 - 84;
    const barH = 14;
    const maxVal = targets[2];
    const g = this.starBarCanvas.graphics;
    g.clear();
    g.drawRect(0, 0, barW, barH, "#231d19", "#6e5a3a", 1);
    const ratio = Math.max(0, Math.min(1, score / maxVal));
    if (ratio > 0) {
      g.drawRect(1, 1, Math.max(2, (barW - 2) * ratio), barH - 2, score >= targets[0] ? "#d9a441" : "#6b8e4e");
    }
    for (const t of targets) {
      const x = Math.round((t / maxVal) * barW);
      g.drawLine(x, 0, x, barH, "#fff3d1", 2);
    }
    this.starLabelText.text = `军功 ${score}  ★${targets[0]}  ★★${targets[1]}  ★★★${targets[2]}`;
  }

  private drawCompass(
    rollMoment: number,
    pitchMoment: number,
    rollRatio: number,
    pitchRatio: number,
    status: string
  ): void {
    const g = this.compassCanvas.graphics;
    g.clear();
    const cx = 36;
    const cy = 36;
    const rOuter = 34;

    g.drawCircle(cx, cy, rOuter, "#2b1918", "#c84b31", 2);
    g.drawCircle(cx, cy, rOuter * 0.72, "#2e2718", "#d9a441", 1);
    g.drawCircle(cx, cy, rOuter * 0.45, "#192d22", "#3fb950", 1);
    g.drawLine(cx - rOuter + 4, cy, cx + rOuter - 4, cy, "#5c5346", 1);
    g.drawLine(cx, cy - rOuter + 4, cx, cy + rOuter - 4, "#5c5346", 1);

    const sx = rollMoment === 0 ? 0 : rollMoment > 0 ? 1 : -1;
    const sz = pitchMoment === 0 ? 0 : pitchMoment > 0 ? 1 : -1;
    const maxR = rOuter - 6;
    let dx = sx * rollRatio * maxR;
    let dy = sz * pitchRatio * maxR;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    const dotColor =
      status === "capsized" || status === "critical"
        ? "#ff4d4f"
        : status === "warning"
        ? "#f2c94c"
        : "#4cd964";
    g.drawCircle(cx + dx, cy + dy, 5, dotColor, "#ffffff", 1.5);
  }
}
