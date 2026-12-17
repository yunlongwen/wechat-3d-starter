import { Draft, applyFrost, cap, clearChill, cores, emptyBuild, evolved, skills, splashDamage, splashRadius,
    thaw, ultimate, volley, type Chill, type Levels, type Skill } from "./Build";
import { BASE_INTERVAL, BASE_DAMAGE, MAX_PAN, MAX_HEARTS, attackProfile, Strike, followX } from "./Combat";
import { BLAST_RADIUS, FIRE_DAMAGE, GATE_Z, RAID_SPAWN_Z, covering, fuseRemaining, raidLane, type Lane } from "./Raid";
import { cycleLength, footfall, posture, type EnemyType } from "./Gaits";
import { Travel, ReturnTurn, laneLimit, wrap, turn, damp } from "./Motion";
const { regClass, Vector3, Color, PrimitiveMesh } = Laya;

const MODEL_NAMES = [
    "player", "crossbow", "infantry", "cavalry", "wolf", "boss",
    "beacon", "tower", "rampart", "banner", "mountain", "arrow",
    "pine", "rock", "brazier", "courtyard", "flame"
] as const;

const PLAYER_SCALE = 1.26;
const BOW_ANCHOR = { x: 0.136, y: 1.444, z: -0.45 };
const OBSTACLES: Array<{ x1: number; z1: number; x2: number; z2: number }> = [
    { x1: -5.8, z1: -11.1, x2: -3.6, z2: -8.9 },
    { x1: 3.6, z1: -11.1, x2: 5.8, z2: -8.9 },
    { x1: -7.5, z1: -10.34, x2: -3.4, z2: -9.66 },
    { x1: 3.4, z1: -10.34, x2: 7.5, z2: -9.66 },
    { x1: -7.34, z1: -10.3, x2: -6.66, z2: 2.7 },
    { x1: 6.66, z1: -10.3, x2: 7.34, z2: 2.7 },
    { x1: -7.5, z1: 2.06, x2: 7.5, z2: 2.74 },
    { x1: -1.05, z1: -1.05, x2: 1.05, z2: 1.05 },
    { x1: -5.85, z1: 0.7, x2: -4.95, z2: 1.5 },
    { x1: -5.15, z1: 1.05, x2: -4.45, z2: 1.65 },
    { x1: 4.85, z1: 0.75, x2: 5.75, z2: 1.65 }
];

type ModelName = typeof MODEL_NAMES[number];


@regClass()
export class Main extends Laya.Script {
    private scene: Laya.Scene3D;
    private camera: Laya.Camera;
    private player: Laya.Sprite3D;
    private travel = new Travel();
    private heading = new ReturnTurn();
    private tracking = -1;
    private shotAge = 1;
    private torso: Laya.Sprite3D;
    private sleeves: Laya.Sprite3D;
    private head: Laya.Sprite3D;
    private silk: Laya.Sprite3D[] = [];
    private playerLegs: Limb[] = [];
    private fireBase: Laya.Sprite3D;
    private fireFlame: Laya.Sprite3D;
    private crossbow: Laya.Sprite3D;
    private enemies: Enemy[] = [];
    private arrows: Arrow[] = [];
    private sparks: Laya.Sprite3D[] = [];
    private embers: Laya.Sprite3D[] = [];
    private glowMaterials = new Map<string, Laya.UnlitMaterial>();
    private aimLift = 0;
    private banners: Laya.Sprite3D[] = [];
    private torches: Laya.Sprite3D[] = [];
    private shadowMaterial: Laya.UnlitMaterial;
    private shadowMesh: Laya.Mesh;
    private hpBarFill: Laya.Sprite;
    private waveText: Laya.Text;
    private coinText: Laya.Text;
    private hintText: Laya.Text;
    private hintBg: Laya.Sprite;
    private resultText: Laya.Text;
    private resultBg: Laya.Sprite;
    private resultSummary: Laya.Text;
    private cards: UpgradeCard[] = [];
    private upgradeChoices: UpgradeChoice[] = [];
    private draft = new Draft(0);
    private choiceShade: Laya.Sprite;
    private choiceBanner: Laya.Text;
    private choiceFoot: Laya.Text;
    private buildLabel: Laya.Text;
    private buildTime = 0;
    private freezes = 0;
    private procs = { multi:0, pierce:0, boom:0, frost:0 };
    private pulses: { node: Laya.MeshSprite3D; age:number; radius:number; ice:boolean }[] = [];
    private prefabs: Partial<Record<ModelName, Laya.Prefab>> = {};
    private modelsLoaded: Record<string, boolean> = { ready: false };
    private finger: number | null = null;
    private origin = { x: 0, y: 0 };
    private startWorld = { x: 0, z: -3 };
    private moveTarget = { x: 0, z: -3 };
    private fireHp = 100;
    private heartsLeft = MAX_HEARTS;
    private hitsTaken = 0;
    private dodges = 0;
    private attackWait = 1.65;
    private strike: Strike | null = null;
    private hitTime = 0;
    private feedback = 0;
    private hearts: Laya.Sprite;
    private defenseText: Laya.Text;
    private danger: Laya.MeshSprite3D;
    private countdown: Laya.MeshSprite3D;
    private incoming: Laya.Sprite3D;
    private impact: Laya.MeshSprite3D;
    private raidHud: Laya.Sprite;
    private raidNotice: Laya.Text;
    private raidBurst: Laya.MeshSprite3D;
    private noticeTime = 0;
    private burstTime = 0;
    private intercepts = 0;
    private launched = 0;
    private blastHits = 0;
    private fireShots: {node: Laya.Sprite3D; time: number; x: number}[] = [];
    private wave = 0;
    private spawnQueue = 0;
    private spawnTimer = 0;
    private shootTimer = 0;
    private shootInterval = BASE_INTERVAL;
    private elapsed = 0;
    private coins = 0;
    private kills = 0;
    private killsSinceUpgrade = 0;
    private enemySeq = 0;
    private spawnedInWave = 0;
    private lastShotCount = 1;
    private shotStats = { shots: 0, arrows: 0 };
    private bossSpawned = false;
    private statPierceHits = 0;
    private statBoomHits = 0;
    private statCrits = 0;
    private totalArrowHits = 0;
    private state: "play" | "upgrade" | "win" | "lose" = "play";
    private seed = 0;
    private rndState = 0;
    private rndPreview: number[] = [];
    private lastReleaseDistance = 0;
    private lastShotOrigin = { x: 0, y: 0, z: 0 };

    onStart(): void {
        this.seed = this.readSeed();
        this.draft = new Draft(this.seed);
        this.rndState = this.seed >>> 0;
        for (let index = 0; index < 5; index++) this.rndPreview.push(this.rnd());
        this.scene = Laya.stage.getChildByName("Scene3D") as Laya.Scene3D;
        this.scene.ambientColor = new Color(0.37, 0.47, 0.65, 1);
        this.scene.enableFog = true;
        this.scene.fogStart = 28;
        this.scene.fogRange = 25;
        this.scene.fogColor = new Color(0.14, .32, .54, 1);
        this.camera = this.scene.getChildByName("Main Camera") as Laya.Camera;
        this.camera.clearColor = new Color(0.17, 0.25, 0.37, 1);
        this.camera.fieldOfView = 65;
        this.camera.msaa = true;
        this.camera.transform.position = new Vector3(0, 12.8, 7.8);
        this.camera.transform.rotationEuler = new Vector3(-38.7, 0, 0);
        try {
            const lightNode = this.scene.getChildByName("Direction Light") as Laya.Sprite3D;
            const lightComp = lightNode?.getComponent(Laya.DirectionLightCom) as any;
            if (lightComp) {
                lightComp.color = new Color(1, .90, .82, 1);
                lightComp.intensity = 1.24;
                lightNode.transform.rotationEuler = new Vector3(-52, -51, 0);
            }
        } catch { /* 忽略 */ }
        this.buildMap();
        this.buildPlayer();
        this.buildSparks();
        this.raidBurst = this.makeGlow(0xffb443, 1.4, 1.4);
        this.raidBurst.active = false;
        this.scene.addChild(this.raidBurst);
        this.buildFire();
        this.buildArrows();
        this.buildText();
        this.buildDefense();
        this.buildSkillUI();
        this.startWave(1);
        Laya.stage.on(Laya.Event.MOUSE_DOWN, this, this.press);
        Laya.stage.on(Laya.Event.MOUSE_MOVE, this, this.move);
        Laya.stage.on(Laya.Event.MOUSE_UP, this, this.release);
        Laya.stage.on(Laya.Event.BLUR, this, this.pause);
        this.loadModels();
        (globalThis as any).__qinDebug = () => ({
            state: this.state,
            seed: this.seed,
            rndPreview: this.rndPreview.slice(),
            wave: this.wave,
            coins: this.coins,
            kills: this.kills,
            heroHp: this.heartsLeft, hitsTaken: this.hitsTaken, dodges: this.dodges,
            strike: this.strike ? {x: this.strike.x, z: this.strike.z, radius: this.strike.profile.radius,
                type: this.strike.type, progress: this.strike.progress} : null,
            interval: this.shootInterval, damage: BASE_DAMAGE,
            fireHp: this.fireHp, intercepts: this.intercepts, launched: this.launched, blastHits: this.blastHits,
            fireShots: this.fireShots.length,
            upgradesTaken: this.draft.history.slice(),
            levels: this.draft.levels, evolutions: cores.filter(id => evolved(this.draft.levels,id)),
            procs: {...this.procs}, freezes:this.freezes,
            upgradeChoices: this.upgradeChoices.map(choice => choice.id),
            cards: this.cards.map(card => ({ id: card.id, x: card.x, y: card.y, width: card.width, height: card.height, visible: card.visible })),
            enemies: this.enemies.map(enemy => ({
                id: enemy.id, type: enemy.type, hp: enemy.hp, lane: enemy.raid?.lane ?? 0,
                x: enemy.node.transform.position.x, z: enemy.node.transform.position.z,
                blocked: this.isBlocked(enemy.node.transform.position.x, enemy.node.transform.position.z, enemy.radius * 0.9)
            })),
            finger: this.finger,
            origin: { x: this.origin.x, y: this.origin.y },
            moveTarget: { x: this.moveTarget.x, z: this.moveTarget.z },
            activeArrows: this.arrows.filter(arrow => arrow.node.active).length,
            lastShotCount: this.lastShotCount,
            shotStats: { shots: this.shotStats.shots, arrows: this.shotStats.arrows },
            bossSpawned: this.bossSpawned,
            lastReleaseDistance: this.lastReleaseDistance,
            lastShotOrigin: { x: this.lastShotOrigin.x, y: this.lastShotOrigin.y, z: this.lastShotOrigin.z },
            statPierceHits: this.statPierceHits,
            statBoomHits: this.statBoomHits,
            statCrits: this.statCrits,
            pierceLevel: this.draft.levels.pierce,
            totalArrowHits: this.totalArrowHits,
            maxArrowHits: this.arrows.reduce((max, arrow) => Math.max(max, arrow.hitIds.length), 0),
            motion: { heading: this.heading.state, bearing: this.heading.bearing, limit: this.horizontalLimit(this.player.transform.position.z), speed: Math.hypot(this.travel.vx, this.travel.vz), yaw: this.travel.yaw, phase: this.travel.phase, shotAge: this.shotAge },
            models: { ...this.modelsLoaded }
        });
    }

    private readSeed(): number {
        const search = String(location?.search ?? "");
        const match = search.match(/[?&]seed=(\d+)/);
        if (match) return Number(match[1]) >>> 0;
        return Math.floor(Math.random() * 1e9) >>> 0;
    }

