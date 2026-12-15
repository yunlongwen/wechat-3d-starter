import { BalanceSolver } from "../core/BalanceSolver";
import { CargoGrid, rotateVoxels } from "../core/CargoGrid";
import { SaveStore } from "../core/SaveStore";
import { SessionManager } from "../core/SessionManager";
import type { CargoDefinition, PlacedCargo, RotationY, VoxelOffset } from "../core/types";
import { CHAPTER1_DATA } from "../data/chapter1Data";
import { findValidOrigins, ViewportController } from "../input/GridPicker";
import { BoatRigMath, type TiltAngles } from "./BoatRig";
import { getCargoVisualSpec, hexToRgba } from "./CargoMeshFactory";

const CELL_SIZE = 0.85;

export class PortScene {
  private readonly scene: Laya.Scene3D;
  private readonly camera: Laya.Camera;
  private readonly store = new SaveStore();
  private readonly catalog = new Map<string, CargoDefinition>();

  private boatRoot: Laya.Sprite3D | null = null;
  private cargoLayer: Laya.Sprite3D | null = null;
  private previewLayer: Laya.Sprite3D | null = null;
  private hudRoot: Laya.Sprite | null = null;
  private topInfoText: Laya.Text | null = null;
  private balanceText: Laya.Text | null = null;
  private handButtons: Laya.Text[] = [];
  private dockButton: Laya.Text | null = null;
  private departButton: Laya.Text | null = null;
  private statusBanner: Laya.Text | null = null;

  private levelIndex = 0;
  private grid!: CargoGrid;
  private solver!: BalanceSolver;
  private rigMath!: BoatRigMath;
  private viewport!: ViewportController;
  private session!: SessionManager;

  private selectedSource: "hand" | "dock" = "hand";
  private selectedIndex = 0;
  private currentRotation: RotationY = 0;
  private validOrigins: VoxelOffset[] = [];
  private validOriginCursor = 0;
  private currentTilt: TiltAngles = { rollDeg: 0, pitchDeg: 0 };
  private dragStartX: number | null = null;

  constructor(scene: Laya.Scene3D, camera: Laya.Camera) {
    this.scene = scene;
    this.camera = camera;
    for (const def of CHAPTER1_DATA.cargoCatalog) {
      this.catalog.set(def.id, def);
    }
  }

  start(): void {
    this.setupEnvironment();
    this.buildHud();
    this.loadLevel(0);
    this.bindInput();
    Laya.timer.frameLoop(1, this, this.onFrame);
  }

  destroy(): void {
    Laya.timer.clear(this, this.onFrame);
    Laya.stage.offAllCaller(this);
    this.boatRoot?.destroy();
    this.hudRoot?.destroy();
  }

