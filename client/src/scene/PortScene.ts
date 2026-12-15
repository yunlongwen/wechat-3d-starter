import { SoundFX } from "../audio/SoundFX";
import { BalanceSolver } from "../core/BalanceSolver";
import { CargoGrid, rotateVoxels } from "../core/CargoGrid";
import { SaveStore } from "../core/SaveStore";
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
import { FloatingTextManager } from "../ui/FloatingText";
import { GameModals } from "../ui/GameModals";
import { HudPanel } from "../ui/HudPanel";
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

interface PopAnim {
  node: Laya.Sprite3D;
  elapsed: number;
  duration: number;
}

export class PortScene {
  private readonly scene: Laya.Scene3D;
  private readonly camera: Laya.Camera;
  private readonly store = new SaveStore();
  private readonly sfx = new SoundFX();
  private readonly catalog = new Map<string, CargoDefinition>();

  private boatRoot: Laya.Sprite3D | null = null;
  private cargoLayer: Laya.Sprite3D | null = null;
  private previewLayer: Laya.Sprite3D | null = null;
  private qinBannerNode: Laya.Sprite3D | null = null;

  private uiRoot!: Laya.Sprite;
  private hud!: HudPanel;
  private floats!: FloatingTextManager;
  private modals!: GameModals;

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
  private lastSynergyCount = 0;
  private lastMoisturePenalty = 0;
  private tutorialStep = 0;

  private animTime = 0;
  private bobImpulse = 0;
  private departingTimer = -1;
  private popAnims: PopAnim[] = [];
  private latestPlacedId: string | null = null;

  constructor(scene: Laya.Scene3D, camera: Laya.Camera) {
    this.scene = scene;
    this.camera = camera;
    for (const def of CHAPTER1_DATA.cargoCatalog) {
      this.catalog.set(def.id, def);
    }
  }

  start(): void {
    this.setupDaqinEnvironment();
    this.setupUi();
    this.loadLevel(0);
    this.bindInput();
    Laya.stage.on(Laya.Event.RESIZE, this, this.onResize);
    Laya.timer.frameLoop(1, this, this.onFrame);
  }

  destroy(): void {
    Laya.timer.clear(this, this.onFrame);
    Laya.stage.offAllCaller(this);
    this.boatRoot?.destroy();
    this.uiRoot?.destroy();
  }

  private onResize(): void {
    this.hud.rebuildLayout();
    this.refreshHud();
  }

  private setupUi(): void {
    this.uiRoot = new Laya.Sprite();
    this.uiRoot.name = "DaqinUiRoot";
    Laya.stage.addChild(this.uiRoot);

    this.hud = new HudPanel(this.uiRoot, {
      onSelectHand: (i) => {
        this.selectedSource = "hand";
        this.selectedIndex = i;
        this.pickDefaultPreviewOrigin();
        this.renderPlacementPreview();
        this.refreshHud();
      },
      onRotate: () => this.handleRotate(),
      onConfirmPlace: () => this.confirmPlace(),
      onCycleLayer: () => this.handleCycleLayer(),
      onUndo: () => this.handleUndo(),
      onToggleDock: () => this.toggleDock(),
      onExtraDockAd: () => this.handleExtraDockAd(),
      onDepart: () => this.handleDepartClick(),
      onOpenPort: () => this.openPortModal(),
      onToggleMute: () => {
        this.sfx.toggleMute();
        this.refreshHud(this.sfx.muted ? "已静音" : "已开启国风音效与震动");
      },
    });
    this.floats = new FloatingTextManager(this.uiRoot);
    this.modals = new GameModals(this.uiRoot);
  }

  private setupDaqinEnvironment(): void {
    this.scene.ambientColor = new Laya.Color(0.76, 0.71, 0.64, 1);
    this.camera.clearColor = new Laya.Color(0.10, 0.15, 0.20, 1);
    this.camera.fieldOfView = 44;
    this.updateCameraTransform();

    // Wei River water plane
    const water = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createPlane(48, 48, 1, 1), "WeiRiver");
    const waterMat = new Laya.BlinnPhongMaterial();
    waterMat.albedoColor = new Laya.Color(0.08, 0.24, 0.30, 1);
    water.meshRenderer.material = waterMat;
    this.scene.addChild(water);

