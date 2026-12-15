import { BalanceSolver } from "../core/BalanceSolver";
import { CargoGrid, rotateVoxels } from "../core/CargoGrid";
import { SaveStore, type UpgradeKind } from "../core/SaveStore";
import { SessionManager, type SessionResult } from "../core/SessionManager";
import type {
  CargoDefinition,
  PlacedCargo,
  PlacementRejectReason,
  RotationY,
  VoxelOffset,
} from "../core/types";
import { CHAPTER1_DATA } from "../data/chapter1Data";
import { findValidOrigins, resolveGridHit, ViewportController } from "../input/GridPicker";
import { BoatRigMath, type TiltAngles } from "./BoatRig";
import { getCargoVisualSpec, hexToRgba } from "./CargoMeshFactory";

const CELL_SIZE = 0.78;
const DECK_BASE_Y = 0.45;

const REJECT_CN: Record<PlacementRejectReason, string> = {
  out_of_bounds: "超出船舱边界",
  overlap: "该格已有货件占格",
  unsupported: "悬空！下方缺少支撑",
  crushes_fragile: "重货不可压在易碎品上！",
};

export class PortScene {
  private readonly scene: Laya.Scene3D;
  private readonly camera: Laya.Camera;
  private readonly store = new SaveStore();
  private readonly catalog = new Map<string, CargoDefinition>();

  private boatRoot: Laya.Sprite3D | null = null;
  private cargoLayer: Laya.Sprite3D | null = null;
  private previewLayer: Laya.Sprite3D | null = null;

  private hudRoot: Laya.Sprite | null = null;
  private modalLayer: Laya.Sprite | null = null;
  private starBarCanvas: Laya.Sprite | null = null;
  private compassCanvas: Laya.Sprite | null = null;

  private titleText: Laya.Text | null = null;
  private coinsText: Laya.Text | null = null;
  private starLabelText: Laya.Text | null = null;
  private toastText: Laya.Text | null = null;
  private handButtons: Laya.Text[] = [];
  private previewBadgeText: Laya.Text | null = null;
  private dockButton: Laya.Text | null = null;
  private extraDockAdBtn: Laya.Text | null = null;
  private layerButton: Laya.Text | null = null;
  private departButton: Laya.Text | null = null;
  private placeButton: Laya.Text | null = null;

  private levelIndex = 0;
  private grid!: CargoGrid;
  private solver!: BalanceSolver;
  private rigMath!: BoatRigMath;
  private viewport!: ViewportController;
  private session!: SessionManager;

  private selectedSource: "hand" | "dock" = "hand";
  private selectedIndex = 0;
  private currentRotation: RotationY = 0;
  private previewOrigin: VoxelOffset | null = null;
  private previewValid = false;
  private previewRejectReason: PlacementRejectReason | null = null;
  private currentTilt: TiltAngles = { rollDeg: 0, pitchDeg: 0 };

