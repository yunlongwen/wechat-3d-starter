import type { SaveData } from "../core/SaveStore";
import type { SessionSnapshot } from "../core/SessionManager";
import type { LevelConfig } from "../data/chapter1Data";
import { getCargoVisualSpec } from "../scene/CargoMeshFactory";

export interface HudCallbacks {
  onHandPointerDown: (index: number, stageX: number, stageY: number) => void;
  onDockPointerDown: (stageX: number, stageY: number) => void;
  onRotate: () => void;
  onCycleLayer: () => void;
  onUndo: () => void;
  onDepart: () => void;
  onOpenPort: () => void;
  onToggleMute: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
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
  private guideCanvas!: Laya.Sprite;
  private titleText!: Laya.Text;
  private coinsText!: Laya.Text;
  private muteBtn!: Laya.Text;
  private starLabelText!: Laya.Text;
  private handButtons: Laya.Text[] = [];
  private dockButton!: Laya.Text;
  private layerButton!: Laya.Text;
  private departButton!: Laya.Text;
  private firstCardCenter = { x: 64, y: 710 };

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

    // Compact Top Bar (below WeChat capsule)
    const portBtnW = 58;
    const muteBtnW = 32;
    const coinsW = 74;
    const titleW = innerW - portBtnW - muteBtnW - coinsW - 18;

    this.titleText = new Laya.Text();
    this.titleText.pos(pad, topSafeY);
    this.titleText.size(titleW, 28);
    this.titleText.fontSize = 13;
    this.titleText.bold = true;
    this.titleText.valign = "middle";
    this.titleText.color = "#f6ead4";
    this.titleText.bgColor = "rgba(25,20,17,0.82)";
    this.titleText.padding = [0, 6, 0, 6];
    this.root.addChild(this.titleText);

    this.coinsText = new Laya.Text();
    this.coinsText.pos(pad + titleW + 6, topSafeY);
    this.coinsText.size(coinsW, 28);
    this.coinsText.fontSize = 12;
    this.coinsText.bold = true;
    this.coinsText.align = "center";
    this.coinsText.valign = "middle";
    this.coinsText.color = "#f2c94c";
    this.coinsText.bgColor = "rgba(38,30,22,0.85)";
    this.root.addChild(this.coinsText);