    private rnd(): number {
        this.rndState = (this.rndState + 0x6D2B79F5) >>> 0;
        let t = this.rndState;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    private meshNode(shape: Laya.Mesh, tint: number): Laya.MeshSprite3D {
        const node = new Laya.MeshSprite3D(shape);
        const material = new Laya.BlinnPhongMaterial();
        material.albedoColor = new Color((tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255, 1);
        node.meshRenderer.sharedMaterial = material;
        return node;
    }

    private mesh(shape: Laya.Mesh, tint: number, x: number, y: number, z: number, scale = 1): Laya.MeshSprite3D {
        const node = this.meshNode(shape, tint);
        node.transform.localPosition = new Vector3(x, y, z);
        node.transform.localScale = new Vector3(scale, scale, scale);
        this.scene.addChild(node);
        return node;
    }

    private box(width: number, height: number, length: number, tint: number, x: number, y: number, z: number): Laya.MeshSprite3D {
        const node = new Laya.MeshSprite3D(PrimitiveMesh.createBox(width, height, length));
        const material = new Laya.BlinnPhongMaterial();
        material.albedoColor = new Color((tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255, 1);
        node.meshRenderer.sharedMaterial = material;
        node.transform.localPosition = new Vector3(x, y, z);
        this.scene.addChild(node);
        return node;
    }

    private buildMap(): void {
        this.box(44, 0.2, 72, 0x1d3647, 0, -0.22, -24);
        this.box(14.4, 0.3, 14, 0x1a273d, 0, -0.177, -3);
        // The wider camera can see the outer face of the rear parapet.
        this.box(15, .22, 1.55, 0x22364b, 0, -.13, 3.23);
        this.box(15, .09, .17, 0x384b60, 0, -.006, 3.02);
        this.box(0.75, 0.75, 0.75, 0x5c4228, -5.4, 0.38, 1.1);
        this.box(0.55, 0.55, 0.55, 0x6b4d30, -4.8, 0.28, 1.35);
        this.box(0.8, 0.65, 0.8, 0x5c4228, 5.3, 0.33, 1.2);
        const pixels = new Uint8Array(32 * 32 * 4);
        for (let i = 0; i < 1024; i++) {
            const r = Math.hypot(i % 32 - 15.5, (i >> 5) - 15.5) / 16;
            pixels[i * 4 + 3] = 192 * Math.max(0, 1 - r * r) ** 2;
        }
        const texture = new Laya.Texture2D(32, 32, Laya.TextureFormat.R8G8B8A8, false, false);
        texture.setPixelsData(pixels, false, false);
        this.shadowMaterial = new Laya.UnlitMaterial();
        this.shadowMaterial.renderMode = Laya.UnlitMaterial.RENDERMODE_TRANSPARENT;
        this.shadowMaterial.albedoTexture = texture;
        this.shadowMesh = PrimitiveMesh.createPlane(1, 1, 1, 1);
    }

    private contactShadow(node: Laya.Sprite3D, width: number, depth: number): void {
        const shade = new Laya.MeshSprite3D(this.shadowMesh);
        shade.name = "ContactShadow";
        shade.meshRenderer.sharedMaterial = this.shadowMaterial;
        shade.transform.localScale = new Vector3(width, 1, depth);
        shade.transform.localPosition = new Vector3(0, 0.017, 0);
        node.addChild(shade);
    }

    private fireLight(x: number, y: number, z: number, radius: number, intensity: number): void {
        const lamp = new Laya.Sprite3D();
        lamp.transform.position = new Vector3(x, y, z);
        this.scene.addChild(lamp);
        const light = lamp.addComponent(Laya.PointLightCom);
        light.color = new Color(1, 0.48, 0.17, 1);
        light.range = radius;
        light.intensity = intensity;
    }

    private buildPlayer(): void {
        const root = new Laya.Sprite3D();
        root.name = "Player";
        root.transform.position = new Vector3(0, 0, -3);
        this.scene.addChild(root);
        const body = this.meshNode(PrimitiveMesh.createSphere(0.5, 10, 14), 0xb5651d);
        body.transform.localPosition = new Vector3(0, 0.5, 0);
        root.addChild(body);
        const bow = this.meshNode(PrimitiveMesh.createBox(0.16, 0.16, 0.8), 0x3a2a18);
        bow.transform.localPosition = new Vector3(0, 0.42, -0.36);
        root.addChild(bow);
        this.player = root;
        this.crossbow = bow;
    }

    private glowMaterial(tint: number, streak: boolean): Laya.UnlitMaterial {
        const key = `${tint}-${streak}`;
        let mat = this.glowMaterials.get(key);
        if (!mat) {
            const pixels = new Uint8Array(64 * 64 * 4);
            for (let i = 0; i < 4096; i++) {
                const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
                const strength = streak ? Math.exp(-x*x*14) * (1-y*y) : Math.max(0, 1-Math.hypot(x,y)) ** 2.6;
                pixels.set([tint >> 16, (tint >> 8) & 255, tint & 255, Math.round(strength*248)], 4*i);
            }
            const texture = new Laya.Texture2D(64,64,Laya.TextureFormat.R8G8B8A8,false,false);
            texture.setPixelsData(pixels,false,false);
            mat = new Laya.UnlitMaterial();
            mat.albedoTexture = texture;
            mat.materialRenderMode = Laya.MaterialRenderMode.RENDERMODE_ADDTIVE;
            mat.cull = Laya.RenderState.CULL_NONE;
            this.glowMaterials.set(key,mat);
        }
        return mat;
    }

    private makeGlow(tint: number, width: number, height: number, streak = false): Laya.MeshSprite3D {
        const sprite = new Laya.MeshSprite3D(PrimitiveMesh.createQuad(width,height));
        sprite.meshRenderer.sharedMaterial = this.glowMaterial(tint,streak);
        sprite.transform.localRotationEuler = new Vector3(streak ? -90 : -38.7,0,0);
        return sprite;
    }

    private hearth(node: Laya.Sprite3D, size: number): void {
        const aura = this.makeGlow(0xff781f, 4.8, 4.3);
        aura.transform.localPosition = new Vector3(0, .94, .36);
        node.addChild(aura);
        for (let j = 0; j < size; j++) {
            const ember = this.makeGlow(j%2 ? 0xffac39 : 0xffeb83, .139, .26);
            node.addChild(ember);
            this.embers.push(ember);
        }
    }

    private buildSparks(): void {
        for (let index = 0; index < 12; index++) {
            const flash = new Laya.Sprite3D();
            flash.name = 'Strike';
            this.scene.addChild(flash);
            flash.addChild(this.makeGlow(0xffb744, 1.55, 1.55));
            for (let i = 0; i < 6; i++) {
                const ray = this.makeGlow(i%2 ? 0xffb12c : 0xfff5ba, .19, .61, true);
                const angle = i * 60 + index * 17;
                ray.transform.localPosition = new Vector3(-.36*Math.sin(angle*Math.PI/180), .36*Math.cos(angle*Math.PI/180), 0);
                ray.transform.localRotationEuler = new Vector3(0, 0, angle);
                flash.addChild(ray);
            }
            flash.active = false;
            this.sparks.push(flash);
        }
    }

    private buildFire(): void {
        this.fireBase = this.box(2.2, 1.8, 2.2, 0x6b7280, 0, 0.9, 0);
        this.fireBase.name = "FireBase";
        this.fireFlame = new Laya.Sprite3D();
        this.fireFlame.name = "FireFlame";
        this.fireFlame.transform.position = new Vector3(0, 0.55, 0);
        this.scene.addChild(this.fireFlame);
        const outer = this.meshNode(PrimitiveMesh.createCone(0.56, 1.7, 7), 0xff5a1a);
        outer.transform.localPosition = new Vector3(0, 0.85, 0);
        this.fireFlame.addChild(outer);
        const mid = this.meshNode(PrimitiveMesh.createCone(0.38, 1.3, 6), 0xff9a2e);
        mid.transform.localPosition = new Vector3(0.07, 0.68, 0.02);
        this.fireFlame.addChild(mid);
        const inner = this.meshNode(PrimitiveMesh.createCone(0.22, 0.85, 6), 0xffe08a);
        inner.transform.localPosition = new Vector3(0, 0.44, 0);
        this.fireFlame.addChild(inner);
    }

    private buildArrows(): void {
        this.arrows = [];
        for (let index = 0; index < 40; index++) {
            const node = this.mesh(PrimitiveMesh.createCylinder(0.05, 0.7, 6), 0xf2c94c, 0, 0.5, 0);
            node.active = false;
            this.arrows.push({ node, vx: 0, vy: 0, justFired: false, vz: 0, life: 0, pierce: 0, levels:emptyBuild, damage: BASE_DAMAGE, hitIds: [] });
        }
    }

    private loading = false;
    private async loadModels(): Promise<void> {
        if (this.loading || this.modelsLoaded.ready) return;
        this.loading = true;
        this.player.active = false;
        const remote: Record<string, string> = (globalThis as any).__qinMeshes ?? {};
        const paths = Object.keys(remote);
        Object.assign(Laya.URL.urlMapping, remote);
        const hint = "左右躲红圈 · 同侧截火骑";
        let completed = 0;
        this.hintText.text = "正在加载关隘…";
        try {
            // Fetch meshes before the local prefabs so a failed dependency cannot
            // be cached as an incomplete model. Retry only missing meshes.
            const meshes = await Promise.all(paths.map(async path => {
                const mesh = Laya.loader.getRes(path, Laya.Loader.MESH) || await Laya.loader.load(path, {
                    type: Laya.Loader.MESH, ignoreCache: true, silent: true
                }).catch(() => null);
                if (mesh) this.hintText.text = `正在加载关隘 ${++completed}/${paths.length}`;
                return mesh;
            }));
            if (meshes.some(mesh => !mesh)) throw new Error("Missing mesh");
            await Promise.all(MODEL_NAMES.map(async name => {
                if (this.prefabs[name]) return;
                const prefab = await Laya.loader.load(`resources/${name}@0.lh`, {
                    type: Laya.Loader.HIERARCHY, ignoreCache: true
                }).catch(() => null);
                if (prefab) this.prefabs[name] = prefab;
                this.modelsLoaded[name] = !!prefab;
            }));
            if (MODEL_NAMES.some(name => !this.prefabs[name])) throw new Error("Missing prefab");
        } catch {
            this.hintText.text = "资源加载失败 · 检查网络后轻触重试";
            this.loading = false;
            return;
        }
        this.loading = false;
        this.hintText.text = hint;
        this.applyModels();
        this.modelsLoaded.ready = true;
    }

    private painted(prefab: Laya.Prefab): Laya.Sprite3D {
        const node = prefab.create() as Laya.Sprite3D;
        const paint = Laya.Shader3D.getDefineByName("ENABLEVERTEXCOLOR");
        for (let i = 0; i < node.numChildren; i++) {
            const mesh = node.getChildAt(i) as Laya.Sprite3D;
            mesh.getComponent(Laya.MeshRenderer)?.sharedMaterial?.addDefine(paint);
        }
        return node;
    }

    private legPivots(node: Laya.Sprite3D): Limb[] {
        const limbs: Limb[] = [];
        for (const name of ["StrideL", "StrideR", "FrontL", "FrontR", "RearL", "RearR"]) {
            const part = node.getChildByName(name) as Laya.Sprite3D;
            if (!part) continue;
            const side = name.endsWith("L") ? -1 : 1;
            limbs.push({ part, side, rear: name.startsWith("Rear"), height: part.transform.localPosition.y });
        }
        return limbs;
    }

    private attach(part: Laya.Sprite3D, parent: Laya.Sprite3D): void {
        // Both pivots are still in model space at assembly time.
        const offset = new Vector3();
        Vector3.subtract(part.transform.localPosition, parent.transform.localPosition, offset);
        parent.addChild(part);
        part.transform.localPosition = offset;
    }

    private enemyRig(node: Laya.Sprite3D, type: EnemyType): EnemyRig {
        const body = new Laya.Sprite3D();
        body.name = "Gait";
        // Keep ground shadows, collision centres and visual weight shifts separate.
        const parts: Record<string, Laya.Sprite3D> = {};
        for (let i = node.numChildren - 1; i >= 0; --i) {
            const child = node.getChildAt(i) as Laya.Sprite3D;
            if (child.name === "ContactShadow") continue;
            parts[child.name] = child;
            body.addChild(child);
        }
        node.addChild(body);

        if (type === 'infantry') this.attach(parts.Sun, parts.ArmL);
        if (type !== 'wolf') this.attach(parts.Standard, parts.ArmR);
        if (type === 'cavalry') {
            for (const name of ['ArmL', 'ArmR', 'Head', 'Mantle']) this.attach(parts[name], parts.Rider);
        }
        return { body, parts, legs: this.legPivots(body) };
    }

    private animateEnemy(enemy: Enemy, distance: number, dt: number, reaction: number): void {
        const { type, rig, node } = enemy;
        node.transform.rotationEuler = new Vector3(0, enemy.yaw, 0);
        if (!rig) return;
        const { parts, body, legs } = rig;
        enemy.gait += distance * 2 * Math.PI / cycleLength[type];
        const t = enemy.gait;
        const w = enemy.moveWeight = damp(enemy.moveWeight, Math.min(1, distance / Math.max(.001, dt * enemy.speed)), 18, dt);
        const pose = posture(type, t);
        const breath = Math.sin(this.elapsed * 3.1 + enemy.id) * (1 - w);
        const rise = pose.bounce * w;
        body.transform.localPosition = new Vector3(0, rise + .012 * breath, 0);
        body.transform.localRotationEuler = new Vector3(pose.pitch*w + 7*reaction, pose.twist*w, pose.roll*w);
        for (const leg of legs) {
            const foot = footfall(type, t, leg.side, leg.rear);
            leg.part.transform.localRotationEuler = new Vector3(foot.pitch * w, 0, foot.roll * w);
            const pivot = leg.part.transform.localPosition;
            // Shorten stance distance at the ends of the arc to keep the sole down.
            const arc = leg.height * (1 - Math.cos(foot.pitch * w * Math.PI / 180));
            pivot.y = leg.height + foot.lift * w - arc;
            leg.part.transform.localPosition = pivot;
        }
        const s = Math.sin(t) * w, c = Math.cos(t) * w;
        switch (type) {
            case 'infantry':
                parts.ArmL.transform.localRotationEuler = new Vector3(8*w - 6*s, -8*w, 4*c);
                parts.ArmR.transform.localRotationEuler = new Vector3(19*s, 0, -4*w);
                parts.Head.transform.localRotationEuler = new Vector3(5*w, -pose.twist*w, -2*s);
                parts.Mantle.transform.localRotationEuler = new Vector3(-12*w + 7*c, -6*s, 0);
                break;
            case 'cavalry': {
                const rider = parts.Rider.transform;
                const seat = rider.localPosition;
                seat.y = 1.5072 + .076 * Math.max(0, -s);
                rider.localPosition = seat;
                rider.localRotationEuler = new Vector3(-13*w - pose.pitch*w, 0, -1.6*c);
                parts.ArmR.transform.localRotationEuler = new Vector3(-12*w + 7*c, 0, 4*w);
                parts.Mantle.transform.localRotationEuler = new Vector3(-28*w + 10*s, 7*c, 0);
                break;
            }
            case 'wolf':
                parts.Mane.transform.localRotationEuler = new Vector3(-pose.pitch*w - 6*c, -5*s, 0);
                parts.Brush.transform.localRotationEuler = new Vector3(16*s, 19*c + 8*breath, 0);
                break;
            case 'boss':
                parts.ArmR.transform.localRotationEuler = new Vector3(-12*w - 10*s, 0, -5*w);
                parts.ArmL.transform.localRotationEuler = new Vector3(26*s + 8*w, 0, -7*w);
                parts.Head.transform.localRotationEuler = new Vector3(3*w, 6*s, -pose.roll*w*.72);
                parts.Mantle.transform.localRotationEuler = new Vector3(-7*w + 4*c, 10*c, -4*s);
                parts.Crests.transform.localRotationEuler = new Vector3(3*c, 0, -5*s);
                break;
        }
    }

    private rigPlayer(model: Laya.Sprite3D): void {
        const bone = (name: string) => model.getChildByName(name) as Laya.Sprite3D;

        this.torso = bone("player.001") || bone("player");
        this.head = bone("Visage");
        this.sleeves = bone("Sleeves");
        this.silk = [bone("Silk0"), bone("Silk1")];
        this.attach(this.crossbow, this.sleeves);
        for (const part of [this.sleeves, this.head, ...this.silk]) this.attach(part, this.torso);
        for (const leg of this.playerLegs) {
            const side = leg.side < 0 ? "L" : "R";
            leg.shin = bone("Shin" + side);
            leg.foot = bone("Foot" + side);
            this.attach(leg.foot, leg.shin);
            this.attach(leg.shin, leg.part);
        }
    }

    private poseHero(delta: number, target: Enemy | undefined): boolean {
        const m = this.travel;
        const p = this.player.transform.position;
        const to = target?.node.transform.position;
        const yaw = to ? Math.atan2(p.x - to.x, p.z - to.z) * 180 / Math.PI : 0;
        m.face(this.heading.facing(yaw), delta);
        const canFire = this.heading.finish(m, yaw, delta);
        this.player.transform.rotationEuler = new Vector3(0, m.yaw, 0);
        const step = Math.sin(m.phase), lift = Math.cos(m.phase);
        const pivoting = Math.min(1, Math.abs(m.twist) * 1.6) * (1 - m.weight);
        const bob = (.042 * Math.abs(lift) - .021) * m.weight;
        const breathe = Math.sin(m.time * 3.25);
        const hips = Math.max(-38, Math.min(38, wrap(m.hips - m.yaw)));
        const side = m.side * Math.cos(hips * Math.PI / 180) + m.forward * Math.sin(hips * Math.PI / 180);
        const forward = m.forward * Math.cos(hips * Math.PI / 180) - m.side * Math.sin(hips * Math.PI / 180);
        for (const leg of this.playerLegs) {
            const swing = leg.side * step;
            const pivotStep = Math.max(0, leg.side * Math.sin(m.time * 22)) * pivoting;
            const rise = Math.max(0, leg.side * lift) * m.weight + pivotStep * .74;
            const bend = 35 * rise + 6 * m.weight;
            const pitch = swing * 29 * forward + bend * .52;
            const roll = swing * 21 * side;
            const up = .055 * rise - .096 * swing * swing * (side * side + forward * forward);
            leg.part.transform.localPosition = new Vector3(.202 * leg.side, leg.height + up, leg.side * .067 * (1 - m.weight));
            leg.part.transform.localRotationEuler = new Vector3(pitch, hips + leg.side * 6, roll);
            leg.shin!.transform.localRotationEuler = new Vector3(-bend, 0, 0);
            leg.foot!.transform.localRotationEuler = new Vector3(-pitch + bend - rise * 12, 0, -roll);
        }
        this.shotAge += delta;
        const age = this.shotAge;
        const kick = age < .23 ? Math.sin(Math.PI * age / .23) * Math.exp(-11 * age) * 2.6 : 0;
        const recovery = Math.min(1, age / Math.max(.1, this.shootInterval));
        const lower = Math.sin(Math.PI * recovery) ** 2;
        this.aimLift = damp(this.aimLift, target && canFire ? 1 : 0, 22, delta);
        const pitch = -6 * m.forward - 2.3 + 4.5 * kick + 9 * Math.max(0, this.hitTime - .28) / .27;
        this.torso.transform.localPosition = new Vector3(.038 * step * m.weight, .95 + bob + .011 * breathe, .05 * kick);
        this.torso.transform.localRotationEuler = new Vector3(pitch, 2.8 * step * m.weight, 3.8 * m.twist - 7 * m.side);
        this.head.transform.localRotationEuler = new Vector3(-pitch * .5 + .9 * breathe,
            Math.max(-30, Math.min(30, wrap(m.gaze - m.yaw))), 3 * m.side);
        this.sleeves.transform.localRotationEuler = new Vector3(-pitch - 7 * lower + 6 * kick - 13 * (1 - this.aimLift),
            -2.8 * step * m.weight, 3 * m.side);
        this.sleeves.transform.localPosition = new Vector3(0, .493 - .025 * lower, -.015 + .077 * kick);
        for (let i = 0; i < this.silk.length; i++) {
            const flutter = Math.sin(m.time * (5 + i) + i * 1.9);
            this.silk[i].transform.localRotationEuler = new Vector3(6 * flutter - 9 * m.weight,
                -24 * m.twist + 13 * m.side + 5 * flutter, 6 * flutter - 8 * m.weight + 5 * kick);
        }
        const bolt = this.crossbow.getChildByName("Bolt") as Laya.Sprite3D;
        if (bolt) {
            const fraction = Math.min(1, Math.max(0, (age / this.shootInterval - .38) * 3.5));
            bolt.transform.localScale = new Vector3(1,1,Math.max(.001, fraction));
            bolt.active = fraction > 0;
        }
        return !!target && canFire && this.aimLift > .9;
    }

    private safeOffset(z: number): number {
        const camera = this.camera.transform;
        return laneLimit(z, Laya.stage.width, Laya.stage.height, this.camera.fieldOfView,
            camera.position.y, camera.position.z, camera.rotationEuler.x, PLAYER_SCALE);
    }

    private horizontalLimit(z: number): number {
        return Math.min(5.5, this.safeOffset(z) + MAX_PAN);
    }

    private playablePoint(x: number, z: number): {x: number; z: number} {
        z = Math.max(-9, Math.min(.6, z));
        const limit = this.horizontalLimit(z);
        x = Math.max(-limit, Math.min(limit, x));
        // Do not project a drag through the beacon onto the far side of it.
        if (Math.abs(x) < 1.5 && z > -1.5) {
            const previous = this.player.transform.position;
            if (previous.z > -1.5 && Math.abs(previous.x) >= 1.5 && limit >= 1.5) {
                x = Math.sign(previous.x) * 1.5;
            } else z = -1.5;
        }
        const pos = this.resolveObstacles(x, z, .45);
        const edge = this.horizontalLimit(pos.z);
        pos.x = Math.max(-edge, Math.min(edge, pos.x));
        return pos;
    }

    private moveHero(delta: number): void {
        const position = this.player.transform.position;
        // A resize must not become a one-frame velocity spike in the gait solver.
        const visible = this.playablePoint(position.x, position.z);
        position.x = visible.x;
        position.z = visible.z;
        const dest = this.playablePoint(this.moveTarget.x, this.moveTarget.z);
        const walk = this.heading.update(this.travel, dest.x-position.x, dest.z-position.z, this.finger !== null);
        this.travel.advance(position, walk ? dest : position, delta, (x, z) => this.playablePoint(x, z));
        this.player.transform.position = position;
        const cam = this.camera.transform.position;
        cam.x = followX(cam.x, position.x, this.safeOffset(position.z), delta);
        this.camera.transform.position = cam;
        const laneWidth = this.horizontalLimit(position.z);
        // Small distance advantage for the current target prevents left/right flicker.
        let best = Infinity, target: Enemy | undefined;
        for (const enemy of this.enemies) {
            const p = enemy.node.transform.position;
            const priority = enemy.raid && covering(position.x, laneWidth, enemy.raid.lane);
            if (enemy.raid && !priority) continue;
            const score = Math.hypot(p.x - position.x, p.z - position.z)
                - (enemy.id === this.tracking ? .85 : 0) - (priority ? 32 : 0);
            if (score < best) { best = score; target = enemy; }
        }
        this.tracking = target?.id ?? -1;
        this.shootTimer = Math.max(0, this.shootTimer - delta);
        if (this.poseHero(delta, target) && target && this.shootTimer <= 0) {
            this.shoot(target);
            this.shotAge = 0;
            const bolt = this.crossbow.getChildByName("Bolt") as Laya.Sprite3D;
            if (bolt) bolt.active = false;
            this.shootTimer = this.shootInterval;
        }
    }

    private applyModels(): void {
        const playerPrefab = this.prefabs["player"];
        if (playerPrefab && this.player) {
            const old = this.player;
            const model = this.painted(playerPrefab);
            model.name = "Player";
            model.transform.position = new Vector3(old.transform.position.x, 0, old.transform.position.z);
            model.transform.localScale = new Vector3(PLAYER_SCALE, PLAYER_SCALE, PLAYER_SCALE);
            this.scene.removeChild(old);
            this.scene.addChild(model);
            this.player = model;
            this.playerLegs = this.legPivots(model);
            this.contactShadow(model, 1.85, 1.52);
            const crossbowPrefab = this.prefabs["crossbow"];
            if (crossbowPrefab) {
                const bow = crossbowPrefab.create() as Laya.Sprite3D;
                bow.name = "Crossbow";
                bow.transform.localPosition = new Vector3(BOW_ANCHOR.x, BOW_ANCHOR.y, BOW_ANCHOR.z);
                model.addChild(bow);
                this.crossbow = bow;
            } else {
                const bow = this.meshNode(PrimitiveMesh.createBox(0.16, 0.16, 0.8), 0x3a2a18);
                bow.transform.localPosition = new Vector3(BOW_ANCHOR.x, BOW_ANCHOR.y, BOW_ANCHOR.z);
                model.addChild(bow);
                this.crossbow = bow;
            }
            this.rigPlayer(model);
        }
        const beaconPrefab = this.prefabs["beacon"];
        if (beaconPrefab && this.fireBase) {
            const old = this.fireBase;
            const model = this.painted(beaconPrefab);
            model.name = "FireBase";
            model.transform.position = new Vector3(0, 0, 0);
            model.transform.localScale = new Vector3(0.8, 0.8, 0.8);
            this.scene.removeChild(old);
            this.scene.addChild(model);
            this.fireBase = model;
        }
        const arrowPrefab = this.prefabs["arrow"];
        if (arrowPrefab) {
            for (const item of this.arrows) this.scene.removeChild(item.node);
            this.arrows = [];
            for (let index = 0; index < 40; index++) {
                const node = arrowPrefab.create() as Laya.Sprite3D;
                node.name = "Arrow";
                const streak = this.makeGlow(0xffbe4d, .32, 2.05, true);
                streak.transform.localPosition = new Vector3(0, 0, .65);
                node.addChild(streak);
                node.addChild(this.makeGlow(0xffe48a, .46, .46));
                node.active = false;
                node.transform.localScale = new Vector3(0.85, 0.85, 0.85);
                this.scene.addChild(node);
                this.arrows.push({ node, trail:streak, vx: 0, vy: 0, justFired: false, vz: 0, life: 0, pierce: 0, levels:emptyBuild, damage: BASE_DAMAGE, hitIds: [] });
            }
        }
        this.spawnPrefab("courtyard", 0, 0, 0);
        const fire = this.spawnPrefab("flame", 0, 0.76, 0);
        if (fire) {
            this.fireFlame.destroy();
            this.fireFlame = fire;
            this.hearth(fire, 13);
        }
        this.fireLight(0, 1.93, -0.4, 5.1, 1.2);
        this.buildStructures();
    }

    private spawnPrefab(name: ModelName, x: number, y: number, z: number, scale = 1, rotY = 0): Laya.Sprite3D | null {
        const prefab = this.prefabs[name];
        if (!prefab) return null;
        const node = name === "rock" || name === "brazier" ? prefab.create() as Laya.Sprite3D : this.painted(prefab);
        node.name = name;
        node.transform.position = new Vector3(x, y, z);
        node.transform.localScale = new Vector3(scale, scale, scale);
        node.transform.rotationEuler = new Vector3(0, rotY, 0);
        this.scene.addChild(node);
        return node;
    }

    private buildStructures(): void {
        if (this.prefabs["tower"]) {
            for (const x of [-4.7, 4.7]) this.spawnPrefab("tower", x, 0, -10, 1, 180);
        } else {
            this.box(1.9, 2.6, 1.9, 0x54585f, -4.7, 1.3, -10);
            this.box(1.9, 2.6, 1.9, 0x54585f, 4.7, 1.3, -10);
        }
        if (this.prefabs["rampart"]) {
            this.spawnPrefab("rampart", -5.4, 0, -10, 1, 180);
            this.spawnPrefab("rampart", 5.4, 0, -10, 1, 180);
            for (const z of [-8, -4, 0]) {
                this.spawnPrefab("rampart", -7.0, 0, z, 1, -90);
                this.spawnPrefab("rampart", 7.0, 0, z, 1, 90);
            }
            for (const x of [-6, -2, 2, 6]) this.spawnPrefab("rampart", x, 0, 2.4, 1, 0);
        } else {
            this.box(14.4, 1.1, 0.5, 0x8b9097, 0, 0.55, -10);
            this.box(0.5, 1.1, 15.6, 0x8b9097, -7.0, 0.55, -2.2);
            this.box(0.5, 1.1, 15.6, 0x8b9097, 7.0, 0.55, -2.2);
        }
        for (const [x, z] of [[-4.42, -8.6], [4.42, -8.6], [-3.3, 1.26], [3.3, 1.26]]) {
            const node = this.spawnPrefab("banner", x, 0, z, 0.91, x < 0 ? 0 : 180);
            if (node) this.banners.push(node);
        }
        if (this.prefabs["mountain"]) {
            const specs = [
                [-16, -46, 13, 8], [-8, -44, 9, 6], [0, -48, 12, 7],
                [9, -45, 10, 7], [17, -47, 14, 8], [-23, -40, 8, 6], [23, -40, 9, 6]
            ];
            for (const [x, z, h, w] of specs) {
                const node = this.spawnPrefab("mountain", x, -0.1, z, 1, ((x * 37) % 360 + 360) % 360);
                if (node) node.transform.localScale = new Vector3(w, h, w);
            }
        }
        for (const side of [-1, 1]) {
            for (let i = 0; i < 11; i++) {
                const x = side * (5.7 + 0.87 * Math.sin(i * 7.2));
                const z = -15.5 - i * 1.88;
                this.spawnPrefab("pine", x, -0.09, z, 0.78 + (i * 7 % 5) * 0.16, 43 * i);
                this.spawnPrefab("rock", x * 0.83, -0.095, z - 0.54, 0.56 + (i % 4) * 0.16, 64 * i);
            }
            const x = side * 3.22;
            this.spawnPrefab("brazier", x, 0, -8.84, 0.9);
            const flame = this.spawnPrefab("flame", x, 0.94, -8.84, 0.48);
            if (flame) { this.torches.push(flame); this.hearth(flame, 5); }
            this.fireLight(x, 1.64, -8.55, 3.9, 1.5);
        }
    }

    private dangerDisc(inner: boolean): Laya.MeshSprite3D {
        // The outer rim is the exact damage boundary. The inner ring is a timer.
        const size = 128;
        const pixels = new Uint8Array(size * size * 4);
        for (let i = 0; i < size * size; i++) {
            const x = (i % size - 63.5) / 64, z = ((i >> 7) - 63.5) / 64;
            const r = Math.hypot(x, z);
            const notch = Math.min(Math.abs(x), Math.abs(z)) < .035 && r > .72;
            const edge = r > .923 || notch;
            const alpha = r > 1 ? 0 : inner ? (r > .91 ? 242 : 0) : edge ? 250 : 85;
            pixels.set([255, inner ? 210 : edge ? 65 : 19, inner ? 130 : 39, alpha], 4*i);
        }
        const texture = new Laya.Texture2D(size, size, Laya.TextureFormat.R8G8B8A8, false, false);
        texture.setPixelsData(pixels, false, false);
        const mat = new Laya.UnlitMaterial();
        mat.albedoTexture = texture;
        mat.materialRenderMode = Laya.MaterialRenderMode.RENDERMODE_TRANSPARENT;
        mat.cull = Laya.RenderState.CULL_NONE;
        const node = new Laya.MeshSprite3D(PrimitiveMesh.createPlane(2, 2, 1, 1));
        node.meshRenderer.sharedMaterial = mat;
        node.active = false;
        this.scene.addChild(node);
        return node;
    }

    private buildDefense(): void {
        this.danger = this.dangerDisc(false);
        this.countdown = this.dangerDisc(true);
        this.incoming = new Laya.Sprite3D();
        this.scene.addChild(this.incoming);
        this.incoming.addChild(this.makeGlow(0xff3014, 1.9, 1.9));
        const core = this.meshNode(PrimitiveMesh.createSphere(.15, 8, 8), 0xffbe52);
        this.incoming.addChild(core);
        const tail = this.makeGlow(0xff3c13, .48, 1.8, true);
        tail.transform.localPosition = new Vector3(0,0,.6);
        this.incoming.addChild(tail);
        this.incoming.active = false;
        this.impact = this.makeGlow(0xff5125, 1, 1);
        this.scene.addChild(this.impact);
        this.impact.active = false;
        this.hearts = new Laya.Sprite();
        this.hearts.name = 'HeroHearts';
        const mid = Laya.stage.width / 2;
        const space = Math.min(1, Math.max(.5, (mid - 96)/82));
        this.hearts.scale(space, space);
        this.hearts.pos(mid - 92 - space * 82, 62 + (1-space)*10);
        Laya.stage.addChild(this.hearts);
        this.defenseText = new Laya.Text();
        this.defenseText.fontSize = 15;
        this.defenseText.bold = true;
        this.defenseText.align = 'center';
        this.defenseText.width = 140;
        this.defenseText.stroke = 3;
        this.defenseText.strokeColor = '#171428';
        this.defenseText.visible = false;
        Laya.stage.addChild(this.defenseText);
        this.paintHearts();
    }

    private paintHearts(): void {
        const g = this.hearts.graphics;
        g.clear();
        g.drawRoundRect(0,0,82,21,9,9,9,9,'rgba(12,25,46,.95)','#bc8d4d',1);
        for (let i = 0; i < MAX_HEARTS; i++) {
            const x = 11 + 15*i;
            g.drawPoly(x,10,[0,6,-6,0,-6,-3,-4,-5,-2,-5,0,-3,2,-5,4,-5,6,-3,6,0],
                i < this.heartsLeft ? '#ff5b5a' : '#39425c', i < this.heartsLeft ? '#ffc18d' : '#69748c', .8);
        }
    }

    private clearStrike(): void {
        this.strike = null;
        this.danger.active = this.countdown.active = this.incoming.active = false;
    }

    private selectAttacker(): Enemy | undefined {
        const hero = this.player.transform.position;
        let best = Infinity, source: Enemy | undefined;
        for (const enemy of this.enemies) {
            if (enemy.raid || enemy.hp <= 0 || enemy.chill.frozen > 0) continue;
            const p = enemy.node.transform.position;
            const distance = Math.hypot(p.x - hero.x, p.z - hero.z);
            if (distance > attackProfile[enemy.type].reach || Math.abs(p.x) > 3.4) continue;
            if (enemy.type === 'wolf' && (p.z < -9 || hero.z > -1.5)) continue;
            const score = distance - (enemy.type === 'boss' ? 30 : enemy.type === 'wolf' ? 6 : 0);
            if (score < best) { source = enemy; best = score; }
        }
        return source;
    }

    private updateDefense(dt: number): void {
        const hero = this.player.transform.position;

        this.hitTime = Math.max(0, this.hitTime - dt);
        this.hearts.alpha = this.hitTime > 0 ? .72 + .28*Math.cos(this.hitTime*25) : 1;
        this.feedback = Math.max(0, this.feedback - dt);
        this.impact.active = this.feedback > .44;
        if (this.impact.active) {
            const k = (this.feedback-.44) * 16;
            this.impact.transform.localScale = new Vector3(k,k,k);
        }
        if (!this.strike && (this.attackWait -= dt) <= 0) {
            const source = this.selectAttacker();
            if (source) {
                this.strike = new Strike(source.type, source.id, source.node.transform.position, this.impactHeight(source), hero);
                this.danger.active = this.countdown.active = true;
                this.danger.transform.position = new Vector3(hero.x,.062,hero.z);
                this.countdown.transform.position = new Vector3(hero.x,.074,hero.z);
                const r = this.strike.profile.radius;
                this.danger.transform.localScale = new Vector3(r, 1, r);
            }
        }
        const attack = this.strike;
        if (attack) {
            const source = this.enemies.find(e => e.id === attack.sourceId);
            // Interrupt the wind-up by killing the attacker. A launched shot still lands.
            if (!source && (attack.flight <= 0 || attack.type === 'wolf')) {
                this.clearStrike();
                this.attackWait = .65;
            } else {
                attack.elapsed += dt;
                const t = attack.flight;
                if (source && attack.type === 'wolf') {
                    // Move the actual hitbox with the wolf; the player can sidestep or interrupt it.
                    const dx = attack.x - attack.fromX, dz = attack.z - attack.fromZ;
                    source.yaw = turn(source.yaw, Math.atan2(-dx, -dz)*180/Math.PI, 20, 720, dt);
                    const landing = this.resolveObstacles(attack.fromX + t*dx, attack.fromZ + t*dz, source.radius*.9);
                    source.node.transform.position = new Vector3(landing.x, source.yBase, landing.z);
                }
                const r = attack.profile.radius * Math.max(.02, 1-attack.progress);
                this.countdown.transform.localScale = new Vector3(r,1,r);
                this.incoming.active = t > 0 && attack.type !== 'wolf';
                if (this.incoming.active) {
                    const dx = attack.x - attack.fromX, dz = attack.z - attack.fromZ;
                    const arc = attack.type === 'boss' ? 13 : 9;
                    this.incoming.transform.position = new Vector3(attack.fromX + dx*t,
                        attack.height*(1-t) + arc*t*(1-t) + .18*t, attack.fromZ + dz*t);
                    this.incoming.transform.rotationEuler = new Vector3(Math.atan2(.18-attack.height+arc*(1-2*t),
                        Math.hypot(dx,dz))*57.296,Math.atan2(-dx,-dz)*57.296,0);
                    const size = attack.type === 'boss' ? 1.65 : 1;
                    this.incoming.transform.localScale = new Vector3(size,size,size);
                }
                if (attack.progress >= 1) {
                    const damage = attack.damageAt(hero);
                    this.impact.transform.position = new Vector3(attack.x,.22,attack.z);
                    this.feedback = .72;
                    this.defenseText.text = damage ? `受击  −${damage}` : '闪避';
                    this.defenseText.color = damage ? '#ff8e74' : '#93ffdf';
                    if (damage) {
                        this.heartsLeft = Math.max(0, this.heartsLeft - damage);
                        this.hitsTaken++;
                        this.hitTime = .55;
                        this.paintHearts();
                        try { (globalThis as any).wx?.vibrateShort?.({type:'medium'}); } catch { /* optional */ }
                    } else this.dodges++;
                    this.clearStrike();
                    this.attackWait = attack.type === 'boss' ? 1.1 : [0, 2.7, 2.15, 1.65][this.wave];
                }
            }
        }
        this.defenseText.visible = !!this.strike || this.feedback > 0;
        if (this.defenseText.visible) {
            if (this.strike) {
                this.defenseText.text = this.strike.damageAt(hero) ? '移出红圈' : '';
                this.defenseText.color = '#ffb18b';
            }
            const screen = new Laya.Vector4();
            this.camera.worldToViewportPoint(new Vector3(hero.x,3.35,hero.z),screen);
            this.defenseText.pos(Math.min(Laya.stage.width-140,Math.max(0,screen.x-70)),screen.y-22);
        }
    }

    private buildText(): void {
        const width = Laya.stage.width || 720;
        const hintBg = new Laya.Sprite();
        hintBg.name = "HintBg";
        const mid = width / 2, bottom = Laya.stage.height - 52;
        const strip = hintBg.graphics;
        strip.drawPoly(mid, bottom, [-134,0,134,0,123,15,134,30,-134,30,-123,15], "rgba(8,24,45,0.9)", "#b99154", 1);
        for (const side of [-1, 1]) strip.drawPoly(mid + side * 113, bottom + 15, [0,-4,4,0,0,4,-4,0], "#e6b469");
        Laya.stage.addChild(hintBg);
        this.hintText = new Laya.Text();
        this.hintText.name = "HintText";
        this.hintText.text = "左右躲红圈 · 同侧截火骑";
        this.hintText.fontSize = 14;
        this.hintText.color = "#ffedc9";
        this.hintText.align = "center";
        this.hintText.width = width;
        this.hintText.pos(0, bottom + 5);
        Laya.stage.addChild(this.hintText);
        this.hintBg = hintBg;

        const bar = new Laya.Sprite();
        bar.name = "FireBar";
        bar.pos(mid, 62);
        const g = bar.graphics;
        g.drawPoly(0,0,[-92,3,-78,3,-70,-5,70,-5,78,3,92,3,80,26,62,31,-62,31,-80,26],"rgba(8,23,42,.94)","#d6a662",1.1);
        for (const s of [-1,1]) {
            g.drawLines(0,0,[s*82,6,s*72,6,s*66,0,s*37,0],"#926339",1);
            g.drawPoly(s*59,11,[0,-5,4,0,0,5,-4,0],"#e9b964");
        }
        g.drawPoly(0,0,[-112,24,112,24,104,35,-104,35],"#091829","#ddae69",1);
        g.drawCircle(-115,29,12,"#392837","#e9b964",1.2);
        g.drawPoly(-115,29,[0,-9,3,-3,5,-5,7,2,4,7,-3,8,-7,3,-5,-4,-3,0],"#ff8838");
        g.drawPoly(-115,29,[0,-2,3,4,1,7,-2,6,-3,3],"#fff4a2");
        const purse = Math.min(97, mid - 58);
        g.drawRoundRect(purse,0,55,21,9,9,9,9,"rgba(12,25,46,.9)","#bc8d4d",1);
        g.drawCircle(purse+8,10.5,9,"#ec992c","#ffe091",1.5);
        g.drawRect(purse+5,7.5,6,6,"#805123","#ffcc57",1);
        Laya.stage.addChild(bar);
        this.hpBarFill = new Laya.Sprite();
        this.hpBarFill.name = "FireBarFill";
        this.hpBarFill.pos(mid - 103, 89);
        Laya.stage.addChild(this.hpBarFill);
        this.waveText = new Laya.Text();
        this.waveText.name = "WaveText";
        this.waveText.fontSize = 15;
        this.waveText.bold = true;
        this.waveText.color = "#ffe4ad";
        this.waveText.align = "center";
        this.waveText.width = width;
        this.waveText.pos(0, 62);
        Laya.stage.addChild(this.waveText);
        this.coinText = new Laya.Text();
        this.coinText.name = "CoinText";
        this.coinText.fontSize = 14;
        this.coinText.bold = true;
        this.coinText.color = "#ffdd82";
        this.coinText.align = "center";
        this.coinText.width = 34;
        this.coinText.pos(mid + purse + 18, 63);
        Laya.stage.addChild(this.coinText);

        this.raidHud = new Laya.Sprite();
        this.raidHud.visible = false;
        Laya.stage.addChild(this.raidHud);
        this.raidNotice = new Laya.Text();
        this.raidNotice.fontSize = 16;
        this.raidNotice.bold = true;
        this.raidNotice.stroke = 3;
        this.raidNotice.strokeColor = "#10162a";
        this.raidNotice.align = "center";
        this.raidNotice.width = width;
        this.raidNotice.pos(0, Laya.stage.height - 87);
        this.raidNotice.visible = false;
        Laya.stage.addChild(this.raidNotice);

        this.resultBg = new Laya.Sprite();
        this.resultBg.name = "ResultBg";
        this.resultBg.graphics.drawRect(0, 0, width, 143, "rgba(8, 22, 43, 0.88)", "#e1b66c", 1.2);
        this.resultBg.pos(0, 320);
        this.resultBg.visible = false;
        Laya.stage.addChild(this.resultBg);
        this.resultText = new Laya.Text();
        this.resultText.name = "ResultText";
        this.resultText.fontSize = 29;
        this.resultText.bold = true;
        this.resultText.color = "#ffd166";
        this.resultText.stroke = 3;
        this.resultText.strokeColor = "#3a2a18";
        this.resultText.align = "center";
        this.resultText.width = width;
        this.resultText.pos(0, 329);
        this.resultText.visible = false;
        Laya.stage.addChild(this.resultText);
        this.resultSummary = new Laya.Text();
        this.resultSummary.name = "ResultSummary";
        this.resultSummary.align = "center";
        this.resultSummary.fontSize = 15;
        this.resultSummary.leading = 6;
        this.resultSummary.color = "#ffe6b7";
        this.resultSummary.width = width;
        this.resultSummary.wordWrap = true;
        this.resultSummary.pos(0,373);
        this.resultSummary.visible = false;
        Laya.stage.addChild(this.resultSummary);
    }

    private finishBattle(won: boolean): void {
        this.state = won ? "win" : "lose";
        this.pause();
        this.hideCards();
        this.buildLabel.visible = false;
        this.raidHud.visible = this.raidNotice.visible = false;
        this.hintBg.visible = this.hintText.visible = false;
        this.clearStrike();
        this.defenseText.visible = false;
        this.resultText.text = won ? "关隘守住！" : this.heartsLeft <= 0 ? "弩手倒下了" : "关破…烽火熄灭了";
        const total = this.intercepts + this.launched;
        this.resultSummary.fontSize = 13;
        this.resultSummary.text = `拦截火骑 ${this.intercepts}/${total}   闪避 ${this.dodges}   烽火 ${Math.ceil(this.fireHp)}/100\n${this.draft.summary() || "基础秦弩"}\n轻触再战`;
        for (const item of [this.resultBg,this.resultText,this.resultSummary]) {
            item.visible = true;
            Laya.stage.addChild(item);
        }
    }

    private buildSkillUI(): void {
        const label = (size:number, color:string) => {
            const text = new Laya.Text();
            text.align = 'center';
            text.width = Laya.stage.width;
            text.color = color;
            text.bold = true;
            text.fontSize = size;
            text.stroke = 2;
            text.strokeColor = '#0b152a';
            text.visible = false;
            Laya.stage.addChild(text);
            return text;
        };
        this.buildLabel = label(16, '#ffe09b');
        this.buildLabel.y = Laya.stage.height-48;
        this.choiceShade = new Laya.Sprite();
        this.choiceShade.visible = false;
        Laya.stage.addChild(this.choiceShade);
        this.choiceBanner = label(23, '#ffe09b');
        this.choiceFoot = label(14, '#fff2ca');
        for (let i=0;i<10;i++) {
            const ice = i<4;
            const node = this.makeGlow(ice ? 0x57caff : 0xff8128,1,1);
            node.active = false;
            this.scene.addChild(node);
            this.pulses.push({node,ice,age:0,radius:0});
        }
    }

    private buildCard(): UpgradeCard {
        const sprite = new Laya.Sprite();
        sprite.name = 'UpgradeCard';
        const line = (y: number, size: number, color: string, bold = false) => {
            const label = new Laya.Text();
            label.align = 'center';
            label.fontSize = size;
            label.color = color;
            label.bold = bold;
            label.y = y;
            sprite.addChild(label);
            return label;
        };
        const card: UpgradeCard = {
            sprite, title:line(63,18,'#fff0c7',true), desc:line(94,13,'#fff3de'),
            recipe:line(132,12,'#e0c68f'), detail:line(153,12,'#8fc1cb'),
            id:'multi', x:0, y:0, width:0, height:0, visible:false
        };
        sprite.visible = false;
        Laya.stage.addChild(sprite);
        this.cards.push(card);
        return card;
    }

    private paintCard(card: UpgradeCard, choice: UpgradeChoice): void {
        const { id, ready, level } = choice;
        const w = card.width, h = card.height, cx = w / 2, cy = 34;
        const color = skills[id].color, gold = '#ffe09b';
        const g = card.sprite.graphics;
        g.clear();
        g.drawRoundRect(0,0,w,h,9,9,9,9,'#0c2036',ready.length ? gold : '#bd9257',ready.length ? 2.6 : 1.4);
        g.drawRoundRect(5,5,w-10,h-10,6,6,6,6,ready.length ? '#48301e' : '#132c44',ready.length ? '#ffbd4e' : '#475263',1);
        g.drawCircle(cx,cy,21,'#0c2135',color,1.3);
        if (id === 'frost') {
            for (let j=0;j<6;j++) {
                const a=j*Math.PI/3, x=Math.sin(a), y=Math.cos(a);
                g.drawLines(cx,cy,[0,0,x*16,y*16],color,1.8);
                for (const side of [-1,1]) g.drawLines(cx,cy,[x*9,y*9,x*12+side*y*4,y*12-side*x*4],color,1.4);
            }
        } else if (id === 'crit' || id === 'boom') {
            const points:number[] = [];
            for (let j=0;j<16;j++) {
                const r = j%2 ? 6 : j%4 ? 11 : 17;
                points.push(Math.sin(j*Math.PI/8)*r, Math.cos(j*Math.PI/8)*r);
            }
            g.drawPoly(cx,cy,points,color,gold,1);
            if (id === 'crit') g.drawCircle(cx,cy,6,'#102338',gold,1);
        } else {
            const count = id === 'scatter' || id === 'multi' ? 3 : 1;
            for (let j=0; j<count; j++) {
                const t = j-(count-1)*.5, x = t * (id === 'scatter' ? 12 : 8);
                g.drawLines(cx,cy,[id === 'scatter' ? t*3 : x,13,x,-10],color,2);
                g.drawPoly(cx+x,cy-10,[0,-6,4,4,0,2,-4,4],gold);
            }
            if (id === 'speed') for (const y of [-2,5,12]) g.drawLines(cx,cy+y,[-9,0,0,-5,9,0],gold,1.5);
            if (id === 'pierce') g.drawLines(cx,cy,[-13,-1,0,5,13,-1],gold,2);
        }
        for (let j=0;j<cap(id);j++) {
            const x = cx + (j - (cap(id)-1)/2)*14;
            g.drawPoly(x,86,[-4,0,0,-3,4,0,0,3], j<level ? color : '#344d61',color,1);
        }
        g.drawLines(cx,121,[-w*.34,0,w*.34,0],'#816343',1);
        card.title.color = color;
        for (const [label,text,size] of [[card.title,`${choice.name} ${level}级`,15],[card.desc,choice.desc,13],
            [card.recipe,choice.recipe,12],[card.detail,choice.detail,12]] as const) {
            label.width = w;
            label.fontSize = Math.min(size, Math.floor((w-10) / text.length));
            label.text = text;
        }
        card.detail.color = ready.length ? gold : '#9dc8d3';
    }

    private startWave(number: number): void {
        this.wave = number;
        const quick = /[?&]quick=1/.test(String(location?.search ?? ""));
        this.spawnQueue = quick ? [3, 4, 6][number - 1] : [8, 14, 18][number - 1];
        this.spawnedInWave = 0;
        this.waveText.text = `第 ${number} / 3 波`;
    }

    private armRider(node: Laya.Sprite3D): Laya.Sprite3D {
        const guard = this.meshNode(PrimitiveMesh.createCylinder(.42, .09, 8), 0xb48345);
        guard.name = 'FireGuard';
        guard.transform.localPosition = new Vector3(-.52,1.58,-.26);
        guard.transform.localRotationEuler = new Vector3(90,0,0);
        node.addChild(guard);
        const face = this.meshNode(PrimitiveMesh.createCylinder(.34,.11,8),0x273b55);
        guard.addChild(face);
        const jar = new Laya.Sprite3D();
        node.addChild(jar);
        jar.transform.localPosition = new Vector3(-.52, 1.59, .06);
        const clay = this.meshNode(PrimitiveMesh.createSphere(.32, 9, 8), 0xcc3d20);
        jar.addChild(clay);
        for (const y of [-.17, .16]) {
            const rim = this.meshNode(PrimitiveMesh.createCylinder(.29, .065, 10), 0xffb44c);
            rim.transform.localPosition = new Vector3(0, y, 0);
            jar.addChild(rim);
        }
        const flame = this.painted(this.prefabs.flame!);
        flame.transform.localScale = new Vector3(.43, .54, .43);
        flame.transform.localPosition = new Vector3(0,.22,0);
        jar.addChild(flame);
        jar.addChild(this.makeGlow(0xff7c1b, 2.5, 2.5));
        return jar;
    }

    private reportRaid(message: string, good: boolean): void {
        this.raidNotice.text = message;
        this.raidNotice.color = good ? '#88ffdb' : '#ffac83';
        this.noticeTime = 1.15;
    }

    private drawRaid(delta: number): void {
        const enemy = this.enemies.find(e => e.raid);
        const hud = this.raidHud;
        hud.visible = !!enemy;
        this.noticeTime = Math.max(0, this.noticeTime - delta);
        this.raidNotice.visible = this.noticeTime > 0 || !!enemy;
        if (!enemy?.raid) return;
        const { lane } = enemy.raid;
        const hero = this.player.transform.position;
        const locked = covering(hero.x, this.horizontalLimit(hero.z), lane);
        const guard = enemy.node.getChildByName('FireGuard') as Laya.Sprite3D;
        guard.active = !locked;
        const color = locked ? '#62ffcd' : '#ff8d43';
        const p = enemy.node.transform.position;
        const screen = new Laya.Vector4();
        this.camera.worldToViewportPoint(new Vector3(p.x,3.45,p.z),screen);
        hud.pos(Math.min(Laya.stage.width - 30, Math.max(39, screen.x)), Math.max(114,screen.y - 9));
        const g = hud.graphics;
        g.clear();
        g.drawRoundRect(-22,-4,44,8,4,4,4,4,'#1b1723','#ebad62',1);
        g.drawRect(-19,-2,38 * fuseRemaining(p.z),4,color);
        g.drawPoly(0,7,[-6,0,6,0,0,6],color);
        if (locked) {
            for (const s of [-1,1]) g.drawLines(0,0,[s*20,-8,s*26,-8,s*26,7,s*20,7],color,2);
        }
        if (!locked) {
            g.drawPoly(-30,0,[-7,-6,0,-9,7,-6,6,3,0,9,-6,3], '#233956', '#ffca74', 1.5);
            g.drawLines(-30,0,[-3,-2,0,2,3,-2], '#ffe3ad', 1.5);
        }
        if (this.noticeTime <= 0) {
            this.raidNotice.text = locked ? '已锁定火罐' : lane < 0 ? '←  左移截火骑' : '右移截火骑  →';
            this.raidNotice.color = color;
        }
    }

    private detonate(enemy: Enemy): void {
        const pos = enemy.node.transform.position;
        this.intercepts++;
        let hits = 0;
        for (const other of this.enemies) {
            if (other.hp <= 0 || other === enemy || other.raid) continue;
            const p = other.node.transform.position;
            if (Math.hypot(p.x-pos.x, p.z-pos.z) <= BLAST_RADIUS) {
                other.hp -= 3;
                other.flash = .15;
                hits++;
            }
        }
        this.blastHits += hits;
        this.reportRaid(hits ? `截爆火罐 · 波及 ${hits} 人` : '截爆火罐', true);
        this.raidBurst.transform.position = new Vector3(pos.x, 1.2, pos.z);
        this.raidBurst.active = true;
        this.burstTime = .38;
    }

    private updateRaidEffects(delta: number): void {
        if (this.burstTime > 0) {
            this.burstTime = Math.max(0,this.burstTime-delta);
            const size = 1 + 7 * Math.sin(this.burstTime/.38*Math.PI);
            this.raidBurst.transform.localScale = new Vector3(size,size,size);
            this.raidBurst.active = this.burstTime > 0;
        }
        for (const shot of this.fireShots) {
            shot.time += delta;
            const t = Math.min(1, shot.time/.66);
            shot.node.transform.position = new Vector3(shot.x*(1-t), 1.7 + 3.4*4*t*(1-t), GATE_Z*(1-t));
            if (t >= 1) {
                shot.node.destroy();
                this.fireHp = Math.max(0, this.fireHp - FIRE_DAMAGE);
                this.reportRaid(`敌火命中 · 烽火 −${FIRE_DAMAGE}`, false);
            }
        }
        if (this.fireShots.length) this.fireShots = this.fireShots.filter(shot => shot.time < .66);
    }

    private spawnEnemy(): void {
        this.spawnedInWave++;
        const boss = this.wave === 3 && this.spawnQueue === 1;
        const roll = this.rnd();
        let type: EnemyType;
        if (boss) { type = "boss"; this.bossSpawned = true; }
        else if (this.wave === 1) type = "infantry";
        else if (this.wave === 2) type = this.spawnedInWave <= 2
            ? (this.spawnedInWave === 1 ? "infantry" : "cavalry")
            : roll < 0.5 ? "infantry" : "cavalry";
        else if (this.wave === 3) type = this.spawnedInWave === 1 ? "infantry"
            : this.spawnedInWave === 2 ? "cavalry"
                : this.spawnedInWave === 3 ? "wolf"
                    : roll < 0.4 ? "infantry" : roll < 0.7 ? "cavalry" : "wolf";
        else type = "infantry";
        const lane = boss ? 0 : raidLane(this.seed, this.wave, this.spawnedInWave);
        if (lane) type = "cavalry";
        const table: Record<EnemyType, { hp: number; speed: number; radius: number; attack: number; tint: number; coins: number }> = {
            infantry: { hp: 3, speed: 1.5, radius: 0.55, attack: 5, tint: 0xa33b2e, coins: 1 },
            cavalry: { hp: 2, speed: 2.6, radius: 0.6, attack: 6, tint: 0x2e86ab, coins: 2 },
            wolf: { hp: 2, speed: 2.2, radius: 0.6, attack: 6, tint: 0x8d99ae, coins: 2 },
            boss: { hp: 14, speed: 0.9, radius: 1.1, attack: 9, tint: 0x8b1a1a, coins: 25 }
        };
        const entry = table[type];
        const spawnRoll = this.rnd();
        const spawn = spawnRoll < 0.55
            ? { x: (this.rnd() - 0.5) * 12, z: -24 }
            : spawnRoll < 0.775
                ? { x: -9.0, z: -16 - this.rnd() * 6 }
                : { x: 9.0, z: -16 - this.rnd() * 6 };
        // The infantry screen enters the other lane just before the rider.
        const nextRaid = raidLane(this.seed, this.wave, this.spawnedInWave+1);
        if (lane) {
            spawn.x = lane*2.12;
            spawn.z = RAID_SPAWN_Z;
        } else if (nextRaid) {
            spawn.x = -nextRaid*1.6;
            spawn.z = -17.4;
        } else if (raidLane(this.seed, this.wave, this.spawnedInWave-1)) {
            spawn.x = 0;
            spawn.z = -18.95;
        }
        const prefab = this.prefabs[type];
        let node: Laya.Sprite3D;
        let yBase: number;
        if (prefab) {
            node = this.painted(prefab);
            const beast = type === "wolf" || type === "cavalry";
            this.contactShadow(node, type === "boss" ? 2.6 : 1.65, beast ? 2.95 : 1.44);
            node.name = "Enemy";
            node.transform.rotationEuler = new Vector3(0, 180, 0);
            node.transform.position = new Vector3(spawn.x, 0, spawn.z);
            this.scene.addChild(node);
            yBase = 0;
        } else {
            node = this.mesh(PrimitiveMesh.createSphere(entry.radius, 8, 10), entry.tint, spawn.x, entry.radius, spawn.z);
            node.name = "Enemy";
            yBase = entry.radius;
        }
        const typeScale: Record<EnemyType, number> = { infantry: 1.16, cavalry: 1.15, wolf: 1.32, boss: 1.12 };
        const scale = typeScale[type];
        node.transform.localScale = new Vector3(scale, scale, scale);
        this.enemySeq++;
        const rig = prefab ? this.enemyRig(node, type) : null;
        this.enemies.push({
            raid: lane ? { lane, jar: this.armRider(node) } : undefined,
            chill:clearChill(), node, rig, yaw: 180, moveWeight: 0, gait: this.enemySeq, id: this.enemySeq, type, hp: lane ? 4 + this.wave : entry.hp, speed: lane ? 2.5 : entry.speed,
            radius: entry.radius, attack: entry.attack, coins: entry.coins, flash: 0, color: entry.tint, yBase, scale
        });
    }

    private openUpgrade(): void {
        this.upgradeChoices = this.draft.offer().map(id => this.draft.describe(id));
        const width = Laya.stage.width, height = Laya.stage.height;
        const gap = 7, cardWidth = Math.min(174, Math.floor((width - 32)/3));
        const startX = (width - 3*cardWidth - 2*gap)/2, y = Math.round(height*.45 - 93);
        this.choiceShade.graphics.clear();
        this.choiceShade.graphics.drawRect(0,0,width,height,'rgba(4,12,28,.58)');
        this.choiceShade.visible = true;
        this.choiceBanner.pos(0,y-56);
        this.choiceBanner.text = this.upgradeChoices.some(c => c.ready.length) ? '金边弩术可进化' : '选择弩术';
        this.choiceBanner.visible = true;
        this.choiceFoot.visible = true;
        this.choiceFoot.pos(0,y+202);
        this.choiceFoot.text = this.draft.summary() || '核心升至三级，配合辅助弩术自动进化';
        this.choiceFoot.fontSize = 13;
        this.choiceFoot.wordWrap = true;
        this.choiceFoot.leading = 4;
        for (const [index, choice] of this.upgradeChoices.entries()) {
            const card = this.cards[index] ?? this.buildCard();
            card.id = choice.id;
            card.width = cardWidth;
            card.height = 186;
            card.x = startX + index*(cardWidth+gap);
            card.y = y;
            card.sprite.size(card.width,card.height);
            card.sprite.pos(card.x,card.y);
            card.visible = card.sprite.visible = true;
            this.paintCard(card,choice);
        }
        this.pause();
        this.state = 'upgrade';
    }

    private hideCards(): void {
        this.choiceShade.visible = this.choiceBanner.visible = this.choiceFoot.visible = false;
        for (const card of this.cards) card.visible = card.sprite.visible = false;
    }

    private applyUpgrade(card: UpgradeCard): void {
        if (this.state !== 'upgrade' || !card.visible) return;
        const unlocked = this.draft.pick(card.id);
        const levels = this.draft.levels;
        this.shootInterval = BASE_INTERVAL / 1.25 ** levels.speed;
        this.buildLabel.color = unlocked.length ? '#ffe398' : skills[card.id].color;
        this.buildLabel.text = unlocked.length ? `进化 · ${unlocked.map(id => ultimate[id]).join(' + ')}`
            : `${skills[card.id].name} ${levels[card.id]}  ·  ${skills[card.id].effects[levels[card.id]-1]}`;
        this.buildTime = unlocked.length ? 2 : 1.1;
        this.hintBg.visible = this.hintText.visible = false;
        this.hideCards();
        this.state = 'play';
    }

    private closestLink(hit: Enemy, blocked: number[], range = Infinity): Enemy | undefined {
        const origin = hit.node.transform.position;
        let result: Enemy | undefined;
        for (const other of this.enemies) {
            if (other === hit || other.hp <= 0 || other.raid || blocked.includes(other.id)) continue;
            const p = other.node.transform.position;
            const distance = Math.hypot(p.x-origin.x,p.z-origin.z);
            if (distance < range) { result = other; range = distance; }
        }
        return result;
    }

    private splash(center: Enemy, radius: number, damage: number, ice: boolean): void {
        const origin = center.node.transform.position;
        const pulse = this.pulses.find(p => !p.node.active && p.ice === ice);
        if (pulse) {
            pulse.node.active = true;
            pulse.node.transform.position = new Vector3(origin.x,1,origin.z);
            pulse.radius = radius;
            pulse.age = 0;
            pulse.node.transform.localScale = new Vector3(1,1,1);
        }
        for (const other of this.enemies) {
            if (other === center || other.hp <= 0 || other.raid) continue;
            const p = other.node.transform.position;
            if (Math.hypot(p.x-origin.x,p.z-origin.z) > radius) continue;
            other.hp -= damage;
            other.flash = .15;
            if (!ice) this.statBoomHits++;
        }
    }

    private elementalHit(arrow: Arrow, hit: Enemy): void {
        const levels = arrow.levels;
        const power = arrow.damage / BASE_DAMAGE;
        if (levels.boom) {
            const radius = splashRadius[levels.boom];
            const chain = evolved(levels,'boom') ? this.closestLink(hit,[],radius) : undefined;
            this.splash(hit,radius,splashDamage[levels.boom]*power,false);
            if (chain) {
                this.procs.boom++;
                this.splash(chain,2.3,.85*power,false);
            }
        }
        if (levels.frost && (hit.hp > 0 || (hit.chill.frozen && evolved(levels,'frost')))) {
            const effect = applyFrost(hit.chill, levels, hit.type === 'boss' || !!hit.raid);
            if (!hit.frostAura && hit.hp > 0) {
                hit.frostAura = this.makeGlow(0x5acbff,2.2,2.6);
                hit.frostAura.transform.localPosition = new Vector3(0,1,0);
                hit.node.addChild(hit.frostAura);
            }
            if (effect === 'freeze') this.freezes++;
            if (effect === 'shatter') {
                this.procs.frost++;
                hit.hp -= 1.15*power;
                this.splash(hit,2.6,.85*power,true);
            }
        }
    }

    private impactHeight(target: Enemy): number {
        return target.type === "boss" ? 2.48 : target.type === "wolf" ? 1.2 : target.type === "cavalry" ? 1.98 : 1.45;
    }

    private shoot(target: Enemy): void {
        const {x: releaseX,z: releaseZ} = this.player.transform.position;
        const levels = this.draft.levels;
        const { angles, rain } = volley(levels, this.shotStats.shots+1);
        if (rain) this.procs.multi++;
        const to = target.node.transform.position;
        const origin = new Vector3();
        Vector3.transformCoordinate(new Vector3(0, 0.098, -0.73), this.crossbow.transform.worldMatrix, origin);
        const { x: muzzleX, y: bowY, z: muzzleZ } = origin;
        const baseAngle = Math.atan2(to.x - muzzleX, to.z - muzzleZ);
        let fired = 0;
        for (let index = 0; index < angles.length; index++) {
            const arrow = this.arrows.find(item => !item.node.active);
            if (!arrow) break;
            const angle = baseAngle + angles[index];
            fired++;
            arrow.node.active = true;
            arrow.node.transform.position = new Vector3(muzzleX, bowY, muzzleZ);
            arrow.vx = Math.sin(angle) * 20;
            arrow.vz = Math.cos(angle) * 20;
            arrow.life = 1.0;
            arrow.vy = (this.impactHeight(target) - bowY) * 20 / Math.max(1.5, Math.hypot(to.x - muzzleX, to.z - muzzleZ));
            arrow.justFired = true;
            arrow.levels = levels;
            arrow.pierce = levels.pierce;
            arrow.aimedAt = target.raid && covering(releaseX, this.horizontalLimit(releaseZ), target.raid.lane) ? target.id : 0;
            arrow.damage = BASE_DAMAGE * (index === 0 ? 1 : .55);
            if (arrow.trail) {
                const tint = levels.frost ? 0x69ddff : levels.boom ? 0xff702b : levels.pierce ? 0x55ffbb : 0xffbe4d;
                arrow.trail.meshRenderer.sharedMaterial = this.glowMaterial(tint,true);
                arrow.trail.transform.localScale = new Vector3(rain ? 1.6 : 1, levels.pierce ? 1.45 : 1,1);
            }
            arrow.hitIds = [];
            arrow.node.transform.rotationEuler = new Vector3(0, Math.atan2(-arrow.vx, -arrow.vz) * 57.3, 0);
        }
        const release = this.player.transform.position;
        this.lastReleaseDistance = Math.hypot(muzzleX-release.x, muzzleZ-release.z);
        this.lastShotOrigin = { x: muzzleX, y: bowY, z: muzzleZ };
        this.lastShotCount = fired;
        this.shotStats.shots++;
        this.shotStats.arrows += fired;
    }

    private press(event: Laya.Event): void {
        if (!this.modelsLoaded.ready) { this.loadModels(); return; }
        if (this.finger !== null) return;
        if (this.resultText.visible) { this.restart(); return; }
        if (this.state === "upgrade") {
            for (const card of this.cards) {
                if (!card.visible) continue;
                if (event.stageX >= card.x && event.stageX <= card.x + card.width &&
                    event.stageY >= card.y && event.stageY <= card.y + card.height) {
                    this.applyUpgrade(card);
                    return;
                }
            }
            return;
        }
        if (this.state !== "play") return;
        this.finger = event.touchId;
        this.origin = { x: event.stageX, y: event.stageY };
        this.startWorld.x = this.player.transform.position.x;
        this.startWorld.z = this.player.transform.position.z;
        this.moveTarget = { x: this.startWorld.x, z: this.startWorld.z };
        this.hintText.visible = false;
        this.hintBg.visible = false;
    }

    private move(event: Laya.Event): void {
        if (event.touchId !== this.finger || this.state !== "play") return;
        const scale = 16 / Math.min(Laya.stage.width, Laya.stage.height);
        const z = Math.max(-9, Math.min(.6, this.startWorld.z + (event.stageY - this.origin.y) * scale));
        const x = this.startWorld.x + (event.stageX - this.origin.x) * scale;
        const limit = this.horizontalLimit(z);
        this.moveTarget = { x: Math.max(-limit, Math.min(limit, x)), z };
        // Re-anchor at the edge so moving the finger back immediately reverses direction.
        this.startWorld = { ...this.moveTarget };
        this.origin = { x: event.stageX, y: event.stageY };
    }

    private release(event: Laya.Event): void {
        if (event.touchId !== this.finger) return;
        this.finger = null;
        const pos = this.player.transform.position;
        const dx = this.moveTarget.x - pos.x, dz = this.moveTarget.z - pos.z;
        // A short flick still moves the character. A drag ends close to the finger.
        const fraction = Math.min(1, 1.95 / Math.max(.01, Math.hypot(dx, dz)));
        this.moveTarget = { x: pos.x + dx * fraction, z: pos.z + dz * fraction };
    }

    private pause(): void {
        this.finger = null;
        const p = this.player.transform.position;
        this.moveTarget = { x: p.x, z: p.z };
        this.travel.vx = this.travel.vz = 0;
    }

    private restart(seed = this.readSeed()): void {
        this.seed = this.rndState = seed;
        this.rndPreview = Array.from({length:5}, () => this.rnd());
        this.enemySeq = 0;
        this.travel = new Travel();
        this.heading = new ReturnTurn();
        this.shotAge = 1;
        this.aimLift = 0;
        this.tracking = -1;
        this.shootTimer = this.spawnTimer = 0;
        for (const arrow of this.arrows) arrow.node.active = false;
        for (const enemy of this.enemies) enemy.node.destroy();
        this.enemies = [];
        this.fireHp = 100;
        this.heartsLeft = MAX_HEARTS;
        this.hearts.alpha = 1;
        this.attackWait = 1.65;
        this.hitsTaken = this.dodges = this.hitTime = this.feedback = 0;
        this.clearStrike();
        this.impact.active = this.defenseText.visible = false;
        this.paintHearts();
        this.camera.transform.position = new Vector3(0, 12.8, 7.8);
        for (const spark of this.sparks) spark.active = false;
        for (const shot of this.fireShots) shot.node.destroy();
        this.fireShots = [];
        this.raidBurst.active = this.raidHud.visible = this.raidNotice.visible = false;
        this.intercepts = this.launched = this.blastHits = this.burstTime = this.noticeTime = 0;
        this.state = "play";
        this.resultText.visible = false;
        this.resultBg.visible = this.resultSummary.visible = false;
        this.coins = 0;
        this.kills = 0;
        this.killsSinceUpgrade = 0;
        this.draft = new Draft(this.seed);
        this.upgradeChoices = [];
        this.buildLabel.visible = false;
        this.buildTime = this.freezes = 0;
        this.procs = { multi:0, pierce:0, boom:0, frost:0 };
        for (const pulse of this.pulses) pulse.node.active = false;
        this.shootInterval = BASE_INTERVAL;
        this.lastShotCount = 1;
        this.shotStats = { shots: 0, arrows: 0 };
        this.bossSpawned = false;
        this.statPierceHits = 0;
        this.statBoomHits = 0;
        this.statCrits = 0;
        this.totalArrowHits = 0;
        this.hideCards();
        this.player.transform.position = new Vector3(0, 0, -3);
        this.pause();
        this.moveTarget = { x: 0, z: -3 };
        this.startWave(1);
    }

    private resolveObstacles(x: number, z: number, radius: number): { x: number; z: number } {
        for (const rect of OBSTACLES) {
            const nearestX = Math.max(rect.x1, Math.min(x, rect.x2));
            const nearestZ = Math.max(rect.z1, Math.min(z, rect.z2));
            const dx = x - nearestX;
            const dz = z - nearestZ;
            const distance = Math.hypot(dx, dz);
            if (distance >= radius) continue;
            if (distance > 0.0001) {
                x = nearestX + dx / distance * radius;
                z = nearestZ + dz / distance * radius;
            } else {
                const left = x - rect.x1;
                const right = rect.x2 - x;
                const top = z - rect.z1;
                const bottom = rect.z2 - z;
                const min = Math.min(left, right, top, bottom);
                if (min === left) x = rect.x1 - radius;
                else if (min === right) x = rect.x2 + radius;
                else if (min === top) z = rect.z1 - radius;
                else z = rect.z2 + radius;
            }
        }
        return { x, z };
    }

    private isBlocked(x: number, z: number, radius: number): boolean {
        for (const rect of OBSTACLES) {
            const nearestX = Math.max(rect.x1, Math.min(x, rect.x2));
            const nearestZ = Math.max(rect.z1, Math.min(z, rect.z2));
            if (Math.hypot(x - nearestX, z - nearestZ) < radius - 0.02) return true;
        }
        return false;
    }

    onUpdate(): void {
        if (!this.player || !this.modelsLoaded.ready) return;
        const delta = Math.min(0.1, Laya.timer.delta / 1000);
        this.elapsed += delta;
        this.fireFlame.transform.localScale = new Vector3(1 + Math.sin(this.elapsed * 7) * 0.12, 1 + Math.sin(this.elapsed * 9) * 0.15, 1);
        for (let index = 0; index < this.banners.length; index++) {
            this.banners[index].transform.rotationEuler = new Vector3(0, (index % 2 ? 180 : 0) + Math.sin(this.elapsed * 1.8 + index) * 6, 0);
        }
        for (let index = 0; index < this.torches.length; index++) {
            const pulse = 0.85 + Math.sin(this.elapsed * 11 + index * 2.1) * 0.15;
            this.torches[index].transform.localScale = new Vector3(pulse * 0.51, 0.49 + Math.sin(this.elapsed * 14 + index) * 0.08, pulse * 0.51);
        }
        for (let i=0; i<this.embers.length; i++) {
            const t = (this.elapsed * (.53 + (i%4)*.074) + i*.618) % 1;
            const w = Math.sin(Math.PI * t) * 1.48;
            const ember = this.embers[i];
            ember.transform.localPosition = new Vector3(.44 * Math.sin(i*6.84+t*3) + .42*t*t,
                .64 + t*(1.13 + (i%5)*.31), .42*Math.cos(i*4.7) + .2*t);
            ember.transform.localScale = new Vector3(w,w,w);
        }
        this.coinText.text = `${this.coins}`;
        if (this.state !== "play") return;
        this.buildTime = Math.max(0, this.buildTime-delta);
        this.buildLabel.visible = this.buildTime > 0;
        for (const pulse of this.pulses) {
            if (!pulse.node.active) continue;
            pulse.age += delta;
            if (pulse.age >= .29) { pulse.node.active = false; continue; }
            const size = .5 + pulse.radius * 1.8 * Math.sin(Math.PI * pulse.age/.29);
            pulse.node.transform.localScale = new Vector3(size,size,size);
        }
        this.updateRaidEffects(delta);
        if (this.fireHp <= 0) {
            this.hpBarFill.graphics.clear();
            this.finishBattle(false);
            return;
        }
        this.moveHero(delta);
        this.updateDefense(delta);
        if (this.heartsLeft <= 0) {
            this.finishBattle(false);
            return;
        }
        for (const spark of this.sparks) {
            if (!spark.active) continue;
            const size = spark.transform.localScale.x + delta * 4.8;
            spark.transform.localScale = new Vector3(size, size, size);
            if (size >= 1.8) spark.active = false;
            else for (let i = 0; i < spark.numChildren; i++) {
                const f = Math.max(.01, 1.8 - size);
                (spark.getChildAt(i) as Laya.Sprite3D).transform.localScale = new Vector3(f,f,f);
            }
        }
        for (const arrow of this.arrows) {
            if (!arrow.node.active) continue;
            if (arrow.justFired) { arrow.justFired = false; continue; }
            arrow.life -= delta;
            if (arrow.life <= 0) { arrow.node.active = false; continue; }
            const arrowPosition = arrow.node.transform.position;
            const dx = arrow.vx * delta, dz = arrow.vz * delta;
            // Evaluate the entire frame's segment so a slow frame cannot jump over a target.
            let hit: Enemy | null = null, fraction = 1;
            for (const enemy of this.enemies) {
                if (enemy.hp <= 0 || arrow.hitIds.includes(enemy.id)) continue;
                const p = enemy.node.transform.position;
                const x = p.x - arrowPosition.x, z = p.z - arrowPosition.z;
                const t = Math.min(1, Math.max(0, (dx*x + dz*z) / Math.max(.00001, dx*dx + dz*dz)));
                if (t <= fraction && Math.hypot(x - dx*t, z - dz*t) < enemy.radius + .2) {
                    fraction = t;
                    hit = enemy;
                }
            }
            arrowPosition.x += dx * fraction;
            arrowPosition.z += dz * fraction;
            arrowPosition.y = Math.max(.35, arrowPosition.y + arrow.vy * delta * fraction);
            arrow.node.transform.rotationEuler = new Vector3(Math.atan2(arrow.vy,20)*57.296,
                Math.atan2(-arrow.vx,-arrow.vz)*57.296,0);
            arrow.node.transform.position = arrowPosition;
            if (!hit) continue;
            if (hit.raid && (arrow.aimedAt !== hit.id || arrow.hitIds.length > 0)) {
                arrow.node.active = false;
                continue;
            }
            arrow.hitIds.push(hit.id);
            this.totalArrowHits++;
            let damage = hit.raid ? 2 * arrow.damage : arrow.damage;
            const breakthrough = evolved(arrow.levels,'pierce');
            const forcedCrit = breakthrough && arrow.hitIds.length > 1;
            const isolated = breakthrough && arrow.hitIds.length === 1 && !this.closestLink(hit,[],3.8);
            if (isolated) damage *= 1.5;
            if (forcedCrit || isolated) this.procs.pierce++;
            if (this.rnd() < .15 * arrow.levels.crit || forcedCrit) { damage *= 2; this.statCrits++; }
            hit.hp -= damage;
            hit.flash = 0.15;
            const spark = this.sparks.find(item => !item.active);
            if (spark) {
                spark.active = true;
                for (let i = 0; i < spark.numChildren; i++) {
                    (spark.getChildAt(i) as Laya.Sprite3D).transform.localScale = new Vector3(1,1,1);
                }
                spark.transform.position = new Vector3(hit.node.transform.position.x, this.impactHeight(hit),
                    hit.node.transform.position.z + .3);
                spark.transform.localScale = new Vector3(.82,.82,.82);
                spark.transform.rotationEuler = new Vector3(-38.7, 0, hit.id * 19);
            }
            try { Laya.SoundManager.playSound("https://wechat-game.s3.bitiful.net/m7/land.wav", 1); } catch { /* 忽略 */ }
            const wx = (globalThis as any).wx;
            try { if (wx?.vibrateShort) wx.vibrateShort({ type: "light" }); } catch { /* 忽略 */ }
            this.elementalHit(arrow,hit);
            if (arrow.hitIds.length > 1) this.statPierceHits++;
            if (arrow.pierce > 0) {
                arrow.pierce--;
                const next = this.closestLink(hit,arrow.hitIds);
                if (next) {
                    const arrowPosition2 = arrow.node.transform.position;
                    const nextPosition = next.node.transform.position;
                    const direction = Math.hypot(nextPosition.x - arrowPosition2.x, nextPosition.z - arrowPosition2.z) || 1;
                    arrow.vx = (nextPosition.x - arrowPosition2.x) / direction * 20;
                    arrow.vz = (nextPosition.z - arrowPosition2.z) / direction * 20;
                    arrow.vy = (this.impactHeight(next) - arrowPosition2.y) * 20 / Math.max(1.5, direction);
                    arrow.life = Math.min(arrow.life, 0.9);
                    arrow.node.transform.rotationEuler = new Vector3(0, Math.atan2(-arrow.vx, -arrow.vz) * 57.3, 0);
                } else {
                    arrow.node.active = false;
                }
            } else {
                arrow.node.active = false;
            }
        }
        for (const enemy of this.enemies) {
            if (enemy.raid && enemy.hp <= 0) this.detonate(enemy);
        }
        const dead = this.enemies.filter(enemy => enemy.hp <= 0);
        for (const enemy of dead) {
            enemy.node.destroy();
            this.enemies.splice(this.enemies.indexOf(enemy), 1);
            this.coins += enemy.coins;
            this.kills++;
            this.killsSinceUpgrade++;
        }
        // Settle all simultaneous kills before showing a card. Retain overflow for the next pick.
        if (this.killsSinceUpgrade >= 4 && this.fireHp > 0 && (this.enemies.length || this.spawnQueue || this.wave < 3)) {
            this.killsSinceUpgrade -= 4;
            this.openUpgrade();
            this.drawRaid(0);
            return;
        }
        if (this.spawnQueue > 0 && this.modelsLoaded.ready) {
            this.spawnTimer -= delta;
            if (this.spawnTimer <= 0) {
                this.spawnEnemy();
                this.spawnQueue--;
                this.spawnTimer = this.spawnedInWave % 6 === 0 ? 1.65 : .68;
            }
        }
        for (const enemy of this.enemies) {
            const mobility = thaw(enemy.chill,delta);
            if (enemy.frostAura) {
                enemy.frostAura.active = enemy.chill.slow > 0;
                enemy.frostAura.transform.rotationEuler = new Vector3(-38.7,0,0);
                const size = enemy.chill.frozen ? 1.7 : .86;
                enemy.frostAura.transform.localScale = new Vector3(size,size,size);
            }
            enemy.flash = Math.max(0, enemy.flash - delta);
            const enemyPosition = enemy.node.transform.position;
            const toFire = Math.hypot(enemyPosition.x, enemyPosition.z);
            const advancing = toFire > enemy.radius + 1.15;
            const oldX = enemyPosition.x, oldZ = enemyPosition.z;
            const reaction = Math.sin(enemy.flash / .15 * Math.PI);
            const attack = this.strike?.sourceId === enemy.id ? this.strike : null;
            const committed = attack && (attack.type === 'wolf' || attack.flight === 0);
            if (advancing && !committed) {
                let targetX = 0;
                let targetZ = 0;
                if (enemy.raid) {
                    targetX = enemy.raid.lane * 2.12;
                } else if (enemyPosition.z < -10.4 && Math.abs(enemyPosition.x) > 2.4) {
                    targetX = 0;
                    targetZ = -11.3;
                }
                const ddx = targetX - enemyPosition.x;
                const ddz = targetZ - enemyPosition.z;
                const distance = Math.hypot(ddx, ddz);
                if (distance > 0.01) {
                    const step = mobility * (Math.min(enemy.speed * delta, distance) - reaction * 1.9 * delta);
                    enemy.yaw = turn(enemy.yaw, Math.atan2(-ddx, -ddz) * 180 / Math.PI, 12, 320, delta);
                    enemyPosition.x += ddx / distance * step;
                    enemyPosition.z += ddz / distance * step;
                }
                if (enemy.raid && enemyPosition.z >= GATE_Z) {
                    const jar = enemy.raid.jar;
                    this.scene.addChild(jar);
                    jar.transform.position = new Vector3(enemyPosition.x,1.7,GATE_Z);
                    this.fireShots.push({node: jar, x: enemyPosition.x, time: 0});
                    this.launched++;
                    enemy.node.getChildByName('FireGuard').destroy();
                    enemy.raid = undefined;
                    enemy.hp = Math.min(enemy.hp, 2);
                }
                const fixed = this.resolveObstacles(enemyPosition.x, enemyPosition.z, enemy.radius * 0.9);
                enemyPosition.x = fixed.x;
                enemyPosition.z = fixed.z;
                enemy.node.transform.position = enemyPosition;
            } else if (!committed && mobility > 0) {
                this.fireHp -= enemy.attack * delta;
            }
            this.animateEnemy(enemy, Math.hypot(enemyPosition.x-oldX, enemyPosition.z-oldZ), delta, reaction);
            if (attack && enemy.rig) {
                const arm = enemy.rig.parts.ArmR;
                if (arm) arm.transform.localRotationEuler = new Vector3(52 * attack.windup - 48 * Math.sin(attack.flight*Math.PI),0,0);
                if (enemy.type === 'wolf') {
                    const leap = Math.sin(Math.PI * attack.flight);
                    enemy.rig.body.transform.localPosition = new Vector3(0, .72*leap-.13*attack.windup, 0);
                }
            }
        }
        this.drawRaid(delta);
        if (this.fireHp <= 0) {
            this.fireHp = 0;
            this.finishBattle(false);
        } else if (this.spawnQueue === 0 && this.enemies.length === 0 && this.fireShots.length === 0 && !this.strike) {
            if (this.wave < 3) this.startWave(this.wave + 1);
            else this.finishBattle(true);
        }
        const ratio = Math.max(0, this.fireHp / 100);
        this.hpBarFill.graphics.clear();
        this.hpBarFill.graphics.drawRect(0, 0, 206 * ratio, 5, ratio > 0.3 ? "#36c4ab" : "#ff4d3a");
        this.hpBarFill.graphics.drawRect(0, 0, 206 * ratio, 1.5, ratio > .3 ? "#95f3d8" : "#ffb688");
    }
}

interface Limb {
    part: Laya.Sprite3D;
    side: number;
    rear: boolean;
    height: number;
    shin?: Laya.Sprite3D;
    foot?: Laya.Sprite3D;
}

interface EnemyRig {
    body: Laya.Sprite3D;
    parts: Record<string, Laya.Sprite3D>;
    legs: Limb[];
}

interface Enemy {
    chill: Chill;
    frostAura?: Laya.MeshSprite3D;
    raid?: { lane: Lane; jar: Laya.Sprite3D };
    yaw: number;
    gait: number;
    rig: EnemyRig | null;
    moveWeight: number;
    node: Laya.Sprite3D;
    id: number;
    type: EnemyType;
    hp: number;
    speed: number;
    radius: number;
    attack: number;
    coins: number;
    flash: number;
    color: number;
    yBase: number;
    scale: number;
}

interface Arrow {
    aimedAt?: number;
    node: Laya.Sprite3D;
    vx: number;
    vy: number;
    justFired: boolean;
    vz: number;
    life: number;
    pierce: number;
    levels: Levels;
    trail?: Laya.MeshSprite3D;
    damage: number;
    hitIds: number[];
}

type UpgradeChoice = ReturnType<Draft['describe']>;

interface UpgradeCard {
    sprite: Laya.Sprite;
    title: Laya.Text;
    desc: Laya.Text;
    recipe: Laya.Text;
    detail: Laya.Text;
    id: Skill;
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
}