  private pointerDownPos: { x: number; y: number } | null = null;
  private isDraggingCamera = false;
  private activeModal: "none" | "result" | "capsize" | "port" = "none";
  private lastSynergyCount = 0;
  private lastMoisturePenalty = 0;
  private tutorialStep = 0;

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
    Laya.stage.on(Laya.Event.RESIZE, this, this.onResize);
    Laya.timer.frameLoop(1, this, this.onFrame);
  }

  destroy(): void {
    Laya.timer.clear(this, this.onFrame);
    Laya.stage.offAllCaller(this);
    this.boatRoot?.destroy();
    this.hudRoot?.destroy();
  }

  private onResize(): void {
    this.hudRoot?.destroy();
    this.buildHud();
    this.refreshHud();
  }

  private setupEnvironment(): void {
    // Warm dusk Qin atmosphere instead of bright default skybox
    this.scene.ambientColor = new Laya.Color(0.76, 0.71, 0.64, 1);
    this.camera.clearColor = new Laya.Color(0.11, 0.16, 0.21, 1);
    this.camera.fieldOfView = 44;
    this.updateCameraTransform();

    // Wei River water plane
    const water = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createPlane(40, 40, 1, 1), "WeiRiver");
    const waterMat = new Laya.BlinnPhongMaterial();
    waterMat.albedoColor = new Laya.Color(0.09, 0.24, 0.30, 1);
    water.meshRenderer.material = waterMat;
    water.transform.position = new Laya.Vector3(0, 0, 0);
    this.scene.addChild(water);

    // Distant riverbank silhouette for Qin atmosphere
    const bank = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(32, 0.8, 3.5), "WeiBank");
    const bankMat = new Laya.BlinnPhongMaterial();
    bankMat.albedoColor = new Laya.Color(0.22, 0.20, 0.16, 1);
    bank.meshRenderer.material = bankMat;
    bank.transform.position = new Laya.Vector3(0, 0.2, -9.5);
    this.scene.addChild(bank);
  }

  private updateCameraTransform(): void {
    const yawRad = ((this.viewport?.yawDeg ?? 0) * Math.PI) / 180;
    const radius = 10.6;
    const x = Math.sin(yawRad) * radius;
    const z = Math.cos(yawRad) * radius;
    // Slight downward look centered slightly above hull so full bow-to-stern stays above bottom HUD
    this.camera.transform.position = new Laya.Vector3(x, 8.6, z);
    this.camera.transform.lookAt(new Laya.Vector3(0, 0.2, 0.55), new Laya.Vector3(0, 1, 0), false);
  }

  private loadLevel(index: number): void {
    this.levelIndex =
      ((index % CHAPTER1_DATA.levels.length) + CHAPTER1_DATA.levels.length) %
      CHAPTER1_DATA.levels.length;
    const level = CHAPTER1_DATA.levels[this.levelIndex];
    const mods = this.store.getEffectiveModifiers();

    this.grid = new CargoGrid(level.boat.dimensions);
    this.solver = new BalanceSolver(level.boat.dimensions, {
      rollThreshold: Math.round(level.boat.stability.rollThreshold * mods.stabilityMultiplier * 100) / 100,
      pitchThreshold: Math.round(level.boat.stability.pitchThreshold * mods.stabilityMultiplier * 100) / 100,
    });
    this.rigMath = new BoatRigMath(level.boat.dimensions, CELL_SIZE, DECK_BASE_Y);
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
    this.lastSynergyCount = 0;
    this.lastMoisturePenalty = 0;
    this.activeModal = "none";
    this.closeModal();

    this.rebuildBoatScene();
    this.pickDefaultPreviewOrigin();
    this.renderAll();

    const tip =
      this.levelIndex === 0 && this.tutorialStep === 0
        ? "引导①：直接点击船舱网格选位，再点绿色格或「装船」落位"
        : `${level.title}：${level.brief}`;
    this.refreshHud(tip);
  }

  private rebuildBoatScene(): void {
    this.boatRoot?.destroy();
    const root = (this.boatRoot = new Laya.Sprite3D("DaqinBoat"));
    this.scene.addChild(root);

    const dims = this.grid.dimensions;
    const hullW = dims.width * CELL_SIZE + 0.48;
    const hullL = dims.length * CELL_SIZE + 0.72;

    // Dark Qin lacquer hull base
    const hull = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(hullW, DECK_BASE_Y, hullL), "Hull");
    const hullMat = new Laya.BlinnPhongMaterial();
    hullMat.albedoColor = new Laya.Color(0.20, 0.14, 0.11, 1);
    hull.meshRenderer.material = hullMat;
    hull.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y / 2, 0);
    root.addChild(hull);

    // Symmetrical pointed Qin Bow (square rotated 45 deg so diagonal fits hullW cleanly)
    const bowMat = new Laya.BlinnPhongMaterial();
    bowMat.albedoColor = new Laya.Color(0.56, 0.15, 0.13, 1);
    const bowSide = hullW / Math.SQRT2;
    const bow = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(bowSide, DECK_BASE_Y, bowSide), "Bow");
    bow.meshRenderer.material = bowMat;
    bow.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y / 2, -hullL / 2);
    bow.transform.localRotationEuler = new Laya.Vector3(0, 45, 0);
    root.addChild(bow);

    const goldMat = new Laya.BlinnPhongMaterial();
    goldMat.albedoColor = new Laya.Color(0.84, 0.68, 0.24, 1);
    const prowOrnament = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.16, 0.5, 0.16), "ProwGold");
    prowOrnament.meshRenderer.material = goldMat;
    prowOrnament.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y + 0.25, -hullL / 2 - hullW * 0.48);
    root.addChild(prowOrnament);

    const stern = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(hullW * 0.85, 0.36, 0.32), "Stern");
    stern.meshRenderer.material = bowMat;
    stern.transform.localPosition = new Laya.Vector3(0, 0.58, hullL / 2 + 0.08);
    root.addChild(stern);

    // Crimson side rails + gold trim
    for (const side of [-1, 1]) {
      const rail = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.14, 0.24, hullL), "Rail");
      rail.meshRenderer.material = bowMat;
      rail.transform.localPosition = new Laya.Vector3(side * (hullW / 2 - 0.07), DECK_BASE_Y + 0.12, 0);
      root.addChild(rail);

      const trim = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.16, 0.05, hullL + 0.04), "GoldTrim");
      trim.meshRenderer.material = goldMat;
      trim.transform.localPosition = new Laya.Vector3(side * (hullW / 2 - 0.07), DECK_BASE_Y + 0.26, 0);
      root.addChild(trim);
    }

    // Crisp W x L deck grid lines so players immediately read discrete 3D slots
    const gridLineMat = new Laya.BlinnPhongMaterial();
    gridLineMat.albedoColor = new Laya.Color(0.68, 0.55, 0.32, 1);
    const gridW = dims.width * CELL_SIZE;
    const gridL = dims.length * CELL_SIZE;
    for (let ix = 0; ix <= dims.width; ix++) {
      const xPos = -gridW / 2 + ix * CELL_SIZE;
      const line = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.03, 0.02, gridL), "GridX");
      line.meshRenderer.material = gridLineMat;
      line.transform.localPosition = new Laya.Vector3(xPos, DECK_BASE_Y + 0.015, 0);
      root.addChild(line);
    }
    for (let iz = 0; iz <= dims.length; iz++) {
      const zPos = -gridL / 2 + iz * CELL_SIZE;
      const line = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(gridW, 0.02, 0.03), "GridZ");
      line.meshRenderer.material = gridLineMat;
      line.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y + 0.015, zPos);
      root.addChild(line);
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

  private pickDefaultPreviewOrigin(): void {
    const def = this.getSelectedCargo();
    if (!def) {
      this.previewOrigin = null;
      this.previewValid = false;
      this.previewRejectReason = null;
      return;
    }
    const validList = findValidOrigins(this.grid, def, this.currentRotation, this.viewport.activeLayer);
    if (validList.length > 0) {
      // Choose origin closest to hull center for smart default
      const cx = (this.grid.dimensions.width - 1) / 2;
      const cz = (this.grid.dimensions.length - 1) / 2;
      validList.sort((a, b) => {
        const da = (a.x - cx) ** 2 + (a.z - cz) ** 2 + a.y * 0.5;
        const db = (b.x - cx) ** 2 + (b.z - cz) ** 2 + b.y * 0.5;
        return da - db;
      });
      this.previewOrigin = validList[0];
      this.previewValid = true;
      this.previewRejectReason = null;
    } else {
      this.previewOrigin = null;
      this.previewValid = false;
      this.previewRejectReason = "out_of_bounds";
    }
  }

  private renderAll(): void {
    this.renderPlacedCargo();
    this.renderPlacementPreview();
  }

  private renderPlacedCargo(): void {
    if (!this.cargoLayer) return;
    this.cargoLayer.removeChildren();
    const activeLayer = this.viewport.activeLayer;
    for (const item of this.grid.getPlaced()) {
      // True layer slice: hide upper layers completely when slicing so lower slots are 100% unobstructed
      const maxY = Math.max(...item.occupiedCells.map((c) => c.y));
      if (activeLayer !== null && maxY > activeLayer) {
        continue;
      }
      this.spawnDaqinCargoVisual(item);
    }
  }

  private spawnDaqinCargoVisual(item: PlacedCargo): void {
    if (!this.cargoLayer) return;
    const spec = getCargoVisualSpec(item.definition);
    const [pr, pg, pb] = hexToRgba(spec.primaryHex);
    const [ar, ag, ab] = hexToRgba(spec.accentHex);

    const mainMat = new Laya.BlinnPhongMaterial();
    mainMat.albedoColor = new Laya.Color(pr, pg, pb, 1);
    const accMat = new Laya.BlinnPhongMaterial();
    accMat.albedoColor = new Laya.Color(ar, ag, ab, 1);

    const id = item.definition.id;
    for (const cell of item.occupiedCells) {
      const pos = this.rigMath.cellToLocalPos(cell);
      const cellNode = new Laya.Sprite3D(item.instanceId);
      cellNode.transform.localPosition = new Laya.Vector3(pos.x, pos.y, pos.z);

      if (id === "salt_jar") {
        // Cylindrical ceramic salt jar + crimson seal lid
        const body = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.34, CELL_SIZE * 0.78, 12), "Jar");
        body.meshRenderer.material = mainMat;
        cellNode.addChild(body);
        const lid = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.24, CELL_SIZE * 0.14, 12), "Lid");
        lid.meshRenderer.material = accMat;
        lid.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * 0.42, 0);
        cellNode.addChild(lid);
      } else if (id === "bronze_ding") {
        // Bronze cauldron body + gold ears
        const body = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.86, CELL_SIZE * 0.66, CELL_SIZE * 0.86), "Ding");
        body.meshRenderer.material = mainMat;
        body.transform.localPosition = new Laya.Vector3(0, 0.04, 0);
        cellNode.addChild(body);
        const rim = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.92, CELL_SIZE * 0.12, CELL_SIZE * 0.92), "DingRim");
        rim.meshRenderer.material = accMat;
        rim.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * 0.36, 0);
        cellNode.addChild(rim);
      } else if (id === "bamboo_scrolls") {
        // Rolled bamboo scrolls + crimson ribbon tie
        const roll = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.28, CELL_SIZE * 0.86, 10), "Scroll");
        roll.meshRenderer.material = mainMat;
        roll.transform.localRotationEuler = new Laya.Vector3(0, 0, 90);
        cellNode.addChild(roll);
        const tie = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.16, CELL_SIZE * 0.62, CELL_SIZE * 0.62), "Tie");
        tie.meshRenderer.material = accMat;
        cellNode.addChild(tie);
      } else {
        // Low-Poly crate / grain bag / fangsheng / crossbow / L-frame with distinct accent band
        const hScale = id === "grain_bag" ? 0.72 : id === "chariot_frame_l" ? 0.52 : 0.82;
        const body = new Laya.MeshSprite3D(
          Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.88, CELL_SIZE * hScale, CELL_SIZE * 0.88),
          "Body"
        );
        body.meshRenderer.material = mainMat;
        body.transform.localPosition = new Laya.Vector3(0, -(CELL_SIZE * (1 - hScale)) * 0.4, 0);
        cellNode.addChild(body);

        const band = new Laya.MeshSprite3D(
          Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.92, CELL_SIZE * 0.14, CELL_SIZE * 0.30),
          "Band"
        );
        band.meshRenderer.material = accMat;
        band.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * (hScale * 0.3), 0);
        cellNode.addChild(band);
      }

      this.cargoLayer.addChild(cellNode);
    }
  }

  private renderPlacementPreview(): void {
    if (!this.previewLayer) return;
    this.previewLayer.removeChildren();
    const def = this.getSelectedCargo();
    if (!def || !this.previewOrigin) return;

    const cells = rotateVoxels(def.voxels, this.currentRotation).map((v) => ({
      x: this.previewOrigin!.x + v.x,
      y: this.previewOrigin!.y + v.y,
      z: this.previewOrigin!.z + v.z,
    }));

    const mat = new Laya.BlinnPhongMaterial();
    mat.albedoColor = this.previewValid
      ? new Laya.Color(0.18, 0.88, 0.42, 1)
      : new Laya.Color(0.92, 0.22, 0.20, 1);

    for (const c of cells) {
      const ghost = new Laya.MeshSprite3D(
        Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.94, CELL_SIZE * 0.24, CELL_SIZE * 0.94),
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
      if (this.activeModal !== "none") return;
      this.pointerDownPos = { x: e.stageX, y: e.stageY };
      this.isDraggingCamera = false;
    });

    Laya.stage.on(Laya.Event.MOUSE_MOVE, this, (e: Laya.Event) => {
      if (this.activeModal !== "none" || !this.pointerDownPos) return;
      const dx = e.stageX - this.pointerDownPos.x;
      const dy = e.stageY - this.pointerDownPos.y;
      if (!this.isDraggingCamera && Math.hypot(dx, dy) > 14) {
        this.isDraggingCamera = true;
      }
      if (this.isDraggingCamera) {
        this.pointerDownPos = { x: e.stageX, y: e.stageY };
        this.viewport.dragYaw(dx * 0.2);
        this.updateCameraTransform();
      }
    });

    Laya.stage.on(Laya.Event.MOUSE_UP, this, (e: Laya.Event) => {
      if (this.activeModal !== "none") {
        this.pointerDownPos = null;
        return;
      }
      const wasTap = this.pointerDownPos !== null && !this.isDraggingCamera;
      this.pointerDownPos = null;
      this.isDraggingCamera = false;
      if (wasTap) {
        this.handleBoatTap(e.stageX, e.stageY);
      }
    });
  }

  private handleBoatTap(stageX: number, stageY: number): void {
    const def = this.getSelectedCargo();
    if (!def) return;

    // Convert stage coordinates to camera viewport ray and intersect with target deck plane
    const ray = new Laya.Ray(new Laya.Vector3(), new Laya.Vector3());
    const pt = new Laya.Vector2(
      stageX * Laya.stage.clientScaleX,
      stageY * Laya.stage.clientScaleY
    );
    this.camera.viewportPointToRay(pt, ray);

    if (Math.abs(ray.direction.y) < 1e-4) return;
    const targetPlaneY =
      DECK_BASE_Y + (this.viewport.activeLayer ?? 0) * CELL_SIZE;
    const t = (targetPlaneY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return;

    const hitX = ray.origin.x + ray.direction.x * t;
    const hitZ = ray.origin.z + ray.direction.z * t;

    const hit = resolveGridHit(
      this.grid,
      def,
      this.currentRotation,
      { x: hitX, z: hitZ },
      CELL_SIZE,
      this.viewport.activeLayer
    );
    if (!hit) return;

    const sameAsCurrent =
      this.previewOrigin !== null &&
      this.previewOrigin.x === hit.origin.x &&
      this.previewOrigin.y === hit.origin.y &&
      this.previewOrigin.z === hit.origin.z;

    this.previewOrigin = hit.origin;
    this.previewValid = hit.check.ok;
    this.previewRejectReason = hit.check.reason ?? null;
    this.renderPlacementPreview();

    if (!hit.check.ok) {
      const reasonText = hit.check.reason ? REJECT_CN[hit.check.reason] : "此处不可放货";
      this.refreshHud(`不可落位：${reasonText}`);
      return;
    }

    // Tap the same highlighted green slot again -> immediate placement!
    if (sameAsCurrent) {
      this.confirmPlace();
    } else {
      this.refreshHud(`已选格(${hit.origin.x + 1},${hit.origin.z + 1},第${hit.origin.y + 1}层)，再点一次或点「装船」落位`);
    }
  }

  private makeBtn(
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    onClick: () => void,
    fontSize = 13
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
    btn.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => e.stopPropagation());
    btn.on(Laya.Event.MOUSE_UP, this, (e: Laya.Event) => e.stopPropagation());
    btn.on(Laya.Event.CLICK, this, (e: Laya.Event) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  private buildHud(): void {
    const W = Math.max(300, Laya.stage.width);
    const H = Math.max(560, Laya.stage.height);
    const pad = 10;
    const innerW = W - pad * 2;
    // Dynamically avoid WeChat top-right capsule button on real devices
    let topSafeY = 48;
    const g = globalThis as any;
    if (typeof g.wx !== "undefined" && typeof g.wx.getMenuButtonBoundingClientRect === "function") {
      try {
        const rect = g.wx.getMenuButtonBoundingClientRect();
        const sys = typeof g.wx.getSystemInfoSync === "function" ? g.wx.getSystemInfoSync() : null;
        const screenW = sys?.windowWidth || 390;
        if (rect && typeof rect.bottom === "number") {
          topSafeY = Math.max(48, Math.round((rect.bottom * W) / screenW) + 8);
        }
      } catch {
        topSafeY = 88;
      }
    }

    const hud = (this.hudRoot = new Laya.Sprite());
    hud.name = "DaqinHud";
    Laya.stage.addChild(hud);

    // Top row: Left title + Port button + Coins (kept away from top-right capsule by topSafeY)
    const portBtnW = 64;
    const coinsW = 92;
    const titleW = innerW - portBtnW - coinsW - 12;

    const title = (this.titleText = new Laya.Text());
    title.pos(pad, topSafeY);
    title.size(titleW, 30);
    title.fontSize = 13;
    title.bold = true;
    title.valign = "middle";
    title.color = "#f6ead4";
    title.bgColor = "#1f1a16";
    title.padding = [0, 6, 0, 6];
    hud.addChild(title);

    const coins = (this.coinsText = new Laya.Text());
    coins.pos(pad + titleW + 6, topSafeY);
    coins.size(coinsW, 30);
    coins.fontSize = 12;
    coins.bold = true;
    coins.align = "center";
    coins.valign = "middle";
    coins.color = "#f2c94c";
    coins.bgColor = "#2a2219";
    hud.addChild(coins);

    hud.addChild(
      this.makeBtn("咸阳港", pad + titleW + coinsW + 12, topSafeY, portBtnW, 30, "#6e3322", () => {
        this.openPortModal();
      }, 12)
    );

    // 1/2/3 Star stepped progress bar
    const barY = topSafeY + 36;
    const barW = innerW - 84; // Leave right room for visual balance compass
    this.starBarCanvas = new Laya.Sprite();
    this.starBarCanvas.pos(pad, barY);
    hud.addChild(this.starBarCanvas);

    const starLbl = (this.starLabelText = new Laya.Text());
    starLbl.pos(pad, barY + 18);
    starLbl.size(barW, 18);
    starLbl.fontSize = 11;
    starLbl.color = "#e8d6b3";
    hud.addChild(starLbl);

    // Visual 2D Balance Compass (Right side below top bar)
    this.compassCanvas = new Laya.Sprite();
    this.compassCanvas.pos(W - pad - 74, barY);
    hud.addChild(this.compassCanvas);

    // Toast / Feedback Banner (word-wrapped, never overflows)
    const toast = (this.toastText = new Laya.Text());
    toast.pos(pad, barY + 42);
    toast.size(barW, 36);
    toast.fontSize = 11;
    toast.wordWrap = true;
    toast.valign = "middle";
    toast.color = "#fff7e6";
    toast.bgColor = "#3d231c";
    toast.padding = [3, 6, 3, 6];
    hud.addChild(toast);

    // Bottom Responsive Control Deck (fits strictly inside innerW)
    const bottomH = 166;
    const bottomY = H - bottomH - 12;
    const gap = 6;

    // Row 1: 3 hand cards + 1 compact preview badge
    const previewW = 54;
    const cardW = Math.floor((innerW - previewW - gap * 3) / 3);
    this.handButtons = [];
    for (let i = 0; i < 3; i++) {
      const btn = this.makeBtn(
        `货${i + 1}`,
        pad + i * (cardW + gap),
        bottomY,
        cardW,
        52,
        "#3a2e25",
        () => {
          this.selectedSource = "hand";
          this.selectedIndex = i;
          this.pickDefaultPreviewOrigin();
          this.renderPlacementPreview();
          this.refreshHud();
        },
        11
      );
      this.handButtons.push(btn);
      hud.addChild(btn);
    }
    const prev = (this.previewBadgeText = new Laya.Text());
    prev.pos(pad + 3 * (cardW + gap), bottomY);
    prev.size(previewW, 52);
    prev.align = "center";
    prev.valign = "middle";
    prev.wordWrap = true;
    prev.fontSize = 10;
    prev.color = "#d6c5a5";
    prev.bgColor = "#241f1c";
    hud.addChild(prev);

    // Row 2: 4 equal action buttons (Rotate, Place, Layer, Undo)
    const row2Y = bottomY + 58;
    const btn4W = Math.floor((innerW - gap * 3) / 4);
    hud.addChild(
      this.makeBtn("旋转90°", pad, row2Y, btn4W, 44, "#6e3b23", () => {
        this.currentRotation = (((this.currentRotation + 90) % 360) as RotationY);
        if (this.previewOrigin) {
          const def = this.getSelectedCargo();
          if (def) {
            const chk = this.grid.canPlace(def, this.previewOrigin, this.currentRotation);
            this.previewValid = chk.ok;
            this.previewRejectReason = chk.reason ?? null;
          }
        } else {
          this.pickDefaultPreviewOrigin();
        }
        this.renderPlacementPreview();
        if (this.levelIndex === 0 && this.tutorialStep === 1) {
          this.tutorialStep = 2;
          this.refreshHud("引导③：达1星线后即可点「鸣锣启航」，也可多塞冲3星！");
        } else {
          this.refreshHud("已旋转90°");
        }
      }, 12)
    );

    this.placeButton = this.makeBtn("装船落位", pad + (btn4W + gap), row2Y, btn4W, 44, "#1f6f4a", () => {
      this.confirmPlace();
    }, 12);
    hud.addChild(this.placeButton);

    this.layerButton = this.makeBtn("全层视图", pad + 2 * (btn4W + gap), row2Y, btn4W, 44, "#4a4458", () => {
      const layer = this.viewport.cycleLayer();
      this.pickDefaultPreviewOrigin();
      this.renderAll();
      this.refreshHud(layer === null ? "已切回：全层显示" : `已切层：聚焦第 ${layer + 1} 层（上层已隐藏）`);
    }, 12);
    hud.addChild(this.layerButton);

    hud.addChild(
      this.makeBtn("撤回", pad + 3 * (btn4W + gap), row2Y, btn4W, 44, "#523a3a", () => {
        if (this.session.undoLast()) {
          this.pickDefaultPreviewOrigin();
          this.renderAll();
          this.refreshHud("已撤回上一步装船");
        }
      }, 12)
    );

    // Row 3: Dock, Extra Dock Ad, Depart
    const row3Y = row2Y + 50;
    const dockW = Math.floor(innerW * 0.30);
    const adW = Math.floor(innerW * 0.30);
    const depW = innerW - dockW - adW - gap * 2;

    this.dockButton = this.makeBtn("暂存码头", pad, row3Y, dockW, 46, "#5c4a2e", () => this.toggleDock(), 12);
    hud.addChild(this.dockButton);

    this.extraDockAdBtn = this.makeBtn("+浮桥(激励)", pad + dockW + gap, row3Y, adW, 46, "#3c5268", () => {
      if (this.session.useExtraDockAd()) {
        this.refreshHud("激励触发(占位)：临时浮桥+1格，本局可用2格暂存！");
      } else {
        this.refreshHud("本局临时浮桥激励已使用");
      }
    }, 11);
    hud.addChild(this.extraDockAdBtn);

    this.departButton = this.makeBtn("鸣锣启航", pad + dockW + adW + gap * 2, row3Y, depW, 46, "#443a36", () => {
      this.handleDepartClick();
    }, 14);
    hud.addChild(this.departButton);

    this.modalLayer = new Laya.Sprite();
    this.modalLayer.name = "ModalLayer";
    hud.addChild(this.modalLayer);
  }

  private drawStarProgressBar(score: number, targets: [number, number, number]): void {
    if (!this.starBarCanvas) return;
    const W = Math.max(300, Laya.stage.width);
    const barW = W - 20 - 84;
    const barH = 14;
    const maxVal = targets[2];
    const g = this.starBarCanvas.graphics;
    g.clear();

    // Track
    g.drawRect(0, 0, barW, barH, "#231d19", "#6e5a3a", 1);
    const ratio = Math.max(0, Math.min(1, score / maxVal));
    if (ratio > 0) {
      const fillColor = score >= targets[0] ? "#d9a441" : "#6b8e4e";
      g.drawRect(1, 1, Math.max(2, (barW - 2) * ratio), barH - 2, fillColor);
    }
    // 1/2/3 star tick markers
    for (const t of targets) {
      const x = Math.round((t / maxVal) * barW);
      g.drawLine(x, 0, x, barH, "#fff3d1", 2);
    }
    if (this.starLabelText) {
      this.starLabelText.text = `军功 ${score}  ★${targets[0]}  ★★${targets[1]}  ★★★${targets[2]}`;
    }
  }

  private drawBalanceCompass(rollMoment: number, pitchMoment: number, rollRatio: number, pitchRatio: number, status: string): void {
    if (!this.compassCanvas) return;
    const g = this.compassCanvas.graphics;
    g.clear();
    const cx = 36;
    const cy = 36;
    const rOuter = 34;

    // Outer critical ring (red tint), warning ring (amber), safe core (green)
    g.drawCircle(cx, cy, rOuter, "#2b1918", "#c84b31", 2);
    g.drawCircle(cx, cy, rOuter * 0.72, "#2e2718", "#d9a441", 1);
    g.drawCircle(cx, cy, rOuter * 0.45, "#192d22", "#3fb950", 1);

    // Crosshairs
    g.drawLine(cx - rOuter + 4, cy, cx + rOuter - 4, cy, "#5c5346", 1);
    g.drawLine(cx, cy - rOuter + 4, cx, cy + rOuter - 4, "#5c5346", 1);

    // Signed normalized dot position clamped strictly inside outer compass circle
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

  private confirmPlace(): void {
    if (!this.previewOrigin || !this.previewValid) {
      const reason = this.previewRejectReason ? REJECT_CN[this.previewRejectReason] : "请先点击船舱绿色落点";
      this.refreshHud(`无法装船：${reason}`);
      return;
    }
    const res =
      this.selectedSource === "dock"
        ? this.session.placeFromDock(this.selectedIndex, this.previewOrigin, this.currentRotation)
        : this.session.placeFromHand(this.selectedIndex, this.previewOrigin, this.currentRotation);
    if (!res.ok) {
      this.refreshHud(`无法装船：${res.reason ? REJECT_CN[res.reason] : ""}`);
      return;
    }

    this.selectedSource = "hand";
    this.selectedIndex = 0;
    this.pickDefaultPreviewOrigin();
    this.renderAll();

    const snap = this.session.getState();
    let msg = "装船成功！";
    if (snap.score.triggeredSynergies.length > this.lastSynergyCount) {
      const latest = snap.score.triggeredSynergies[snap.score.triggeredSynergies.length - 1];
      msg = `触发羁绊【${latest}】！军功加成 +${snap.score.synergyBonus}`;
    } else if (snap.score.moisturePenalty > this.lastMoisturePenalty) {
      msg = `注意：怕潮货件放在水线底层，受潮扣分 -${snap.score.moisturePenalty}！`;
    } else if (this.levelIndex === 0 && this.tutorialStep === 0) {
      this.tutorialStep = 1;
      msg = "引导②：干得好！可点「旋转90°」或左右滑屏观察3D重心";
    }
    this.lastSynergyCount = snap.score.triggeredSynergies.length;
    this.lastMoisturePenalty = snap.score.moisturePenalty;

    if (snap.balance.status === "capsized") {
      this.refreshHud("漕船倾覆！请选择救场方式");
      this.openCapsizeModal();
    } else if (snap.balance.status === "critical") {
      this.refreshHud("危急倾斜！下步必须放对侧配平，否则翻船！");
    } else {
      this.refreshHud(msg);
    }
  }

  private toggleDock(): void {
    const snap = this.session.getState();
    if (this.selectedSource === "hand" && snap.dock.length < snap.dockCapacity) {
      if (this.session.stashToDock(this.selectedIndex)) {
        this.pickDefaultPreviewOrigin();
        this.renderPlacementPreview();
        this.refreshHud("已暂存至临时码头");
        return;
      }
    }
    if (snap.dock.length > 0) {
      this.selectedSource = "dock";
      this.selectedIndex = 0;
      this.pickDefaultPreviewOrigin();
      this.renderPlacementPreview();
      this.refreshHud("已选中码头暂存货件，点船格装船");
    } else {
      this.refreshHud("码头已满，可点「+浮桥(激励)」扩容");
    }
  }

  private handleDepartClick(): void {
    if (!this.session.canDepart()) {
      const target1 = CHAPTER1_DATA.levels[this.levelIndex].starTargets[0];
      this.refreshHud(`尚未达到 1 星线(${target1})，请继续装船`);
      return;
    }
    this.openResultModal();
  }

  private closeModal(): void {
    this.activeModal = "none";
    this.modalLayer?.removeChildren();
  }

  private createModalCard(title: string, height: number): { card: Laya.Sprite; w: number } {
    const W = Math.max(300, Laya.stage.width);
    const H = Math.max(560, Laya.stage.height);
    const layer = this.modalLayer!;
    layer.removeChildren();

    const mask = new Laya.Sprite();
    mask.size(W, H);
    mask.graphics.drawRect(0, 0, W, H, "rgba(0,0,0,0.68)");
    mask.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => e.stopPropagation());
    mask.on(Laya.Event.MOUSE_UP, this, (e: Laya.Event) => e.stopPropagation());
    layer.addChild(mask);

    const cardW = W - 36;
    const card = new Laya.Sprite();
    card.pos(18, Math.max(70, Math.round((H - height) / 2)));
    card.size(cardW, height);
    card.graphics.drawRect(0, 0, cardW, height, "#1f1916", "#d4af37", 2);
    layer.addChild(card);

    const hdr = new Laya.Text();
    hdr.text = title;
    hdr.pos(12, 12);
    hdr.size(cardW - 24, 30);
    hdr.align = "center";
    hdr.valign = "middle";
    hdr.fontSize = 17;
    hdr.bold = true;
    hdr.color = "#f2c94c";
    card.addChild(hdr);

    return { card, w: cardW };
  }

  private commitSessionAndAdvance(result: SessionResult, goNext: boolean): void {
    const relics = this.grid
      .getPlaced()
      .filter((p) => p.definition.tags.includes("relic"))
      .map((p) => p.definition.id);
    this.store.recordResult(result, relics);
    this.closeModal();
    if (goNext) {
      this.loadLevel(this.levelIndex + 1);
    } else {
      this.openPortModal();
    }
  }

  private openResultModal(): void {
    this.activeModal = "result";
    const previewRes = this.session.depart(false);
    const { card, w } = this.createModalCard("鸣锣启航 · 军需结算", 310);

    const starsStr = "★".repeat(previewRes.stars) + "☆".repeat(3 - previewRes.stars);
    const body = new Laya.Text();
    body.pos(16, 50);
    body.size(w - 32, 130);
    body.fontSize = 13;
    body.wordWrap = true;
    body.leading = 6;
    body.color = "#f6ead4";
    body.text = [
      `通关评价：${starsStr}（${previewRes.stars}星）`,
      `基础军功：+${previewRes.score.baseTotal}`,
      `羁绊加成：+${previewRes.score.synergyBonus}${previewRes.score.triggeredSynergies.length ? ` (${previewRes.score.triggeredSynergies.join("、")})` : ""}`,
      `受潮折损：-${previewRes.score.moisturePenalty}`,
      `实得军功 & 半两钱：+${previewRes.earnedMerit}`,
    ].join("\n");
    card.addChild(body);

    const btnW = w - 32;
    card.addChild(
      this.makeBtn(`看激励双倍军功 (+${previewRes.earnedMerit * 2})`, 16, 190, btnW, 40, "#b86b1b", () => {
        this.commitSessionAndAdvance(this.session.depart(true), true);
      }, 13)
    );
    const halfW = Math.floor((btnW - 8) / 2);
    card.addChild(
      this.makeBtn("前往下一关", 16, 242, halfW, 44, "#1f6f4a", () => {
        this.commitSessionAndAdvance(previewRes, true);
      }, 13)
    );
    card.addChild(
      this.makeBtn("返回咸阳港", 16 + halfW + 8, 242, halfW, 44, "#6e3322", () => {
        this.commitSessionAndAdvance(previewRes, false);
      }, 13)
    );
  }

  private openCapsizeModal(): void {
    this.activeModal = "capsize";
    const { card, w } = this.createModalCard("漕船倾覆 · 紧急救场", 260);
    const body = new Laya.Text();
    body.pos(16, 52);
    body.size(w - 32, 54);
    body.fontSize = 13;
    body.wordWrap = true;
    body.color = "#f6ead4";
    body.text = "船体重心连续超限发生倾覆！你可以撤回、触发整备重排救场，或带走30%保底军功重整。";
    card.addChild(body);

    const btnW = w - 32;
    card.addChild(
      this.makeBtn("整备重排(激励占位 · 卸下最近2件)", 16, 114, btnW, 40, "#b86b1b", () => {
        if (this.session.useRescueReorganizeAd()) {
          this.closeModal();
          this.pickDefaultPreviewOrigin();
          this.renderAll();
          this.refreshHud("救场成功：已卸下最近2件货并恢复平稳！");
        } else {
          this.refreshHud("本局整备重排次数已用完");
        }
      }, 12)
    );
    const halfW = Math.floor((btnW - 8) / 2);
    card.addChild(
      this.makeBtn("撤回上步", 16, 166, halfW, 42, "#31546b", () => {
        this.session.undoLast();
        this.closeModal();
        this.pickDefaultPreviewOrigin();
        this.renderAll();
        this.refreshHud("已撤回上一步");
      }, 13)
    );
    card.addChild(
      this.makeBtn("30%保底重开", 16 + halfW + 8, 166, halfW, 42, "#6e3322", () => {
        const fb = this.session.abandonWithFallback();
        this.store.recordResult(fb, []);
        this.loadLevel(this.levelIndex);
        this.refreshHud(`已保底结算 +${fb.earnedMerit} 半两钱，重新装船！`);
      }, 12)
    );
  }

  private openPortModal(): void {
    this.activeModal = "port";
    const save = this.store.getData();
    const { card, w } = this.createModalCard("咸阳港口 · 船坞升级与选关", 390);

    const summary = new Laya.Text();
    summary.pos(14, 48);
    summary.size(w - 28, 26);
    summary.fontSize = 12;
    summary.color = "#e8d6b3";
    summary.text = `半两钱：${save.coins} | 累计军功：${save.merit} | 珍宝图鉴：${save.unlockedRelics.length}/8`;
    card.addChild(summary);

    // 3 full upgrade buttons
    const upgs: Array<{ kind: UpgradeKind; label: string }> = [
      { kind: "stability", label: `船体稳性 Lv.${save.upgrades.stability} (+15%抗倾)` },
      { kind: "dock", label: `临时栈桥 Lv.${save.upgrades.dock} (+1暂存格)` },
      { kind: "merit", label: `军功加成 Lv.${save.upgrades.merit} (+10%收益)` },
    ];
    upgs.forEach((u, idx) => {
      const cost = this.store.getUpgradeCost(u.kind);
      const text = cost === null ? `${u.label} [已满级]` : `${u.label}  花费${cost}钱`;
      const canBuy = cost !== null && save.coins >= cost;
      card.addChild(
        this.makeBtn(text, 14, 82 + idx * 44, w - 28, 38, canBuy ? "#1f6f4a" : "#3a332e", () => {
          if (this.store.purchaseUpgrade(u.kind)) {
            this.openPortModal();
          }
        }, 12)
      );
    });

    // Level selector (1-1 to 1-5 with earned stars)
    const lvLbl = new Laya.Text();
    lvLbl.pos(14, 222);
    lvLbl.size(w - 28, 22);
    lvLbl.fontSize = 12;
    lvLbl.bold = true;
    lvLbl.color = "#f2c94c";
    lvLbl.text = "第1章 · 商鞅立木（选择关卡出航）";
    card.addChild(lvLbl);

    const gap = 6;
    const lvW = Math.floor((w - 28 - gap * 4) / 5);
    CHAPTER1_DATA.levels.forEach((lv, idx) => {
      const st = save.levelStars[lv.id] ?? 0;
      const starMark = st > 0 ? "★".repeat(st) : "未通";
      card.addChild(
        this.makeBtn(`1-${idx + 1}\n${starMark}`, 14 + idx * (lvW + gap), 248, lvW, 56, idx === this.levelIndex ? "#8a4b24" : "#3a2e25", () => {
          this.loadLevel(idx);
        }, 11)
      );
    });

    card.addChild(
      this.makeBtn("返回装船", 14, 326, w - 28, 44, "#6e3322", () => {
        this.closeModal();
        this.refreshHud();
      }, 14)
    );
  }

  private refreshHud(message?: string): void {
    const snap = this.session.getState();
    const level = CHAPTER1_DATA.levels[this.levelIndex];
    const save = this.store.getData();

    if (this.titleText) {
      this.titleText.text = `1-${this.levelIndex + 1} ${level.title}`;
    }
    if (this.coinsText) {
      this.coinsText.text = `半两 ${save.coins}`;
    }
    this.drawStarProgressBar(snap.score.finalScore, level.starTargets);
    this.drawBalanceCompass(
      snap.balance.rollMoment,
      snap.balance.pitchMoment,
      snap.balance.rollRatio,
      snap.balance.pitchRatio,
      snap.balance.status
    );

    if (message && this.toastText) {
      this.toastText.text = message;
    }

    for (let i = 0; i < 3; i++) {
      const btn = this.handButtons[i];
      const item = snap.hand[i];
      if (!btn) continue;
      if (item) {
        const badge = getCargoVisualSpec(item).tagBadge;
        const selected = this.selectedSource === "hand" && this.selectedIndex === i;
        btn.text = `${selected ? "▶" : ""}${item.name}${badge ? `[${badge}]` : ""}\n重${item.weight} 功${item.baseScore}`;
        btn.bgColor = selected ? "#8a4b24" : "#3a2e25";
      } else {
        btn.text = "（空）";
        btn.bgColor = "#24201d";
      }
    }

    if (this.previewBadgeText) {
      this.previewBadgeText.text = `下件\n${snap.nextPreview ? snap.nextPreview.name.slice(0, 4) : "无"}`;
    }
    if (this.dockButton) {
      const dockSelected = this.selectedSource === "dock";
      this.dockButton.text = `码头(${snap.dock.length}/${snap.dockCapacity})`;
      this.dockButton.bgColor = dockSelected ? "#8a4b24" : "#5c4a2e";
    }
    if (this.extraDockAdBtn) {
      this.extraDockAdBtn.bgColor = snap.extraDockAdUsed ? "#2a2d30" : "#3c5268";
    }
    if (this.layerButton) {
      this.layerButton.text =
        this.viewport.activeLayer === null
          ? "全层视图"
          : `聚焦第${this.viewport.activeLayer + 1}层`;
    }
    if (this.placeButton) {
      this.placeButton.bgColor = this.previewValid ? "#1f6f4a" : "#6e2c2a";
    }
    if (this.departButton) {
      this.departButton.bgColor = snap.canDepart ? "#b83227" : "#443a36";
    }
  }
}
