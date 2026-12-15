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
  overlap: "已有货件占格",
  unsupported: "下方悬空无支撑",
  crushes_fragile: "重货不可压易碎品！",
};

interface DropAnim {
  node: Laya.Sprite3D;
  targetPos: Laya.Vector3;
  elapsed: number;
  duration: number;
}

interface RippleAnim {
  node: Laya.MeshSprite3D;
  elapsed: number;
  duration: number;
}

export class PortScene {
  private readonly scene: Laya.Scene3D;
  private readonly camera: Laya.Camera;
  private readonly store = new SaveStore();
  private readonly sfx = new SoundFX();
  private readonly catalog = new Map<string, CargoDefinition>();
  private readonly prefabs = new Map<string, Laya.Prefab>();

  private boatRoot: Laya.Sprite3D | null = null;
  private cargoLayer: Laya.Sprite3D | null = null;
  private previewLayer: Laya.Sprite3D | null = null;
  private dragGhostNode: Laya.Sprite3D | null = null;
  private rippleLayer: Laya.Sprite3D | null = null;
  private warnLeftBar: Laya.MeshSprite3D | null = null;
  private warnRightBar: Laya.MeshSprite3D | null = null;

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

  // Direct cargo drag state & multi-touch camera state
  private isDraggingCargo = false;
  private dragStartStageY = 0;
  private activeTouches = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;
  private orbitPointerId: number | null = null;
  private orbitLastPos: { x: number; y: number } | null = null;
  private orbitMoved = false;