    // Wei Riverbank + Miniature Qin Watchtowers & Pier Pilings for strong historical atmosphere
    const earthMat = new Laya.BlinnPhongMaterial();
    earthMat.albedoColor = new Laya.Color(0.24, 0.21, 0.16, 1);
    const bank = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(36, 0.9, 4.0), "WeiBank");
    bank.meshRenderer.material = earthMat;
    bank.transform.position = new Laya.Vector3(0, 0.25, -8.5);
    this.scene.addChild(bank);

    const roofMat = new Laya.BlinnPhongMaterial();
    roofMat.albedoColor = new Laya.Color(0.14, 0.13, 0.13, 1);
    const crimsonMat = new Laya.BlinnPhongMaterial();
    crimsonMat.albedoColor = new Laya.Color(0.58, 0.15, 0.13, 1);
    const goldMat = new Laya.BlinnPhongMaterial();
    goldMat.albedoColor = new Laya.Color(0.84, 0.68, 0.24, 1);

    for (const tx of [-3.6, 3.6]) {
      const tower = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1.2, 1.9, 1.2), "QinTower");
      tower.meshRenderer.material = earthMat;
      tower.transform.position = new Laya.Vector3(tx, 1.05, -4.6);
      this.scene.addChild(tower);

      const roof = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1.7, 0.3, 1.7), "QinRoof");
      roof.meshRenderer.material = roofMat;
      roof.transform.position = new Laya.Vector3(tx, 2.15, -4.6);
      this.scene.addChild(roof);

      const lantern = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.24, 0.32, 0.24), "Lantern");
      lantern.meshRenderer.material = goldMat;
      lantern.transform.position = new Laya.Vector3(tx, 1.78, -3.9);
      this.scene.addChild(lantern);
    }

    // Wooden dock pier on port side
    const pier = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1.8, 0.35, 5.2), "Pier");
    pier.meshRenderer.material = crimsonMat;
    pier.transform.position = new Laya.Vector3(-4.0, 0.2, 0);
    this.scene.addChild(pier);
  }

  private updateCameraTransform(): void {
    const yawRad = ((this.viewport?.yawDeg ?? 0) * Math.PI) / 180;
    const radius = 10.6;
    const x = Math.sin(yawRad) * radius;
    const z = Math.cos(yawRad) * radius;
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
    this.departingTimer = -1;
    this.latestPlacedId = null;
    this.modals.close();
    this.floats.clear();

    this.rebuildBoatScene();
    this.pickDefaultPreviewOrigin();
    this.renderAll();

    const tip =
      this.levelIndex === 0 && this.tutorialStep === 0
        ? "引导①：点击船舱网格选位，再点绿色格或「装船落位」"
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

    const hullMat = new Laya.BlinnPhongMaterial();
    hullMat.albedoColor = new Laya.Color(0.20, 0.14, 0.11, 1);
    const hull = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(hullW, DECK_BASE_Y, hullL), "Hull");
    hull.meshRenderer.material = hullMat;
    hull.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y / 2, 0);
    root.addChild(hull);

    // Symmetrical pointed Qin bow lowered slightly below deck top to eliminate Z-fighting completely
    const bowMat = new Laya.BlinnPhongMaterial();
    bowMat.albedoColor = new Laya.Color(0.56, 0.15, 0.13, 1);
    const bowSide = (hullW - 0.06) / Math.SQRT2;
    const bowH = DECK_BASE_Y - 0.06;
    const bow = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(bowSide, bowH, bowSide), "Bow");
    bow.meshRenderer.material = bowMat;
    bow.transform.localPosition = new Laya.Vector3(0, bowH / 2, -hullL / 2);
    bow.transform.localRotationEuler = new Laya.Vector3(0, 45, 0);
    root.addChild(bow);

    const goldMat = new Laya.BlinnPhongMaterial();
    goldMat.albedoColor = new Laya.Color(0.84, 0.68, 0.24, 1);
    const prowOrnament = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.16, 0.5, 0.16), "ProwGold");
    prowOrnament.meshRenderer.material = goldMat;
    prowOrnament.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y + 0.25, -hullL / 2 - hullW * 0.48);
    root.addChild(prowOrnament);

    // Stern + Qin black-and-gold war banner on mast
    const stern = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(hullW * 0.85, 0.36, 0.32), "Stern");
    stern.meshRenderer.material = bowMat;
    stern.transform.localPosition = new Laya.Vector3(0, 0.58, hullL / 2 + 0.08);
    root.addChild(stern);

    const mast = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(0.05, 1.8, 8), "Mast");
    mast.meshRenderer.material = hullMat;
    mast.transform.localPosition = new Laya.Vector3(hullW * 0.35, 1.35, hullL / 2 + 0.08);
    root.addChild(mast);

    const banner = (this.qinBannerNode = new Laya.Sprite3D("QinBannerPivot"));
    banner.transform.localPosition = new Laya.Vector3(hullW * 0.35, 2.05, hullL / 2 + 0.08);
    const flagMat = new Laya.BlinnPhongMaterial();
    flagMat.albedoColor = new Laya.Color(0.12, 0.11, 0.11, 1);
    const flag = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.75, 0.42, 0.04), "QinFlag");
    flag.meshRenderer.material = flagMat;
    flag.transform.localPosition = new Laya.Vector3(0.38, 0, 0);
    banner.addChild(flag);
    const flagTrim = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.75, 0.07, 0.05), "QinFlagGold");
    flagTrim.meshRenderer.material = goldMat;
    flagTrim.transform.localPosition = new Laya.Vector3(0.38, -0.18, 0);
    banner.addChild(flagTrim);
    root.addChild(banner);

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

    // Crisp W x L deck grid lines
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
    if (this.selectedSource === "dock") return snap.dock[this.selectedIndex] ?? null;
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
      const cx = (this.grid.dimensions.width - 1) / 2;
      const cz = (this.grid.dimensions.length - 1) / 2;
      validList.sort((a, b) => (a.x - cx) ** 2 + (a.z - cz) ** 2 + a.y * 0.5 - ((b.x - cx) ** 2 + (b.z - cz) ** 2 + b.y * 0.5));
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
    this.popAnims.length = 0;
    const activeLayer = this.viewport.activeLayer;
    for (const item of this.grid.getPlaced()) {
      const maxY = Math.max(...item.occupiedCells.map((c) => c.y));
      if (activeLayer !== null && maxY > activeLayer) continue;
      this.spawnDaqinCargoVisual(item, item.instanceId === this.latestPlacedId);
    }
  }

  private spawnDaqinCargoVisual(item: PlacedCargo, animatePop: boolean): void {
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
        const body = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.34, CELL_SIZE * 0.78, 12), "Jar");
        body.meshRenderer.material = mainMat;
        cellNode.addChild(body);
        const lid = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.24, CELL_SIZE * 0.14, 12), "Lid");
        lid.meshRenderer.material = accMat;
        lid.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * 0.42, 0);
        cellNode.addChild(lid);
      } else if (id === "bronze_ding") {
        const body = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.86, CELL_SIZE * 0.66, CELL_SIZE * 0.86), "Ding");
        body.meshRenderer.material = mainMat;
        body.transform.localPosition = new Laya.Vector3(0, 0.04, 0);
        cellNode.addChild(body);
        const rim = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.92, CELL_SIZE * 0.12, CELL_SIZE * 0.92), "DingRim");
        rim.meshRenderer.material = accMat;
        rim.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * 0.36, 0);
        cellNode.addChild(rim);
      } else if (id === "bamboo_scrolls") {
        const roll = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(CELL_SIZE * 0.28, CELL_SIZE * 0.86, 10), "Scroll");
        roll.meshRenderer.material = mainMat;
        roll.transform.localRotationEuler = new Laya.Vector3(0, 0, 90);
        cellNode.addChild(roll);
        const tie = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.16, CELL_SIZE * 0.62, CELL_SIZE * 0.62), "Tie");
        tie.meshRenderer.material = accMat;
        cellNode.addChild(tie);
      } else {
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

      if (animatePop) {
        cellNode.transform.localScale = new Laya.Vector3(0.65, 0.65, 0.65);
        this.popAnims.push({ node: cellNode, elapsed: 0, duration: 0.24 });
      }
      this.cargoLayer.addChild(cellNode);
    }
  }

  private renderPlacementPreview(): void {
    if (!this.previewLayer) return;
    this.previewLayer.removeChildren();
    const def = this.getSelectedCargo();
    if (!def || !this.previewOrigin || this.departingTimer >= 0) return;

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
    const dt = Math.min(0.05, (Laya.timer.delta || 16) / 1000);
    this.animTime += dt;
    this.floats.update(dt);

    // Subtle Qin flag wave
    if (this.qinBannerNode) {
      this.qinBannerNode.transform.localRotationEuler = new Laya.Vector3(0, Math.sin(this.animTime * 4.5) * 14, 0);
    }

    // Pop-in elastic scale animation on newly placed cargo
    for (let i = this.popAnims.length - 1; i >= 0; i--) {
      const anim = this.popAnims[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const scale = t < 0.7 ? 0.65 + (t / 0.7) * 0.45 : 1.1 - ((t - 0.7) / 0.3) * 0.1;
      anim.node.transform.localScale = new Laya.Vector3(scale, scale, scale);
      if (t >= 1) this.popAnims.splice(i, 1);
    }

    if (!this.boatRoot || !this.session) return;

    // Departing sail-out short animation
    if (this.departingTimer >= 0) {
      this.departingTimer += dt;
      const zOff = -this.departingTimer * 4.2;
      this.boatRoot.transform.position = new Laya.Vector3(0, Math.sin(this.animTime * 5) * 0.04, zOff);
      if (this.departingTimer >= 0.65) {
        this.departingTimer = -1;
        this.openResultModal();
      }
      return;
    }

    // Gentle Wei River bob + placement dip impulse
    this.bobImpulse *= 0.85;
    const yBob = Math.sin(this.animTime * 2.2) * 0.035 - this.bobImpulse;
    this.boatRoot.transform.position = new Laya.Vector3(0, yBob, 0);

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
      if (this.modals.active !== "none" || this.departingTimer >= 0) return;
      this.pointerDownPos = { x: e.stageX, y: e.stageY };
      this.isDraggingCamera = false;
    });

    Laya.stage.on(Laya.Event.MOUSE_MOVE, this, (e: Laya.Event) => {
      if (this.modals.active !== "none" || !this.pointerDownPos) return;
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
      if (this.modals.active !== "none") {
        this.pointerDownPos = null;
        return;
      }
      const wasTap = this.pointerDownPos !== null && !this.isDraggingCamera;
      this.pointerDownPos = null;
      this.isDraggingCamera = false;
      if (wasTap) this.handleBoatTap(e.stageX, e.stageY);
    });
  }

  private handleBoatTap(stageX: number, stageY: number): void {
    const def = this.getSelectedCargo();
    if (!def) return;

    const ray = new Laya.Ray(new Laya.Vector3(), new Laya.Vector3());
    const pt = new Laya.Vector2(stageX * Laya.stage.clientScaleX, stageY * Laya.stage.clientScaleY);
    this.camera.viewportPointToRay(pt, ray);

    if (Math.abs(ray.direction.y) < 1e-4) return;
    const targetPlaneY = DECK_BASE_Y + (this.viewport.activeLayer ?? 0) * CELL_SIZE;
    const t = (targetPlaneY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return;

    const hit = resolveGridHit(
      this.grid,
      def,
      this.currentRotation,
      { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t },
      CELL_SIZE,
      this.viewport.activeLayer
    );
    if (!hit) return;

    const same =
      this.previewOrigin !== null &&
      this.previewOrigin.x === hit.origin.x &&
      this.previewOrigin.y === hit.origin.y &&
      this.previewOrigin.z === hit.origin.z;

    this.previewOrigin = hit.origin;
    this.previewValid = hit.check.ok;
    this.previewRejectReason = hit.check.reason ?? null;
    this.renderPlacementPreview();

    if (!hit.check.ok) {
      this.sfx.play("warning");
      const reasonText = hit.check.reason ? REJECT_CN[hit.check.reason] : "此处不可放货";
      this.floats.spawn(reasonText, Laya.stage.width / 2, Laya.stage.height * 0.42, "#ff6b6b", 15);
      this.refreshHud(`不可落位：${reasonText}`);
      return;
    }

    if (same) {
      this.confirmPlace();
    } else {
      this.refreshHud(`已选格(${hit.origin.x + 1},${hit.origin.z + 1},第${hit.origin.y + 1}层)，再点一次或点「装船」落位`);
    }
  }

  private handleRotate(): void {
    this.sfx.play("rotate");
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
      this.refreshHud("引导③：达1星线即可「鸣锣启航」，也可冲3星！");
    } else {
      this.refreshHud("已旋转90°");
    }
  }

  private handleCycleLayer(): void {
    const layer = this.viewport.cycleLayer();
    this.pickDefaultPreviewOrigin();
    this.renderAll();
    this.refreshHud(layer === null ? "已切回：全层显示" : `聚焦第 ${layer + 1} 层（上层已隐藏）`);
  }

  private handleUndo(): void {
    if (this.session.undoLast()) {
      this.latestPlacedId = null;
      this.pickDefaultPreviewOrigin();
      this.renderAll();
      this.refreshHud("已撤回上一步装船");
    }
  }

  private handleExtraDockAd(): void {
    if (this.session.useExtraDockAd()) {
      this.sfx.play("synergy");
      this.floats.spawn("临时浮桥 +1格！", Laya.stage.width / 2, Laya.stage.height * 0.46, "#63d2ff", 16);
      this.refreshHud("激励触发(占位)：临时浮桥+1格，本局可用2格暂存！");
    } else {
      this.refreshHud("本局临时浮桥激励已使用");
    }
  }

  private confirmPlace(): void {
    if (!this.previewOrigin || !this.previewValid) {
      this.sfx.play("warning");
      const reason = this.previewRejectReason ? REJECT_CN[this.previewRejectReason] : "请先点击船舱绿色落点";
      this.refreshHud(`无法装船：${reason}`);
      return;
    }
    const def = this.getSelectedCargo();
    const res =
      this.selectedSource === "dock"
        ? this.session.placeFromDock(this.selectedIndex, this.previewOrigin, this.currentRotation)
        : this.session.placeFromHand(this.selectedIndex, this.previewOrigin, this.currentRotation);
    if (!res.ok || !res.placed) {
      this.refreshHud(`无法装船：${res.reason ? REJECT_CN[res.reason] : ""}`);
      return;
    }

    this.latestPlacedId = res.placed.instanceId;
    this.bobImpulse = def && def.tags.includes("heavy") ? 0.16 : 0.07;
    this.sfx.play(def && def.tags.includes("heavy") ? "place_heavy" : "place_wood");

    this.selectedSource = "hand";
    this.selectedIndex = 0;
    this.pickDefaultPreviewOrigin();
    this.renderAll();

    const cx = Laya.stage.width / 2;
    const cy = Laya.stage.height * 0.45;
    if (def) {
      this.floats.spawn(`+${def.baseScore} 军功`, cx, cy, "#7bed9f", 16);
    }

    const snap = this.session.getState();
    let msg = "装船成功！";
    if (snap.score.triggeredSynergies.length > this.lastSynergyCount) {
      const latest = snap.score.triggeredSynergies[snap.score.triggeredSynergies.length - 1];
      this.sfx.play("synergy");
      this.floats.spawn(`羁绊【${latest}】+${snap.score.synergyBonus}!`, cx, cy - 34, "#ffd32a", 18);
      msg = `触发羁绊【${latest}】！军功加成 +${snap.score.synergyBonus}`;
    } else if (snap.score.moisturePenalty > this.lastMoisturePenalty) {
      const diff = snap.score.moisturePenalty - this.lastMoisturePenalty;
      this.sfx.play("warning");
      this.floats.spawn(`水线受潮 -${diff}`, cx, cy - 30, "#ff6b6b", 16);
      msg = `注意：怕潮货件放水线底层，受潮扣分 -${diff}！`;
    } else if (this.levelIndex === 0 && this.tutorialStep === 0) {
      this.tutorialStep = 1;
      msg = "引导②：干得好！可点「旋转90°」或左右滑屏观察3D重心";
    }
    this.lastSynergyCount = snap.score.triggeredSynergies.length;
    this.lastMoisturePenalty = snap.score.moisturePenalty;

    if (snap.balance.status === "capsized") {
      this.sfx.play("warning");
      this.refreshHud("漕船倾覆！请选择救场方式");
      this.openCapsizeModal();
    } else if (snap.balance.status === "critical") {
      this.sfx.play("warning");
      this.floats.spawn("危急倾斜！下步必配平", cx, cy - 60, "#ff4757", 17);
      this.refreshHud("危急倾斜！下步必须放对侧配平，否则翻船！");
    } else {
      this.refreshHud(msg);
    }
  }

  private toggleDock(): void {
    const snap = this.session.getState();
    if (this.selectedSource === "hand" && snap.dock.length < snap.dockCapacity) {
      if (this.session.stashToDock(this.selectedIndex)) {
        this.sfx.play("rotate");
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
    if (this.departingTimer >= 0) return;
    if (!this.session.canDepart()) {
      this.sfx.play("warning");
      const target1 = CHAPTER1_DATA.levels[this.levelIndex].starTargets[0];
      this.refreshHud(`尚未达到 1 星线(${target1})，请继续装船`);
      return;
    }
    this.sfx.play("gong_depart");
    this.floats.spawn("鸣锣启航！破浪出关！", Laya.stage.width / 2, Laya.stage.height * 0.42, "#ffd32a", 20);
    this.departingTimer = 0;
    this.renderPlacementPreview();
    this.refreshHud("鸣锣启航！大秦漕船驶离渭水港…");
  }

  private commitSessionAndAdvance(result: SessionResult, goNext: boolean): void {
    // Record all placed cargo types so players can steadily light up the 8-item Daqin Relic Catalog
    const placedIds = Array.from(new Set(this.grid.getPlaced().map((p) => p.definition.id)));
    this.store.recordResult(result, placedIds);
    this.modals.close();
    if (goNext) {
      this.loadLevel(this.levelIndex + 1);
    } else {
      this.openPortModal();
    }
  }

  private openResultModal(): void {
    const previewRes = this.session.depart(false);
    this.modals.openResult(previewRes, {
      onDoubleAd: () => this.commitSessionAndAdvance(this.session.depart(true), true),
      onNextLevel: () => this.commitSessionAndAdvance(previewRes, true),
      onGoPort: () => this.commitSessionAndAdvance(previewRes, false),
    });
  }

  private openCapsizeModal(): void {
    this.modals.openCapsize({
      onRescueAd: () => {
        if (this.session.useRescueReorganizeAd()) {
          this.sfx.play("synergy");
          this.modals.close();
          this.latestPlacedId = null;
          this.pickDefaultPreviewOrigin();
          this.renderAll();
          this.refreshHud("救场成功：已卸下最近2件货并恢复平稳！");
        } else {
          this.refreshHud("本局整备重排次数已用完");
        }
      },
      onUndo: () => {
        this.session.undoLast();
        this.modals.close();
        this.latestPlacedId = null;
        this.pickDefaultPreviewOrigin();
        this.renderAll();
        this.refreshHud("已撤回上一步");
      },
      onFallbackRestart: () => {
        const fb = this.session.abandonWithFallback();
        this.store.recordResult(fb, []);
        this.loadLevel(this.levelIndex);
        this.refreshHud(`已保底结算 +${fb.earnedMerit} 半两钱，重新装船！`);
      },
    });
  }

  private openPortModal(): void {
    this.modals.openPort(this.store, this.levelIndex, {
      onUpgrade: (kind) => {
        if (this.store.purchaseUpgrade(kind)) {
          this.sfx.play("synergy");
          this.openPortModal();
        }
      },
      onSelectLevel: (idx) => this.loadLevel(idx),
      onOpenRelics: () => this.modals.openRelics(this.store, () => this.openPortModal()),
      onClose: () => {
        this.modals.close();
        this.refreshHud();
      },
    });
  }

  private refreshHud(message?: string): void {
    this.hud.update({
      levelIndex: this.levelIndex,
      level: CHAPTER1_DATA.levels[this.levelIndex],
      snapshot: this.session.getState(),
      save: this.store.getData(),
      selectedSource: this.selectedSource,
      selectedIndex: this.selectedIndex,
      previewValid: this.previewValid,
      activeLayer: this.viewport.activeLayer,
      muted: this.sfx.muted,
      message,
    });
  }
}