  private setupEnvironment(): void {
    this.scene.ambientColor = new Laya.Color(0.75, 0.72, 0.68, 1);
    this.camera.clearColor = new Laya.Color(0.16, 0.24, 0.29, 1);
    this.camera.fieldOfView = 46;
    this.updateCameraTransform();

    // Wei River water plane
    const water = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createPlane(28, 28, 1, 1), "WeiRiver");
    const waterMat = new Laya.BlinnPhongMaterial();
    waterMat.albedoColor = new Laya.Color(0.14, 0.34, 0.42, 1);
    water.meshRenderer.material = waterMat;
    water.transform.position = new Laya.Vector3(0, 0, 0);
    this.scene.addChild(water);
  }

  private updateCameraTransform(): void {
    const yawRad = ((this.viewport?.yawDeg ?? 0) * Math.PI) / 180;
    const radius = 8.8;
    const x = Math.sin(yawRad) * radius;
    const z = Math.cos(yawRad) * radius;
    this.camera.transform.position = new Laya.Vector3(x, 6.6, z);
    this.camera.transform.lookAt(new Laya.Vector3(0, 0.9, 0), new Laya.Vector3(0, 1, 0), false);
  }

  private loadLevel(index: number): void {
    this.levelIndex = ((index % CHAPTER1_DATA.levels.length) + CHAPTER1_DATA.levels.length) % CHAPTER1_DATA.levels.length;
    const level = CHAPTER1_DATA.levels[this.levelIndex];
    const mods = this.store.getEffectiveModifiers();

    this.grid = new CargoGrid(level.boat.dimensions);
    this.solver = new BalanceSolver(level.boat.dimensions, {
      rollThreshold: Math.round(level.boat.stability.rollThreshold * mods.stabilityMultiplier * 100) / 100,
      pitchThreshold: Math.round(level.boat.stability.pitchThreshold * mods.stabilityMultiplier * 100) / 100,
    });
    this.rigMath = new BoatRigMath(level.boat.dimensions, CELL_SIZE, 0.45);
    this.viewport = new ViewportController(level.boat.dimensions.height);

    const queue = level.cargoQueue
      .map((id) => this.catalog.get(id))
      .filter((d): d is CargoDefinition => Boolean(d));

    this.session = new SessionManager(this.grid, this.solver, {
      levelId: level.id,
      starTargets: level.starTargets,
      synergyRules: CHAPTER1_DATA.synergyRules,
      cargoQueue: queue,
      baseDockCapacity: 1 + mods.extraDockSlots,
      meritMultiplier: mods.meritMultiplier,
    });

    this.selectedSource = "hand";
    this.selectedIndex = 0;
    this.currentRotation = 0;
    this.currentTilt = { rollDeg: 0, pitchDeg: 0 };

    this.rebuildBoatScene();
    this.refreshCandidates();
    this.refreshHud(`第1章·${level.title}：${level.brief}`);
  }

  private rebuildBoatScene(): void {
    this.boatRoot?.destroy();
    const root = (this.boatRoot = new Laya.Sprite3D("DaqinBoat"));
    this.scene.addChild(root);

    const dims = this.grid.dimensions;
    const hullW = dims.width * CELL_SIZE + 0.5;
    const hullL = dims.length * CELL_SIZE + 0.9;

    // Hull deck (Qin dark lacquer wood)
    const hull = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(hullW, 0.45, hullL), "Hull");
    const hullMat = new Laya.BlinnPhongMaterial();
    hullMat.albedoColor = new Laya.Color(0.24, 0.16, 0.12, 1);
    hull.meshRenderer.material = hullMat;
    hull.transform.localPosition = new Laya.Vector3(0, 0.225, 0);
    root.addChild(hull);

    // Crimson & gold side rails
    const railMat = new Laya.BlinnPhongMaterial();
    railMat.albedoColor = new Laya.Color(0.62, 0.16, 0.14, 1);
    for (const side of [-1, 1]) {
      const rail = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.14, 0.22, hullL), "Rail");
      rail.meshRenderer.material = railMat;
      rail.transform.localPosition = new Laya.Vector3(side * (hullW / 2 - 0.07), 0.56, 0);
      root.addChild(rail);
    }

    this.cargoLayer = new Laya.Sprite3D("CargoLayer");
    this.previewLayer = new Laya.Sprite3D("PreviewLayer");
    root.addChild(this.cargoLayer);
    root.addChild(this.previewLayer);
  }

  private getSelectedCargo(): CargoDefinition | null {
    const snap = this.session.getState();
    if (this.selectedSource === "dock") {
      return snap.dock[this.selectedIndex] ?? null;
    }
    return snap.hand[this.selectedIndex] ?? snap.hand[0] ?? null;
  }

  private refreshCandidates(): void {
    const def = this.getSelectedCargo();
    if (!def) {
      this.validOrigins = [];
      this.validOriginCursor = 0;
    } else {
      this.validOrigins = findValidOrigins(
        this.grid,
        def,
        this.currentRotation,
        this.viewport.activeLayer
      );
      if (this.validOriginCursor >= this.validOrigins.length) {
        this.validOriginCursor = 0;
      }
    }
    this.renderPlacedCargo();
    this.renderPlacementPreview();
  }

  private renderPlacedCargo(): void {
    if (!this.cargoLayer) return;
    this.cargoLayer.removeChildren();
    for (const item of this.grid.getPlaced()) {
      this.spawnCargoVisual(item);
    }
  }

  private spawnCargoVisual(item: PlacedCargo): void {
    if (!this.cargoLayer) return;
    const spec = getCargoVisualSpec(item.definition);
    const [r, g, b] = hexToRgba(spec.primaryHex);
    for (const cell of item.occupiedCells) {
      const opacity = this.viewport.getLayerOpacity(cell.y);
      const box = new Laya.MeshSprite3D(
        Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.9, CELL_SIZE * 0.88, CELL_SIZE * 0.9),
        item.instanceId
      );
      const mat = new Laya.BlinnPhongMaterial();
      mat.albedoColor = new Laya.Color(r * opacity + (1 - opacity) * 0.2, g * opacity + (1 - opacity) * 0.2, b * opacity + (1 - opacity) * 0.2, 1);
      box.meshRenderer.material = mat;
      const pos = this.rigMath.cellToLocalPos(cell);
      box.transform.localPosition = new Laya.Vector3(pos.x, pos.y, pos.z);
      this.cargoLayer.addChild(box);
    }
  }

  private renderPlacementPreview(): void {
    if (!this.previewLayer) return;
    this.previewLayer.removeChildren();
    const def = this.getSelectedCargo();
    if (!def || this.validOrigins.length === 0) return;
    const origin = this.validOrigins[this.validOriginCursor];
    const cells = rotateVoxels(def.voxels, this.currentRotation).map((v) => ({
      x: origin.x + v.x,
      y: origin.y + v.y,
      z: origin.z + v.z,
    }));
    const mat = new Laya.BlinnPhongMaterial();
    mat.albedoColor = new Laya.Color(0.22, 0.82, 0.45, 1);
    for (const c of cells) {
      const ghost = new Laya.MeshSprite3D(
        Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.94, CELL_SIZE * 0.22, CELL_SIZE * 0.94),
        "PreviewGhost"
      );
      ghost.meshRenderer.material = mat;
      const pos = this.rigMath.cellToLocalPos(c);
      ghost.transform.localPosition = new Laya.Vector3(pos.x, pos.y - CELL_SIZE * 0.34, pos.z);
      this.previewLayer.addChild(ghost);
    }
  }

  private onFrame(): void {
    if (!this.boatRoot || !this.session) return;
    const target = this.rigMath.computeTargetTilt(this.session.getState().balance);
    this.currentTilt = this.rigMath.stepTilt(this.currentTilt, target, 0.14);
    this.boatRoot.transform.localRotationEuler = new Laya.Vector3(
      this.currentTilt.pitchDeg,
      0,
      -this.currentTilt.rollDeg
    );
  }

  private bindInput(): void {
    Laya.stage.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => {
      this.dragStartX = e.stageX;
    });
    Laya.stage.on(Laya.Event.MOUSE_MOVE, this, (e: Laya.Event) => {
      if (this.dragStartX === null) return;
      const dx = e.stageX - this.dragStartX;
      this.dragStartX = e.stageX;
      this.viewport.dragYaw(dx * 0.18);
      this.updateCameraTransform();
    });
    Laya.stage.on(Laya.Event.MOUSE_UP, this, () => {
      this.dragStartX = null;
    });
  }

  private makeButton(label: string, x: number, y: number, w: number, h: number, bg: string, onClick: () => void): Laya.Text {
    const btn = new Laya.Text();
    btn.text = label;
    btn.pos(x, y);
    btn.size(w, h);
    btn.align = "center";
    btn.valign = "middle";
    btn.fontSize = 14;
    btn.bold = true;
    btn.color = "#f6ead4";
    btn.bgColor = bg;
    btn.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => e.stopPropagation());
    btn.on(Laya.Event.CLICK, this, onClick);
    return btn;
  }

  private buildHud(): void {
    const hud = (this.hudRoot = new Laya.Sprite());
    hud.name = "DaqinHud";
    Laya.stage.addChild(hud);

    const top = (this.topInfoText = new Laya.Text());
    top.pos(12, 12);
    top.size(360, 44);
    top.fontSize = 15;
    top.bold = true;
    top.color = "#f6ead4";
    top.bgColor = "#1f1b18";
    top.padding = [6, 8, 6, 8];
    hud.addChild(top);

    const bal = (this.balanceText = new Laya.Text());
    bal.pos(12, 60);
    bal.size(360, 30);
    bal.fontSize = 14;
    bal.bold = true;
    bal.color = "#e2b857";
    bal.bgColor = "#2a231e";
    bal.padding = [4, 8, 4, 8];
    hud.addChild(bal);

    const banner = (this.statusBanner = new Laya.Text());
    banner.pos(12, 94);
    banner.size(360, 28);
    banner.fontSize = 13;
    banner.color = "#ffffff";
    banner.bgColor = "#42201b";
    banner.padding = [4, 8, 4, 8];
    hud.addChild(banner);

    const bottomY = Math.max(460, Laya.stage.height - 190);
    this.handButtons = [];
    for (let i = 0; i < 3; i++) {
      const b = this.makeButton(`货${i + 1}`, 12 + i * 122, bottomY, 116, 46, "#3a2e25", () => {
        this.selectedSource = "hand";
        this.selectedIndex = i;
        this.refreshCandidates();
        this.refreshHud();
      });
      this.handButtons.push(b);
      hud.addChild(b);
    }

    const row2 = bottomY + 54;
    hud.addChild(this.makeButton("旋转90°", 12, row2, 84, 40, "#6e3b23", () => {
      this.currentRotation = (((this.currentRotation + 90) % 360) as RotationY);
      this.refreshCandidates();
      this.refreshHud("已旋转货件方向");
    }));
    hud.addChild(this.makeButton("换落点", 102, row2, 84, 40, "#31546b", () => {
      if (this.validOrigins.length > 0) {
        this.validOriginCursor = (this.validOriginCursor + 1) % this.validOrigins.length;
        this.renderPlacementPreview();
      }
    }));
    hud.addChild(this.makeButton("装船落位", 192, row2, 92, 40, "#1f6f4a", () => this.confirmPlace()));
    hud.addChild(this.makeButton("切层", 290, row2, 82, 40, "#4a4458", () => {
      const layer = this.viewport.cycleLayer();
      this.refreshCandidates();
      this.refreshHud(layer === null ? "视角：显示全层" : `视角：聚焦第 ${layer + 1} 层`);
    }));

    const row3 = row2 + 48;
    this.dockButton = this.makeButton("暂存码头", 12, row3, 84, 40, "#5c4a2e", () => this.toggleDock());
    hud.addChild(this.dockButton);
    hud.addChild(this.makeButton("撤回", 102, row3, 62, 40, "#523a3a", () => {
      if (this.session.undoLast()) {
        this.refreshCandidates();
        this.refreshHud("已撤回上一步装船");
      }
    }));
    this.departButton = this.makeButton("鸣锣启航", 170, row3, 98, 40, "#8f2d24", () => this.handleDepart());
    hud.addChild(this.departButton);
    hud.addChild(this.makeButton("强船/下关", 274, row3, 98, 40, "#274e59", () => this.handleUpgradeOrNext()));
  }

  private confirmPlace(): void {
    if (this.validOrigins.length === 0) {
      this.refreshHud("当前方向无合法落点，请旋转或暂存码头");
      return;
    }
    const origin = this.validOrigins[this.validOriginCursor];
    const res =
      this.selectedSource === "dock"
        ? this.session.placeFromDock(this.selectedIndex, origin, this.currentRotation)
        : this.session.placeFromHand(this.selectedIndex, origin, this.currentRotation);
    if (!res.ok) {
      this.refreshHud(`无法装船：${res.reason}`);
      return;
    }
    this.selectedSource = "hand";
    this.selectedIndex = 0;
    this.refreshCandidates();
    const snap = this.session.getState();
    if (snap.balance.status === "capsized") {
      this.refreshHud("漕船倾覆！可点「撤回」救场或重开本关");
    } else if (snap.balance.status === "critical") {
      this.refreshHud("危急倾斜！下步必须对侧配平，否则翻船！");
    } else {
      this.refreshHud("装船成功！");
    }
  }

  private toggleDock(): void {
    const snap = this.session.getState();
    if (this.selectedSource === "hand" && snap.dock.length < snap.dockCapacity) {
      if (this.session.stashToDock(this.selectedIndex)) {
        this.refreshCandidates();
        this.refreshHud("已暂存至临时码头");
        return;
      }
    }
    if (snap.dock.length > 0) {
      this.selectedSource = "dock";
      this.selectedIndex = 0;
      this.refreshCandidates();
      this.refreshHud("已选中码头暂存货件");
    }
  }

  private handleDepart(): void {
    if (!this.session.canDepart()) {
      this.refreshHud("尚未达到 1 星军功线，请继续装船");
      return;
    }
    const relics = this.grid
      .getPlaced()
      .filter((p) => p.definition.tags.includes("relic"))
      .map((p) => p.definition.id);
    const result = this.session.depart(false);
    this.store.recordResult(result, relics);
    this.refreshHud(`大捷！${result.stars}星通关，获军功+${result.earnedMerit}！进入下一关`);
    this.loadLevel(this.levelIndex + 1);
  }

  private handleUpgradeOrNext(): void {
    if (this.store.purchaseUpgrade("stability")) {
      this.refreshHud("咸阳船坞：船体稳性升级成功（+15%），下局生效！");
      return;
    }
    this.loadLevel(this.levelIndex + 1);
  }

  private refreshHud(message?: string): void {
    const snap = this.session.getState();
    const level = CHAPTER1_DATA.levels[this.levelIndex];
    const save = this.store.getData();
    if (this.topInfoText) {
      this.topInfoText.text = `《大秦收纳港》1-${this.levelIndex + 1} ${level.title} | 军功 ${snap.score.finalScore}/${level.starTargets[0]} | 半两钱 ${save.coins}`;
    }
    if (this.balanceText) {
      const stateMap: Record<string, string> = { safe: "平稳", warning: "预警", critical: "危急(1步纠偏)", capsized: "已倾覆" };
      this.balanceText.text = `重心：${stateMap[snap.balance.status]} | 横倾 ${snap.balance.rollMoment} | 纵倾 ${snap.balance.pitchMoment} | 预告:${snap.nextPreview?.name ?? "无"}`;
    }
    if (message && this.statusBanner) {
      this.statusBanner.text = message;
    }
    for (let i = 0; i < 3; i++) {
      const btn = this.handButtons[i];
      const item = snap.hand[i];
      if (!btn) continue;
      if (item) {
        const badge = getCargoVisualSpec(item).tagBadge;
        const mark = this.selectedSource === "hand" && this.selectedIndex === i ? "▶" : "";
        btn.text = `${mark}${item.name}${badge ? `[${badge}]` : ""}\n重${item.weight} 功${item.baseScore}`;
        btn.bgColor = this.selectedSource === "hand" && this.selectedIndex === i ? "#8a4b24" : "#3a2e25";
      } else {
        btn.text = "（已空）";
        btn.bgColor = "#24201d";
      }
    }
    if (this.dockButton) {
      this.dockButton.text = `码头(${snap.dock.length}/${snap.dockCapacity})`;
    }
    if (this.departButton) {
      this.departButton.bgColor = snap.canDepart ? "#b83227" : "#443a36";
    }
  }
}