  private lastSynergyCount = 0;
  private lastMoisturePenalty = 0;
  private animTime = 0;
  private bobImpulse = 0;
  private tiltImpulseRoll = 0;
  private departingTimer = -1;
  private dropAnims: DropAnim[] = [];
  private ripples: RippleAnim[] = [];
  private latestPlacedId: string | null = null;
  private assetsLoaded = false;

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
    void this.preloadBlenderAssets();
  }

  destroy(): void {
    Laya.timer.clear(this, this.onFrame);
    Laya.stage.offAllCaller(this);
    this.boatRoot?.destroy();
    this.rippleLayer?.destroy();
    this.uiRoot?.destroy();
  }

  private async preloadBlenderAssets(): Promise<void> {
    const names = ["daqin_boat", ...CHAPTER1_DATA.cargoCatalog.map((c) => c.id)];
    await Promise.all(
      names.map(async (name) => {
        try {
          const prefab = (await Laya.loader.load(
            `resources/daqin/${name}@0.lh`,
            Laya.Loader.HIERARCHY
          )) as Laya.Prefab;
          if (prefab) this.prefabs.set(name, prefab);
        } catch {
          // Graceful fallback to primitive mesh if prefab unavailable
        }
      })
    );
    this.assetsLoaded = true;
    this.rebuildBoatScene();
    this.renderAll();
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
      onHandPointerDown: (i, sx, sy) => this.beginCargoDrag("hand", i, sx, sy),
      onDockPointerDown: (sx, sy) => this.handleDockDown(sx, sy),
      onRotate: () => this.handleRotate(),
      onCycleLayer: () => this.handleCycleLayer(),
      onUndo: () => this.handleUndo(),
      onDepart: () => this.handleDepartClick(),
      onOpenPort: () => this.openPortModal(),
      onToggleMute: () => {
        this.sfx.toggleMute();
        this.refreshHud();
      },
      onZoomIn: () => {
        this.viewport.zoomStep(-1.4);
        this.updateCameraTransform();
      },
      onZoomOut: () => {
        this.viewport.zoomStep(1.4);
        this.updateCameraTransform();
      },
    });
    this.floats = new FloatingTextManager(this.uiRoot);
    this.modals = new GameModals(this.uiRoot);
  }

  private setupDaqinEnvironment(): void {
    this.scene.ambientColor = new Laya.Color(0.80, 0.75, 0.68, 1);
    this.camera.clearColor = new Laya.Color(0.11, 0.17, 0.22, 1);
    this.camera.fieldOfView = 44;

    const water = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createPlane(56, 56, 1, 1), "WeiRiver");
    const waterMat = new Laya.BlinnPhongMaterial();
    waterMat.albedoColor = new Laya.Color(0.08, 0.25, 0.32, 1);
    water.meshRenderer.material = waterMat;
    this.scene.addChild(water);

    // Distant Qin towers & riverbank
    const earthMat = new Laya.BlinnPhongMaterial();
    earthMat.albedoColor = new Laya.Color(0.24, 0.21, 0.16, 1);
    const roofMat = new Laya.BlinnPhongMaterial();
    roofMat.albedoColor = new Laya.Color(0.14, 0.13, 0.13, 1);
    const goldMat = new Laya.BlinnPhongMaterial();
    goldMat.albedoColor = new Laya.Color(0.86, 0.68, 0.22, 1);

    const bank = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(42, 0.9, 4.0), "WeiBank");
    bank.meshRenderer.material = earthMat;
    bank.transform.position = new Laya.Vector3(0, 0.25, -7.8);
    this.scene.addChild(bank);

    for (const tx of [-4.0, 4.0]) {
      const tower = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1.2, 1.9, 1.2), "QinTower");
      tower.meshRenderer.material = earthMat;
      tower.transform.position = new Laya.Vector3(tx, 1.05, -5.8);
      this.scene.addChild(tower);
      const roof = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1.7, 0.3, 1.7), "QinRoof");
      roof.meshRenderer.material = roofMat;
      roof.transform.position = new Laya.Vector3(tx, 2.15, -5.8);
      this.scene.addChild(roof);
      const lantern = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.24, 0.32, 0.24), "Lantern");
      lantern.meshRenderer.material = goldMat;
      lantern.transform.position = new Laya.Vector3(tx, 1.78, -5.1);
      this.scene.addChild(lantern);
    }

    this.rippleLayer = new Laya.Sprite3D("RippleLayer");
    this.scene.addChild(this.rippleLayer);
  }

  private updateCameraTransform(): void {
    const yawRad = ((this.viewport?.yawDeg ?? 0) * Math.PI) / 180;
    const pitchRad = ((this.viewport?.pitchDeg ?? 42) * Math.PI) / 180;
    const dist = this.viewport?.distance ?? 10.4;
    const horiz = Math.cos(pitchRad) * dist;
    const y = Math.sin(pitchRad) * dist + 0.8;
    const x = Math.sin(yawRad) * horiz;
    const z = Math.cos(yawRad) * horiz;
    this.camera.transform.position = new Laya.Vector3(x, y, z);
    this.camera.transform.lookAt(new Laya.Vector3(0, 0.35, 0.35), new Laya.Vector3(0, 1, 0), false);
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
    this.isDraggingCargo = false;
    this.modals.close();
    this.floats.clear();

    this.updateCameraTransform();
    this.rebuildBoatScene();
    this.pickDefaultPreviewOrigin();
    this.renderAll();
    this.refreshHud();
  }

  private rebuildBoatScene(): void {
    this.boatRoot?.destroy();
    const root = (this.boatRoot = new Laya.Sprite3D("DaqinBoat"));
    this.scene.addChild(root);

    const dims = this.grid.dimensions;
    const gridW = dims.width * CELL_SIZE;
    const gridL = dims.length * CELL_SIZE;

    const boatPrefab = this.prefabs.get("daqin_boat");
    if (boatPrefab) {
      const boatModel = boatPrefab.create() as Laya.Sprite3D;
      boatModel.name = "BlenderQinBoat";
      // Orient pointed Qin bow forward/up (-Z toward riverbank) so stern banner never overlaps top-right HUD
      boatModel.transform.localRotationEuler = new Laya.Vector3(0, 180, 0);
      root.addChild(boatModel);
    } else {
      const hullMat = new Laya.BlinnPhongMaterial();
      hullMat.albedoColor = new Laya.Color(0.20, 0.14, 0.11, 1);
      const hull = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(gridW + 0.5, DECK_BASE_Y, gridL + 0.8), "HullFallback");
      hull.meshRenderer.material = hullMat;
      hull.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y / 2, 0);
      root.addChild(hull);
    }

    // Visual port/starboard waterline warning glow strips (intuitive tilt warning without text!)
    const warnMat = new Laya.BlinnPhongMaterial();
    warnMat.albedoColor = new Laya.Color(0.95, 0.22, 0.18, 1);
    this.warnLeftBar = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.12, 0.12, gridL + 0.4), "WarnLeft");
    this.warnLeftBar.meshRenderer.material = warnMat;
    this.warnLeftBar.transform.localPosition = new Laya.Vector3(-(gridW / 2 + 0.45), 0.35, 0);
    this.warnLeftBar.active = false;
    root.addChild(this.warnLeftBar);

    this.warnRightBar = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.12, 0.12, gridL + 0.4), "WarnRight");
    this.warnRightBar.meshRenderer.material = warnMat;
    this.warnRightBar.transform.localPosition = new Laya.Vector3(gridW / 2 + 0.45, 0.35, 0);
    this.warnRightBar.active = false;
    root.addChild(this.warnRightBar);

    // Subtle golden deck grid lines raised cleanly above Blender deck planks
    const gridLineMat = new Laya.BlinnPhongMaterial();
    gridLineMat.albedoColor = new Laya.Color(0.84, 0.70, 0.36, 1);
    for (let ix = 0; ix <= dims.width; ix++) {
      const xPos = -gridW / 2 + ix * CELL_SIZE;
      const line = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(0.028, 0.016, gridL), "GridX");
      line.meshRenderer.material = gridLineMat;
      line.transform.localPosition = new Laya.Vector3(xPos, DECK_BASE_Y + 0.045, 0);
      root.addChild(line);
    }
    for (let iz = 0; iz <= dims.length; iz++) {
      const zPos = -gridL / 2 + iz * CELL_SIZE;
      const line = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(gridW, 0.016, 0.028), "GridZ");
      line.meshRenderer.material = gridLineMat;
      line.transform.localPosition = new Laya.Vector3(0, DECK_BASE_Y + 0.045, zPos);
      root.addChild(line);
    }

    this.cargoLayer = new Laya.Sprite3D("CargoLayer");
    this.previewLayer = new Laya.Sprite3D("PreviewLayer");
    this.dragGhostNode = new Laya.Sprite3D("DragGhostRoot");
    root.addChild(this.cargoLayer);
    root.addChild(this.previewLayer);
    root.addChild(this.dragGhostNode);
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

  private instantiateCargoModel(def: CargoDefinition, rotation: RotationY): Laya.Sprite3D {
    const wrapper = new Laya.Sprite3D(`Model_${def.id}`);
    const prefab = this.prefabs.get(def.id);
    if (prefab) {
      const inst = prefab.create() as Laya.Sprite3D;
      // Rotate Y in Laya right-handed space matching CargoGrid rotateVoxels
      inst.transform.localRotationEuler = new Laya.Vector3(0, -rotation, 0);
      // Slight scale fit for CELL_SIZE = 0.78
      inst.transform.localScale = new Laya.Vector3(CELL_SIZE, CELL_SIZE, CELL_SIZE);
      wrapper.addChild(inst);
      return wrapper;
    }
    // Fallback primitive if still loading
    const spec = getCargoVisualSpec(def);
    const [pr, pg, pb] = hexToRgba(spec.primaryHex);
    const mat = new Laya.BlinnPhongMaterial();
    mat.albedoColor = new Laya.Color(pr, pg, pb, 1);
    const box = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.85, CELL_SIZE * 0.75, CELL_SIZE * 0.85), "Fallback");
    box.meshRenderer.material = mat;
    box.transform.localPosition = new Laya.Vector3(0, CELL_SIZE * 0.375, 0);
    wrapper.addChild(box);
    return wrapper;
  }

  private computeCentroidLocalPos(cells: VoxelOffset[]): Laya.Vector3 {
    let sx = 0, sz = 0, minY = Infinity;
    for (const c of cells) {
      const p = this.rigMath.cellToLocalPos(c);
      sx += p.x;
      sz += p.z;
      if (c.y < minY) minY = c.y;
    }
    const baseY = DECK_BASE_Y + minY * CELL_SIZE;
    return new Laya.Vector3(sx / cells.length, baseY, sz / cells.length);
  }

  private renderAll(): void {
    this.renderPlacedCargo();
    this.renderPlacementPreview();
  }

  private renderPlacedCargo(): void {
    if (!this.cargoLayer) return;
    this.cargoLayer.removeChildren();
    this.dropAnims.length = 0;
    const activeLayer = this.viewport.activeLayer;
    for (const item of this.grid.getPlaced()) {
      const maxY = Math.max(...item.occupiedCells.map((c) => c.y));
      if (activeLayer !== null && maxY > activeLayer) continue;

      const model = this.instantiateCargoModel(item.definition, item.rotation);
      const targetPos = this.computeCentroidLocalPos(item.occupiedCells);
      if (item.instanceId === this.latestPlacedId) {
        model.transform.localPosition = new Laya.Vector3(targetPos.x, targetPos.y + 1.35, targetPos.z);
        this.dropAnims.push({ node: model, targetPos, elapsed: 0, duration: 0.32 });
      } else {
        model.transform.localPosition = targetPos;
      }
      this.cargoLayer.addChild(model);
    }
  }

  private renderPlacementPreview(): void {
    if (!this.previewLayer || !this.dragGhostNode) return;
    this.previewLayer.removeChildren();
    this.dragGhostNode.removeChildren();

    const def = this.getSelectedCargo();
    const showGuidePad = this.levelIndex === 0 && this.grid.getPlaced().length === 0;
    if (!def || !this.previewOrigin || this.departingTimer >= 0) return;
    if (!this.isDraggingCargo && !showGuidePad) return;

    const cells = rotateVoxels(def.voxels, this.currentRotation).map((v) => ({
      x: this.previewOrigin!.x + v.x,
      y: this.previewOrigin!.y + v.y,
      z: this.previewOrigin!.z + v.z,
    }));

    const mat = new Laya.BlinnPhongMaterial();
    mat.albedoColor = this.previewValid
      ? new Laya.Color(0.18, 0.90, 0.44, 1)
      : new Laya.Color(0.95, 0.22, 0.20, 1);

    for (const c of cells) {
      const pad = new Laya.MeshSprite3D(
        Laya.PrimitiveMesh.createBox(CELL_SIZE * 0.92, 0.08, CELL_SIZE * 0.92),
        "DropPad"
      );
      pad.meshRenderer.material = mat;
      const pos = this.rigMath.cellToLocalPos(c);
      pad.transform.localPosition = new Laya.Vector3(pos.x, DECK_BASE_Y + c.y * CELL_SIZE + 0.05, pos.z);
      this.previewLayer.addChild(pad);
    }

    // While actively dragging, hover the real 3D Blender cargo model above the drop pad!
    if (this.isDraggingCargo) {
      const hoverModel = this.instantiateCargoModel(def, this.currentRotation);
      const center = this.computeCentroidLocalPos(cells);
      hoverModel.transform.localPosition = new Laya.Vector3(center.x, center.y + 1.15, center.z);
      this.dragGhostNode.addChild(hoverModel);
    }
  }

  private spawnWaterRipple(localX: number, localZ: number): void {
    if (!this.rippleLayer) return;
    const ring = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createCylinder(0.45, 0.02, 16), "Ripple");
    const mat = new Laya.BlinnPhongMaterial();
    mat.albedoColor = new Laya.Color(0.65, 0.88, 0.94, 1);
    ring.meshRenderer.material = mat;
    ring.transform.position = new Laya.Vector3(localX, 0.04, localZ);
    this.rippleLayer.addChild(ring);
    this.ripples.push({ node: ring, elapsed: 0, duration: 0.55 });
  }

  private onFrame(): void {
    const dt = Math.min(0.05, (Laya.timer.delta || 16) / 1000);
    this.animTime += dt;
    this.floats.update(dt);

    // Visual-only drag guide on 1-1 before first piece is placed
    const showGuide =
      this.levelIndex === 0 &&
      this.grid.getPlaced().length === 0 &&
      !this.isDraggingCargo &&
      this.modals.active === "none";
    this.hud.drawDragGuide(showGuide, this.animTime);

    // Gravity drop + squash-and-stretch landing animation
    for (let i = this.dropAnims.length - 1; i >= 0; i--) {
      const a = this.dropAnims[i];
      a.elapsed += dt;
      const t = Math.min(1, a.elapsed / a.duration);
      if (t < 0.55) {
        const fallT = t / 0.55;
        const y = a.targetPos.y + 1.35 * (1 - fallT * fallT);
        a.node.transform.localPosition = new Laya.Vector3(a.targetPos.x, y, a.targetPos.z);
        a.node.transform.localScale = new Laya.Vector3(1, 1 + fallT * 0.12, 1);
      } else {
        const bounceT = (t - 0.55) / 0.45;
        a.node.transform.localPosition = a.targetPos;
        const squash = Math.sin(bounceT * Math.PI) * 0.24;
        a.node.transform.localScale = new Laya.Vector3(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
      }
      if (t >= 1) {
        a.node.transform.localPosition = a.targetPos;
        a.node.transform.localScale = new Laya.Vector3(1, 1, 1);
        this.dropAnims.splice(i, 1);
      }
    }

    // Expanding water ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.elapsed += dt;
      const t = Math.min(1, r.elapsed / r.duration);
      const s = 1 + t * 3.8;
      r.node.transform.localScale = new Laya.Vector3(s, Math.max(0.05, 1 - t), s);
      if (t >= 1) {
        r.node.destroy();
        this.ripples.splice(i, 1);
      }
    }

    if (!this.boatRoot || !this.session) return;

    // Departing sail-out animation
    if (this.departingTimer >= 0) {
      this.departingTimer += dt;
      this.boatRoot.transform.position = new Laya.Vector3(0, Math.sin(this.animTime * 6) * 0.05, -this.departingTimer * 4.5);
      if (this.departingTimer >= 0.65) {
        this.departingTimer = -1;
        this.openResultModal();
      }
      return;
    }

    // River bob + heavy impact dip + tilt wobble
    this.bobImpulse *= 0.84;
    this.tiltImpulseRoll *= 0.84;
    const yBob = Math.sin(this.animTime * 2.4) * 0.04 - this.bobImpulse;
    this.boatRoot.transform.position = new Laya.Vector3(0, yBob, 0);

    const bal = this.session.getState().balance;
    const target = this.rigMath.computeTargetTilt(bal);
    this.currentTilt = this.rigMath.stepTilt(this.currentTilt, target, 0.14);
    this.boatRoot.transform.localRotationEuler = new Laya.Vector3(
      this.currentTilt.pitchDeg,
      0,
      -(this.currentTilt.rollDeg + this.tiltImpulseRoll)
    );

    // Intuitive waterline glow warning when ship leans dangerously
    const flash = Math.sin(this.animTime * 12) > 0;
    const danger = bal.status === "warning" || bal.status === "critical" || bal.status === "capsized";
    if (this.warnLeftBar) this.warnLeftBar.active = danger && bal.rollMoment < 0 && flash;
    if (this.warnRightBar) this.warnRightBar.active = danger && bal.rollMoment > 0 && flash;
  }

  private beginCargoDrag(source: "hand" | "dock", index: number, stageX: number, stageY: number): void {
    if (this.modals.active !== "none" || this.departingTimer >= 0) return;
    this.selectedSource = source;
    this.selectedIndex = index;
    const def = this.getSelectedCargo();
    if (!def) return;
    this.isDraggingCargo = true;
    this.dragStartStageY = stageY;
    this.sfx.play("rotate");
    this.updateDragTarget(stageX, stageY);
    this.refreshHud();
  }

  private handleDockDown(stageX: number, stageY: number): void {
    const snap = this.session.getState();
    if (snap.dock.length > 0) {
      this.beginCargoDrag("dock", 0, stageX, stageY);
      return;
    }
    // Stash currently selected hand cargo into dock
    if (this.selectedSource === "hand" && this.session.stashToDock(this.selectedIndex)) {
      this.sfx.play("rotate");
      this.floats.spawn("已暂存码头", Laya.stage.width / 2, Laya.stage.height * 0.55, "#f2dfb8", 14);
      this.pickDefaultPreviewOrigin();
      this.renderPlacementPreview();
      this.refreshHud();
    }
  }

  private updateDragTarget(stageX: number, stageY: number): void {
    const def = this.getSelectedCargo();
    if (!def) return;
    const hit = this.raycastDeck(stageX, stageY, def);
    if (hit) {
      this.previewOrigin = hit.origin;
      this.previewValid = hit.check.ok;
      this.previewRejectReason = hit.check.reason ?? null;
    }
    this.renderPlacementPreview();
  }

  private raycastDeck(stageX: number, stageY: number, def: CargoDefinition) {
    const ray = new Laya.Ray(new Laya.Vector3(), new Laya.Vector3());
    const pt = new Laya.Vector2(stageX * Laya.stage.clientScaleX, stageY * Laya.stage.clientScaleY);
    this.camera.viewportPointToRay(pt, ray);
    if (Math.abs(ray.direction.y) < 1e-4) return null;
    const targetPlaneY = DECK_BASE_Y + (this.viewport.activeLayer ?? 0) * CELL_SIZE;
    const t = (targetPlaneY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return null;
    return resolveGridHit(
      this.grid,
      def,
      this.currentRotation,
      { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t },
      CELL_SIZE,
      this.viewport.activeLayer
    );
  }

  private bindInput(): void {
    // Mouse wheel zoom for desktop/browser testing
    Laya.stage.on(Laya.Event.MOUSE_WHEEL, this, (e: Laya.Event) => {
      if (this.modals.active !== "none") return;
      const delta = (e.delta ?? 0) > 0 ? -1.0 : 1.0;
      this.viewport.zoomStep(delta);
      this.updateCameraTransform();
    });

    Laya.stage.on(Laya.Event.MOUSE_DOWN, this, (e: Laya.Event) => {
      if (this.modals.active !== "none" || this.departingTimer >= 0) return;
      this.activeTouches.set(e.touchId, { x: e.stageX, y: e.stageY });

      if (this.activeTouches.size >= 2) {
        // Two-finger pinch-to-zoom takes priority
        this.isDraggingCargo = false;
        this.orbitPointerId = null;
        this.lastPinchDist = this.getTouchDistance();
        this.renderPlacementPreview();
        return;
      }

      if (!this.isDraggingCargo) {
        this.orbitPointerId = e.touchId;
        this.orbitLastPos = { x: e.stageX, y: e.stageY };
        this.orbitMoved = false;
      }
    });

    Laya.stage.on(Laya.Event.MOUSE_MOVE, this, (e: Laya.Event) => {
      if (this.modals.active !== "none") return;
      if (this.activeTouches.has(e.touchId)) {
        this.activeTouches.set(e.touchId, { x: e.stageX, y: e.stageY });
      }

      // Pinch-to-zoom with 2 fingers
      if (this.activeTouches.size >= 2) {
        const curDist = this.getTouchDistance();
        if (this.lastPinchDist && this.lastPinchDist > 10 && curDist > 10) {
          this.viewport.zoomByFactor(curDist / this.lastPinchDist);
          this.updateCameraTransform();
        }
        this.lastPinchDist = curDist;
        return;
      }

      // Direct 3D cargo dragging
      if (this.isDraggingCargo) {
        this.updateDragTarget(e.stageX, e.stageY);
        return;
      }

      // Free 3D orbit (yaw + pitch)
      if (this.orbitPointerId === e.touchId && this.orbitLastPos) {
        const dx = e.stageX - this.orbitLastPos.x;
        const dy = e.stageY - this.orbitLastPos.y;
        if (!this.orbitMoved && Math.hypot(dx, dy) > 10) {
          this.orbitMoved = true;
        }
        if (this.orbitMoved) {
          this.orbitLastPos = { x: e.stageX, y: e.stageY };
          this.viewport.orbitFree(dx * 0.32, dy * 0.22);
          this.updateCameraTransform();
        }
      }
    });

    const onUp = (e: Laya.Event) => {
      this.activeTouches.delete(e.touchId);
      if (this.activeTouches.size < 2) {
        this.lastPinchDist = null;
      }

      if (this.isDraggingCargo) {
        this.isDraggingCargo = false;
        const draggedUp = this.dragStartStageY - e.stageY > 45;
        if (draggedUp && this.previewOrigin) {
          if (this.previewValid) {
            this.confirmPlace();
          } else {
            this.sfx.play("warning");
            const txt = this.previewRejectReason ? REJECT_CN[this.previewRejectReason] : "此处不可放货";
            this.floats.spawn(txt, Laya.stage.width / 2, Laya.stage.height * 0.44, "#ff6b6b", 15);
            this.renderPlacementPreview();
          }
        } else {
          // Short tap on card just selects it cleanly
          this.pickDefaultPreviewOrigin();
          this.renderPlacementPreview();
        }
        this.refreshHud();
        return;
      }

      if (this.orbitPointerId === e.touchId) {
        const wasTap = !this.orbitMoved;
        this.orbitPointerId = null;
        this.orbitLastPos = null;
        this.orbitMoved = false;
        if (wasTap && this.modals.active === "none") {
          this.handleBoatTap(e.stageX, e.stageY);
        }
      }
    };

    Laya.stage.on(Laya.Event.MOUSE_UP, this, onUp);
    Laya.stage.on(Laya.Event.MOUSE_OUT, this, (e: Laya.Event) => {
      if (this.activeTouches.has(e.touchId)) onUp(e);
    });
  }

  private getTouchDistance(): number {
    const pts = Array.from(this.activeTouches.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private handleBoatTap(stageX: number, stageY: number): void {
    const def = this.getSelectedCargo();
    if (!def) return;
    const hit = this.raycastDeck(stageX, stageY, def);
    if (!hit) return;

    this.previewOrigin = hit.origin;
    this.previewValid = hit.check.ok;
    this.previewRejectReason = hit.check.reason ?? null;
    this.renderPlacementPreview();

    if (hit.check.ok) {
      // Single tap directly on a valid 3D hull slot drops the selected cargo immediately!
      this.confirmPlace();
    } else {
      this.sfx.play("warning");
      const reasonText = hit.check.reason ? REJECT_CN[hit.check.reason] : "此处不可放货";
      this.floats.spawn(reasonText, Laya.stage.width / 2, Laya.stage.height * 0.42, "#ff6b6b", 15);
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
  }

  private handleCycleLayer(): void {
    this.viewport.cycleLayer();
    this.pickDefaultPreviewOrigin();
    this.renderAll();
    this.refreshHud();
  }

  private handleUndo(): void {
    if (this.session.undoLast()) {
      this.latestPlacedId = null;
      this.pickDefaultPreviewOrigin();
      this.renderAll();
      this.refreshHud();
    }
  }

  private confirmPlace(): void {
    if (!this.previewOrigin || !this.previewValid) return;
    const def = this.getSelectedCargo();
    const res =
      this.selectedSource === "dock"
        ? this.session.placeFromDock(this.selectedIndex, this.previewOrigin, this.currentRotation)
        : this.session.placeFromHand(this.selectedIndex, this.previewOrigin, this.currentRotation);
    if (!res.ok || !res.placed) return;

    this.latestPlacedId = res.placed.instanceId;
    const centerPos = this.computeCentroidLocalPos(res.placed.occupiedCells);
    const isHeavy = Boolean(def && def.tags.includes("heavy"));
    this.bobImpulse = isHeavy ? 0.24 : 0.11;
    this.tiltImpulseRoll = (centerPos.x >= 0 ? 1 : -1) * (isHeavy ? 8 : 3.5);
    this.spawnWaterRipple(centerPos.x, centerPos.z);
    this.sfx.play(isHeavy ? "place_heavy" : "place_wood");

    this.selectedSource = "hand";
    this.selectedIndex = 0;
    this.pickDefaultPreviewOrigin();
    this.renderAll();

    const cx = Laya.stage.width / 2;
    const cy = Laya.stage.height * 0.44;
    if (def) this.floats.spawn(`+${def.baseScore}`, cx, cy, "#7bed9f", 18);

    const snap = this.session.getState();
    if (snap.score.triggeredSynergies.length > this.lastSynergyCount) {
      const latest = snap.score.triggeredSynergies[snap.score.triggeredSynergies.length - 1];
      this.sfx.play("synergy");
      this.floats.spawn(`★ ${latest} +${snap.score.synergyBonus}`, cx, cy, "#ffd32a", 18);
    } else if (snap.score.moisturePenalty > this.lastMoisturePenalty) {
      const diff = snap.score.moisturePenalty - this.lastMoisturePenalty;
      this.sfx.play("warning");
      this.floats.spawn(`受潮 -${diff}`, cx, cy, "#ff6b6b", 16);
    }
    this.lastSynergyCount = snap.score.triggeredSynergies.length;
    this.lastMoisturePenalty = snap.score.moisturePenalty;

    if (snap.balance.status === "capsized") {
      this.sfx.play("warning");
      this.openCapsizeModal();
    } else if (snap.balance.status === "critical") {
      this.sfx.play("warning");
      this.floats.spawn("船要翻了！快放对侧配重", cx, cy, "#ff4757", 17);
    }
    this.refreshHud();
  }

  private handleDepartClick(): void {
    if (this.departingTimer >= 0) return;
    if (!this.session.canDepart()) {
      this.sfx.play("warning");
      this.floats.spawn("再多装一点达到 1★ 即可开船", Laya.stage.width / 2, Laya.stage.height * 0.44, "#f2c94c", 15);
      return;
    }
    this.sfx.play("gong_depart");
    this.floats.spawn("鸣锣启航！", Laya.stage.width / 2, Laya.stage.height * 0.40, "#ffd32a", 22);
    this.departingTimer = 0;
    this.renderPlacementPreview();
  }

  private commitSessionAndAdvance(result: SessionResult, goNext: boolean): void {
    const placedIds = Array.from(new Set(this.grid.getPlaced().map((p) => p.definition.id)));
    this.store.recordResult(result, placedIds);
    this.modals.close();
    if (goNext) this.loadLevel(this.levelIndex + 1);
    else this.openPortModal();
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
          this.refreshHud();
        }
      },
      onUndo: () => {
        this.session.undoLast();
        this.modals.close();
        this.latestPlacedId = null;
        this.pickDefaultPreviewOrigin();
        this.renderAll();
        this.refreshHud();
      },
      onFallbackRestart: () => {
        const fb = this.session.abandonWithFallback();
        this.store.recordResult(fb, []);
        this.loadLevel(this.levelIndex);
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

  private refreshHud(): void {
    this.hud.update({
      levelIndex: this.levelIndex,
      level: CHAPTER1_DATA.levels[this.levelIndex],
      snapshot: this.session.getState(),
      save: this.store.getData(),
      selectedSource: this.selectedSource,
      selectedIndex: this.selectedIndex,
      activeLayer: this.viewport.activeLayer,
      muted: this.sfx.muted,
    });
  }
}