    this.muteBtn = makeUiButton(
      this,
      "音",
      pad + titleW + coinsW + 12,
      topSafeY,
      muteBtnW,
      28,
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
        28,
        "#7c3422",
        () => this.callbacks.onOpenPort(),
        12
      )
    );

    // Star Bar + Visual Balance Compass (Zero wordy banners!)
    const barY = topSafeY + 34;
    const barW = innerW - 82;
    this.starBarCanvas = new Laya.Sprite();
    this.starBarCanvas.pos(pad, barY);
    this.root.addChild(this.starBarCanvas);

    this.starLabelText = new Laya.Text();
    this.starLabelText.pos(pad, barY + 18);
    this.starLabelText.size(barW, 18);
    this.starLabelText.fontSize = 11;
    this.starLabelText.color = "#f2dfb8";
    this.root.addChild(this.starLabelText);

    this.compassCanvas = new Laya.Sprite();
    this.compassCanvas.pos(W - pad - 72, barY);
    this.root.addChild(this.compassCanvas);

    // Subtle right-edge Zoom +/- buttons (alongside native pinch-to-zoom)
    const zoomX = W - pad - 36;
    const zoomY = barY + 84;
    this.root.addChild(makeUiButton(this, "+", zoomX, zoomY, 34, 34, "rgba(31,26,22,0.78)", () => this.callbacks.onZoomIn(), 18));
    this.root.addChild(makeUiButton(this, "−", zoomX, zoomY + 40, 34, 34, "rgba(31,26,22,0.78)", () => this.callbacks.onZoomOut(), 18));

    // Visual-only animated drag guide overlay (1-1 before first placement)
    this.guideCanvas = new Laya.Sprite();
    this.guideCanvas.mouseEnabled = false;
    this.root.addChild(this.guideCanvas);

    // Clean 2-Row Bottom Control Dock (Direct Drag Cards + 4 Minimal Icons)
    const bottomH = 116;
    const bottomY = H - bottomH - 12;
    const gap = 6;

    // Row 1: 3 Drag-to-Boat Cargo Cards + 1 Dock Stash Slot
    const dockW = 62;
    const cardW = Math.floor((innerW - dockW - gap * 3) / 3);
    this.handButtons = [];
    for (let i = 0; i < 3; i++) {
      const cx = pad + i * (cardW + gap);
      const btn = new Laya.Text();
      btn.pos(cx, bottomY);
      btn.size(cardW, 56);
      btn.align = "center";
      btn.valign = "middle";
      btn.fontSize = 11;
      btn.bold = true;
      btn.wordWrap = true;
      btn.color = "#f6ead4";
      btn.bgColor = "#3a2e25";
      btn.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => {
        e.stopPropagation();
        this.callbacks.onHandPointerDown(i, e.stageX, e.stageY);
      });
      this.handButtons.push(btn);
      this.root.addChild(btn);
    }
    this.firstCardCenter = { x: pad + cardW / 2, y: bottomY + 12 };

    this.dockButton = new Laya.Text();
    this.dockButton.pos(pad + 3 * (cardW + gap), bottomY);
    this.dockButton.size(dockW, 56);
    this.dockButton.align = "center";
    this.dockButton.valign = "middle";
    this.dockButton.fontSize = 11;
    this.dockButton.bold = true;
    this.dockButton.wordWrap = true;
    this.dockButton.color = "#f2dfb8";
    this.dockButton.bgColor = "#4e3e27";
    this.dockButton.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => {
      e.stopPropagation();
      this.callbacks.onDockPointerDown(e.stageX, e.stageY);
    });
    this.root.addChild(this.dockButton);

    // Row 2: 4 Clean Action Buttons (Rotate, Layer, Undo, Sail!)
    const row2Y = bottomY + 64;
    const actW = Math.floor((innerW - gap * 3) * 0.22);
    const sailW = innerW - actW * 3 - gap * 3;
    this.root.addChild(makeUiButton(this, "↻ 旋转", pad, row2Y, actW, 46, "#6e3b23", () => this.callbacks.onRotate(), 13));
    this.layerButton = makeUiButton(this, "⊟ 全层", pad + (actW + gap), row2Y, actW, 46, "#4a4458", () => this.callbacks.onCycleLayer(), 12);
    this.root.addChild(this.layerButton);
    this.root.addChild(makeUiButton(this, "↩ 撤回", pad + 2 * (actW + gap), row2Y, actW, 46, "#523a3a", () => this.callbacks.onUndo(), 13));
    this.departButton = makeUiButton(this, "鸣锣启航", pad + 3 * (actW + gap), row2Y, sailW, 46, "#443a36", () => this.callbacks.onDepart(), 15);
    this.root.addChild(this.departButton);
  }

  drawDragGuide(show: boolean, animTime: number): void {
    const g = this.guideCanvas.graphics;
    g.clear();
    if (!show) return;
    const W = Math.max(300, Laya.stage.width);
    const H = Math.max(560, Laya.stage.height);
    const startX = this.firstCardCenter.x;
    const startY = this.firstCardCenter.y;
    const endX = W * 0.5;
    const endY = H * 0.48;

    // Animated pulsing drag trajectory from cargo card up to boat center
    const phase = (animTime * 0.75) % 1;
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = startX + (endX - startX) * t;
      const py = startY + (endY - startY) * t - Math.sin(t * Math.PI) * 36;
      g.drawCircle(px, py, 2.5, "rgba(255, 224, 130, 0.75)");
    }
    const fingerX = startX + (endX - startX) * phase;
    const fingerY = startY + (endY - startY) * phase - Math.sin(phase * Math.PI) * 36;
    g.drawCircle(fingerX, fingerY, 14, "rgba(255, 211, 42, 0.35)", "#ffd32a", 2);
    g.drawCircle(fingerX, fingerY, 6, "#ffffff");
  }

  update(params: {
    levelIndex: number;
    level: LevelConfig;
    snapshot: SessionSnapshot;
    save: SaveData;
    selectedSource: "hand" | "dock";
    selectedIndex: number;
    activeLayer: number | null;
    muted: boolean;
  }): void {
    const { levelIndex, level, snapshot, save, selectedSource, selectedIndex, activeLayer, muted } = params;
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

    for (let i = 0; i < 3; i++) {
      const btn = this.handButtons[i];
      const item = snapshot.hand[i];
      if (!btn) continue;
      if (item) {
        const badge = getCargoVisualSpec(item).tagBadge;
        const selected = selectedSource === "hand" && selectedIndex === i;
        btn.text = `${item.name}${badge ? `[${badge}]` : ""}\n⚖${item.weight}  ★${item.baseScore}`;
        btn.bgColor = selected ? "#8a4b24" : "#3a2e25";
      } else {
        btn.text = "—";
        btn.bgColor = "#24201d";
      }
    }

    const dockItem = snapshot.dock[0];
    this.dockButton.text = dockItem ? `暂存\n${dockItem.name.slice(0, 3)}` : `码头\n(${snapshot.dock.length}/${snapshot.dockCapacity})`;
    this.dockButton.bgColor = selectedSource === "dock" ? "#8a4b24" : "#4e3e27";
    this.layerButton.text = activeLayer === null ? "⊟ 全层" : `⊟ 第${activeLayer + 1}层`;
    this.departButton.bgColor = snapshot.canDepart ? "#c0392b" : "#443a36";
  }

  private drawStarBar(score: number, targets: [number, number, number]): void {
    const W = Math.max(300, Laya.stage.width);
    const barW = W - 20 - 82;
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
    this.starLabelText.text = `${score}  ★${targets[0]}  ★★${targets[1]}  ★★★${targets[2]}`;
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
    const cx = 35;
    const cy = 35;
    const rOuter = 33;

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
