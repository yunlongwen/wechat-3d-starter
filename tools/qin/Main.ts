const { regClass, Vector3, Color, PrimitiveMesh } = Laya;

const MODEL_NAMES = [
    "player", "crossbow", "infantry", "cavalry", "wolf", "boss",
    "beacon", "tower", "rampart", "banner", "mountain", "arrow",
    "pine", "rock", "brazier"
] as const;

const PLAYER_SCALE = 1.12;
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
type EnemyType = "infantry" | "cavalry" | "wolf" | "boss";

@regClass()
export class Main extends Laya.Script {
    private scene: Laya.Scene3D;
    private camera: Laya.Camera;
    private player: Laya.Sprite3D;
    private fireBase: Laya.Sprite3D;
    private fireFlame: Laya.Sprite3D;
    private crossbow: Laya.Sprite3D;
    private enemies: Enemy[] = [];
    private arrows: Arrow[] = [];
    private sparks: Laya.MeshSprite3D[] = [];
    private banners: Laya.Sprite3D[] = [];
    private torches: Laya.Sprite3D[] = [];
    private hpBarFill: Laya.Sprite;
    private waveText: Laya.Text;
    private coinText: Laya.Text;
    private hintText: Laya.Text;
    private hintBg: Laya.Sprite;
    private resultText: Laya.Text;
    private resultBg: Laya.Sprite;
    private cards: UpgradeCard[] = [];
    private upgradeChoices: UpgradeChoice[] = [];
    private upgradesTaken: string[] = [];
    private prefabs: Partial<Record<ModelName, Laya.Prefab>> = {};
    private modelsLoaded: Record<string, boolean> = { ready: false };
    private finger: number | null = null;
    private origin = { x: 0, y: 0 };
    private startWorld = { x: 0, z: -3 };
    private moveTarget = { x: 0, z: -3 };
    private fireHp = 100;
    private wave = 0;
    private spawnQueue = 0;
    private spawnTimer = 0;
    private shootTimer = 0;
    private shootInterval = 0.4;
    private elapsed = 0;
    private coins = 0;
    private kills = 0;
    private killsSinceUpgrade = 0;
    private enemySeq = 0;
    private spawnedInWave = 0;
    private pierce = 0;
    private scatter = 0;
    private boom = 0;
    private multi = 0;
    private critChance = 0;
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
    private lastShotOrigin = { x: 0, y: 0, z: 0 };

    onStart(): void {
        this.seed = this.readSeed();
        this.rndState = this.seed >>> 0;
        for (let index = 0; index < 5; index++) this.rndPreview.push(this.rnd());
        this.scene = Laya.stage.getChildByName("Scene3D") as Laya.Scene3D;
        this.scene.ambientColor = new Color(0.6, 0.66, 0.78, 1);
        this.camera = this.scene.getChildByName("Main Camera") as Laya.Camera;
        this.camera.clearColor = new Color(0.17, 0.25, 0.37, 1);
        this.camera.fieldOfView = 60;
        this.camera.transform.position = new Vector3(0, 12, 7);
        this.camera.transform.rotationEuler = new Vector3(-38.7, 0, 0);
        try {
            const lightNode = this.scene.getChildByName("Direction Light") as Laya.Sprite3D;
            const lightComp = lightNode?.getComponent(Laya.DirectionLightCom) as any;
            if (lightComp) lightComp.color = new Color(0.85, 0.8, 0.72, 1);
        } catch { /* 忽略 */ }
        this.buildMap();
        this.buildPlayer();
        this.buildSparks();
        this.buildFire();
        this.buildArrows();
        this.buildText();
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
            upgradesTaken: this.upgradesTaken.slice(),
            upgradeChoices: this.upgradeChoices.map(choice => choice.id),
            cards: this.cards.map(card => ({ id: card.id, x: card.x, y: card.y, width: card.width, height: card.height, visible: card.visible })),
            enemies: this.enemies.map(enemy => ({
                id: enemy.id, type: enemy.type, hp: enemy.hp,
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
            lastShotOrigin: { x: this.lastShotOrigin.x, y: this.lastShotOrigin.y, z: this.lastShotOrigin.z },
            statPierceHits: this.statPierceHits,
            statBoomHits: this.statBoomHits,
            statCrits: this.statCrits,
            pierceLevel: this.pierce,
            totalArrowHits: this.totalArrowHits,
            maxArrowHits: this.arrows.reduce((max, arrow) => Math.max(max, arrow.hitIds.length), 0),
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
        this.box(44, 0.2, 72, 0x3f5a4c, 0, -0.22, -24);
        this.box(5.4, 0.06, 24, 0x8a7a5a, 0, -0.1, -21);
        this.box(14.4, 0.3, 12, 0x7d8894, 0, -0.15, -4);
        this.box(5.2, 0.04, 5.2, 0x6c7783, 0, 0.02, 0);
        this.box(14.6, 0.12, 0.5, 0x525c68, 0, 0.02, -9.9);
        this.box(0.75, 0.75, 0.75, 0x5c4228, -5.4, 0.38, 1.1);
        this.box(0.55, 0.55, 0.55, 0x6b4d30, -4.8, 0.28, 1.35);
        this.box(0.8, 0.65, 0.8, 0x5c4228, 5.3, 0.33, 1.2);
        const glow = this.mesh(PrimitiveMesh.createCylinder(3.4, 0.02, 8), 0x71695e, 0, 0.015, 0);
        glow.name = "FireGlow";
        const glowInner = this.mesh(PrimitiveMesh.createCylinder(2.0, 0.02, 8), 0x7a6a58, 0, 0.025, 0);
        glowInner.name = "FireGlowInner";
        for (const z of [-8.2, -6.0, -3.8, -1.6, 0.6]) {
            this.box(14.0, 0.015, 0.06, 0x67727e, 0, 0.03, z);
        }
        for (const x of [-4.8, -1.6, 1.6, 4.8]) {
            this.box(0.06, 0.015, 12.0, 0x67727e, x, 0.03, -4);
        }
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

    private buildSparks(): void {
        for (let index = 0; index < 12; index++) {
            const node = this.mesh(PrimitiveMesh.createSphere(0.14, 6, 8), 0xffd166, 0, 0.5, 0);
            node.active = false;
            this.sparks.push(node);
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
            this.arrows.push({ node, vx: 0, vz: 0, life: 0, pierce: 0, explode: false, damage: 1, hitIds: [] });
        }
    }

    private async loadModels(): Promise<void> {
        await Promise.all(MODEL_NAMES.map(async (name) => {
            try {
                this.prefabs[name] = await Laya.loader.load(`resources/${name}@0.lh`, Laya.Loader.HIERARCHY) as Laya.Prefab;
                this.modelsLoaded[name] = true;
            } catch { /* 保留灰盒几何体 */ }
        }));
        this.applyModels();
        this.modelsLoaded.ready = true;
    }

    private applyModels(): void {
        const playerPrefab = this.prefabs["player"];
        if (playerPrefab && this.player) {
            const old = this.player;
            const model = playerPrefab.create() as Laya.Sprite3D;
            model.name = "Player";
            model.transform.position = new Vector3(old.transform.position.x, 0, old.transform.position.z);
            model.transform.localScale = new Vector3(PLAYER_SCALE, PLAYER_SCALE, PLAYER_SCALE);
            this.scene.removeChild(old);
            this.scene.addChild(model);
            this.player = model;
            const crossbowPrefab = this.prefabs["crossbow"];
            if (crossbowPrefab) {
                const bow = crossbowPrefab.create() as Laya.Sprite3D;
                bow.name = "Crossbow";
                bow.transform.localPosition = new Vector3(0.3, 1.06, -0.34);
                bow.transform.localScale = new Vector3(0.8, 0.8, 0.8);
                model.addChild(bow);
                this.crossbow = bow;
            } else {
                const bow = this.meshNode(PrimitiveMesh.createBox(0.16, 0.16, 0.8), 0x3a2a18);
                bow.transform.localPosition = new Vector3(0, 1.06, -0.34);
                model.addChild(bow);
                this.crossbow = bow;
            }
        }
        const beaconPrefab = this.prefabs["beacon"];
        if (beaconPrefab && this.fireBase) {
            const old = this.fireBase;
            const model = beaconPrefab.create() as Laya.Sprite3D;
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
                node.active = false;
                node.transform.localScale = new Vector3(0.85, 0.85, 0.85);
                this.scene.addChild(node);
                this.arrows.push({ node, vx: 0, vz: 0, life: 0, pierce: 0, explode: false, damage: 1, hitIds: [] });
            }
        }
        this.buildStructures();
    }

    private spawnPrefab(name: ModelName, x: number, y: number, z: number, scale = 1, rotY = 0): Laya.Sprite3D | null {
        const prefab = this.prefabs[name];
        if (!prefab) return null;
        const node = prefab.create() as Laya.Sprite3D;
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
        for (const [x, z] of [[-5.2, -8.2], [5.2, -8.2], [-4.4, 0.6], [4.4, 0.6]]) {
            const node = this.spawnPrefab("banner", x, 0, z, 0.85, 0);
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
        const pines: Array<[number, number, number]> = [
            [-7.8, -12.6, 1.15], [-9.4, -18.5, 1.4], [-8.6, -25.5, 1.3], [-10.6, -31, 1.45],
            [7.9, -12.6, 1.2], [9.5, -18.0, 1.45], [8.7, -26.0, 1.3], [10.8, -32, 1.4],
            [-11.4, -22.5, 1.35], [11.6, -23.5, 1.35]
        ];
        for (const [x, z, scale] of pines) this.spawnPrefab("pine", x, -0.1, z, scale, ((x * 53) % 360 + 360) % 360);
        const rocks: Array<[number, number, number]> = [
            [-7.4, -10.8, 0.9], [8.2, -21.0, 1.15], [-8.6, -27.5, 0.95],
            [8.0, -14.6, 1.0], [-7.6, -29.5, 1.1], [7.4, -29.0, 0.95]
        ];
        for (const [x, z, scale] of rocks) this.spawnPrefab("rock", x, -0.1, z, scale, ((x * 71) % 360 + 360) % 360);
        for (const [x, z] of [[-6.1, -8.2], [6.1, -8.2], [-6.1, 1.2], [6.1, 1.2]]) {
            const brazier = this.spawnPrefab("brazier", x, 0, z, 0.9, 0);
            if (brazier) {
                const flame = new Laya.Sprite3D();
                flame.name = "BrazierFlame";
                flame.transform.position = new Vector3(x, 1.0, z);
                const outer = this.meshNode(PrimitiveMesh.createCone(0.18, 0.46, 6), 0xff6a1a);
                outer.transform.localPosition = new Vector3(0, 0.23, 0);
                flame.addChild(outer);
                const inner = this.meshNode(PrimitiveMesh.createCone(0.10, 0.28, 6), 0xffd166);
                inner.transform.localPosition = new Vector3(0, 0.14, 0);
                flame.addChild(inner);
                this.scene.addChild(flame);
                this.torches.push(flame);
            }
        }
    }

    private buildText(): void {
        const width = Laya.stage.width || 720;
        const hintBg = new Laya.Sprite();
        hintBg.name = "HintBg";
        hintBg.graphics.drawRect(0, 0, width, 38, "rgba(30, 40, 30, 0.55)");
        hintBg.pos(0, 58);
        Laya.stage.addChild(hintBg);
        this.hintText = new Laya.Text();
        this.hintText.name = "HintText";
        this.hintText.text = "拖动走位 · 自动射箭 · 守住烽火";
        this.hintText.fontSize = 24;
        this.hintText.color = "#ffffff";
        this.hintText.stroke = 2;
        this.hintText.strokeColor = "#3a2a18";
        this.hintText.align = "center";
        this.hintText.width = width;
        this.hintText.pos(0, 60);
        Laya.stage.addChild(this.hintText);
        this.hintBg = hintBg;

        const bar = new Laya.Sprite();
        bar.name = "FireBar";
        bar.pos((width - 220) / 2, 108);
        bar.graphics.drawRect(0, 0, 220, 14, "rgba(30, 40, 30, 0.6)", "#3a2a18", 2);
        Laya.stage.addChild(bar);
        this.hpBarFill = new Laya.Sprite();
        this.hpBarFill.name = "FireBarFill";
        this.hpBarFill.pos((width - 220) / 2 + 2, 110);
        Laya.stage.addChild(this.hpBarFill);

        this.waveText = new Laya.Text();
        this.waveText.name = "WaveText";
        this.waveText.fontSize = 22;
        this.waveText.color = "#ffd166";
        this.waveText.stroke = 1;
        this.waveText.strokeColor = "#3a2a18";
        this.waveText.align = "center";
        this.waveText.width = width;
        this.waveText.pos(0, 134);
        Laya.stage.addChild(this.waveText);

        this.coinText = new Laya.Text();
        this.coinText.name = "CoinText";
        this.coinText.fontSize = 20;
        this.coinText.color = "#ffe08a";
        this.coinText.stroke = 1;
        this.coinText.strokeColor = "#3a2a18";
        this.coinText.align = "right";
        this.coinText.width = 120;
        this.coinText.pos(width - 128, 136);
        Laya.stage.addChild(this.coinText);

        this.resultBg = new Laya.Sprite();
        this.resultBg.name = "ResultBg";
        this.resultBg.graphics.drawRect(0, 0, width, 58, "rgba(30, 40, 30, 0.72)");
        this.resultBg.pos(0, 320);
        this.resultBg.visible = false;
        Laya.stage.addChild(this.resultBg);
        this.resultText = new Laya.Text();
        this.resultText.name = "ResultText";
        this.resultText.fontSize = 40;
        this.resultText.color = "#ffd166";
        this.resultText.stroke = 3;
        this.resultText.strokeColor = "#3a2a18";
        this.resultText.align = "center";
        this.resultText.width = width;
        this.resultText.pos(0, 320);
        this.resultText.visible = false;
        Laya.stage.addChild(this.resultText);
    }

    private buildCard(index: number): UpgradeCard {
        const sprite = new Laya.Sprite();
        sprite.name = "UpgradeCard";
        sprite.size(200, 150);
        sprite.graphics.drawRect(0, 0, 200, 150, "rgba(20, 18, 14, 0.94)", "#c9973a", 2);
        const title = new Laya.Text();
        title.fontSize = 24;
        title.color = "#f0c869";
        title.stroke = 1;
        title.strokeColor = "#3a2a18";
        title.align = "center";
        title.width = 200;
        title.pos(0, 22);
        sprite.addChild(title);
        const desc = new Laya.Text();
        desc.fontSize = 15;
        desc.color = "#e0d6c2";
        desc.align = "center";
        desc.width = 190;
        desc.wordWrap = true;
        desc.pos(5, 64);
        sprite.addChild(desc);
        sprite.visible = false;
        Laya.stage.addChild(sprite);
        const card: UpgradeCard = { sprite, title, desc, id: "", x: 0, y: 0, width: 200, height: 150, visible: false };
        this.cards.push(card);
        return card;
    }

    private startWave(number: number): void {
        this.wave = number;
        const quick = /[?&]quick=1/.test(String(location?.search ?? ""));
        this.spawnQueue = quick ? [3, 4, 6][number - 1] : [8, 14, 18][number - 1];
        this.spawnedInWave = 0;
        this.waveText.text = `第 ${number} 波来袭`;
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
        const prefab = this.prefabs[type];
        let node: Laya.Sprite3D;
        let yBase: number;
        if (prefab) {
            node = prefab.create() as Laya.Sprite3D;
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
        const typeScale: Record<EnemyType, number> = { infantry: 1.2, cavalry: 1.12, wolf: 1.18, boss: 1.08 };
        const scale = typeScale[type];
        node.transform.localScale = new Vector3(scale, scale, scale);
        this.enemySeq++;
        this.enemies.push({
            node, id: this.enemySeq, type, hp: entry.hp, speed: entry.speed,
            radius: entry.radius, attack: entry.attack, coins: entry.coins, flash: 0, color: entry.tint, yBase, scale
        });
    }

    private pickUpgrades(): UpgradeChoice[] {
        const pool: UpgradeChoice[] = [
            { id: "pierce", name: "穿透箭", desc: "箭矢贯穿敌人" },
            { id: "scatter", name: "散射", desc: "一次射三箭" },
            { id: "boom", name: "爆裂箭", desc: "命中溅射伤害" },
            { id: "speed", name: "疾射", desc: "攻速 +25%" },
            { id: "multi", name: "连弩", desc: "弹数 +1" },
            { id: "crit", name: "会心", desc: "暴击 +25%" }
        ];
        const picked: UpgradeChoice[] = [];
        const indices = [0, 1, 2, 3, 4, 5];
        for (let index = 0; index < 3; index++) {
            const j = Math.floor(this.rnd() * indices.length);
            picked.push(pool[indices.splice(j, 1)[0]]);
        }
        return picked;
    }

    private openUpgrade(): void {
        this.upgradeChoices = this.pickUpgrades();
        const width = Laya.stage.width || 720;
        const height = Laya.stage.height || 1280;
        const gap = 10;
        const cardWidth = Math.min(200, Math.floor((width - 40) / 3));
        const cardHeight = 150;
        const total = cardWidth * 3 + gap * 2;
        const startX = (width - total) / 2;
        const y = (height - cardHeight) / 2 - 80;
        for (let index = 0; index < 3; index++) {
            const card = this.cards[index] ?? this.buildCard(index);
            const choice = this.upgradeChoices[index];
            card.id = choice.id;
            card.width = cardWidth;
            card.height = cardHeight;
            card.x = startX + index * (cardWidth + gap);
            card.y = y;
            card.visible = true;
            card.sprite.size(cardWidth, cardHeight);
            card.sprite.graphics.clear();
            card.sprite.graphics.drawRect(0, 0, cardWidth, cardHeight, "rgba(20, 18, 14, 0.94)", "#c9973a", 2);
            card.sprite.pos(card.x, card.y);
            card.sprite.visible = true;
            card.title.text = choice.name;
            card.title.width = cardWidth;
            card.desc.text = choice.desc;
            card.desc.width = cardWidth - 10;
        }
        this.state = "upgrade";
    }

    private hideCards(): void {
        for (const item of this.cards) {
            item.visible = false;
            item.sprite.visible = false;
        }
    }

    private applyUpgrade(card: UpgradeCard): void {
        this.upgradesTaken.push(card.id);
        switch (card.id) {
            case "pierce": this.pierce++; break;
            case "scatter": this.scatter++; break;
            case "boom": this.boom++; break;
            case "speed": this.shootInterval = Math.max(0.14, this.shootInterval - 0.08); break;
            case "multi": this.multi++; break;
            case "crit": this.critChance = Math.min(0.75, this.critChance + 0.25); break;
        }
        this.hideCards();
        this.state = "play";
    }

    private shoot(): void {
        let target: Enemy | null = null;
        let best = Infinity;
        for (const enemy of this.enemies) {
            const distance = Math.hypot(enemy.node.transform.position.x - this.player.transform.position.x,
                enemy.node.transform.position.z - this.player.transform.position.z);
            if (distance < best) { best = distance; target = enemy; }
        }
        if (!target) return;
        const shots = Math.min(7, 1 + this.multi + this.scatter * 2);
        const from = this.player.transform.position;
        const to = target.node.transform.position;
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const length = Math.hypot(dx, dz) || 1;
        const dirX = dx / length;
        const dirZ = dz / length;
        const bowX = from.x + PLAYER_SCALE * 0.3;
        const bowZ = from.z - PLAYER_SCALE * 0.34;
        const bowY = PLAYER_SCALE * 1.06 + 0.06;
        const muzzleX = bowX + dirX * 0.55;
        const muzzleZ = bowZ + dirZ * 0.55;
        const baseAngle = Math.atan2(to.x - muzzleX, to.z - muzzleZ);
        const spread = shots > 1 ? (this.scatter > 0 ? 0.55 : 0.22) : 0;
        let fired = 0;
        for (let index = 0; index < shots; index++) {
            const arrow = this.arrows.find(item => !item.node.active);
            if (!arrow) break;
            const angle = shots === 1 ? baseAngle : baseAngle + (index / (shots - 1) - 0.5) * spread;
            fired++;
            arrow.node.active = true;
            arrow.node.transform.position = new Vector3(muzzleX, bowY, muzzleZ);
            arrow.vx = Math.sin(angle) * 20;
            arrow.vz = Math.cos(angle) * 20;
            arrow.life = 1.0;
            arrow.pierce = this.pierce;
            arrow.explode = this.boom > 0;
            arrow.damage = 1;
            arrow.hitIds = [];
            arrow.node.transform.rotationEuler = new Vector3(0, Math.atan2(-arrow.vx, -arrow.vz) * 57.3, 0);
        }
        this.lastShotOrigin = { x: muzzleX, y: bowY, z: muzzleZ };
        this.lastShotCount = fired;
        this.shotStats.shots++;
        this.shotStats.arrows += fired;
    }

    private press(event: Laya.Event): void {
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
        this.moveTarget.x = this.startWorld.x + (event.stageX - this.origin.x) * scale;
        this.moveTarget.z = this.startWorld.z + (event.stageY - this.origin.y) * scale;
    }

    private release(event: Laya.Event): void {
        if (event.touchId === this.finger) this.finger = null;
    }

    private pause(): void {
        this.finger = null;
    }

    private restart(): void {
        for (const enemy of this.enemies) this.scene.removeChild(enemy.node);
        this.enemies = [];
        this.fireHp = 100;
        this.state = "play";
        this.resultText.visible = false;
        this.resultBg.visible = false;
        this.coins = 0;
        this.kills = 0;
        this.killsSinceUpgrade = 0;
        this.pierce = 0;
        this.scatter = 0;
        this.boom = 0;
        this.multi = 0;
        this.critChance = 0;
        this.shootInterval = 0.4;
        this.lastShotCount = 1;
        this.shotStats = { shots: 0, arrows: 0 };
        this.bossSpawned = false;
        this.statPierceHits = 0;
        this.statBoomHits = 0;
        this.statCrits = 0;
        this.totalArrowHits = 0;
        this.upgradesTaken = [];
        this.hideCards();
        this.player.transform.position = new Vector3(0, 0, -3);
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
        if (!this.player) return;
        const delta = Math.min(0.1, Laya.timer.delta / 1000);
        this.elapsed += delta;
        this.fireFlame.transform.localScale = new Vector3(1 + Math.sin(this.elapsed * 7) * 0.12, 1 + Math.sin(this.elapsed * 9) * 0.15, 1);
        for (let index = 0; index < this.banners.length; index++) {
            this.banners[index].transform.rotationEuler = new Vector3(0, 0, Math.sin(this.elapsed * 1.8 + index * 1.7) * 4);
        }
        for (let index = 0; index < this.torches.length; index++) {
            const pulse = 0.85 + Math.sin(this.elapsed * 11 + index * 2.1) * 0.15;
            this.torches[index].transform.localScale = new Vector3(pulse, 0.9 + Math.sin(this.elapsed * 14 + index) * 0.12, pulse);
        }
        this.coinText.text = `金币 ${this.coins}`;
        if (this.state !== "play") return;
        const position = this.player.transform.position;
        const target = this.moveTarget;
        position.x += Math.max(-12 * delta, Math.min(12 * delta, target.x - position.x));
        position.z += Math.max(-12 * delta, Math.min(12 * delta, target.z - position.z));
        position.x = Math.max(-5.5, Math.min(5.5, position.x));
        position.z = Math.max(-9, Math.min(0.6, position.z));
        const resolved = this.resolveObstacles(position.x, position.z, 0.45);
        position.x = Math.max(-5.5, Math.min(5.5, resolved.x));
        position.z = Math.max(-9, Math.min(0.6, resolved.z));
        let nearest: Enemy | null = null;
        let best = Infinity;
        for (const enemy of this.enemies) {
            const distance = Math.hypot(enemy.node.transform.position.x - position.x,
                enemy.node.transform.position.z - position.z);
            if (distance < best) { best = distance; nearest = enemy; }
        }
        if (nearest) {
            this.crossbow.transform.rotationEuler = new Vector3(0,
                Math.atan2(-(nearest.node.transform.position.x - position.x),
                    -(nearest.node.transform.position.z - position.z)) * 57.3, 0);
        }
        this.shootTimer -= delta;
        if (this.shootTimer <= 0) { this.shoot(); this.shootTimer = this.shootInterval; }
        for (const spark of this.sparks) {
            if (!spark.active) continue;
            spark.transform.localScale = new Vector3(spark.transform.localScale.x + delta * 3,
                spark.transform.localScale.y + delta * 3, spark.transform.localScale.z + delta * 3);
            if (spark.transform.localScale.x > 1.6) spark.active = false;
        }
        for (const arrow of this.arrows) {
            if (!arrow.node.active) continue;
            arrow.life -= delta;
            if (arrow.life <= 0) { arrow.node.active = false; continue; }
            const arrowPosition = arrow.node.transform.position;
            arrowPosition.x += arrow.vx * delta;
            arrowPosition.z += arrow.vz * delta;
            arrow.node.transform.rotationEuler = new Vector3(arrow.node.transform.rotationEuler.x,
                arrow.node.transform.rotationEuler.y, arrow.node.transform.rotationEuler.z + delta * 900);
            arrow.node.transform.position = arrowPosition;
            const hit = this.enemies.find(enemy =>
                !arrow.hitIds.includes(enemy.id) &&
                Math.hypot(enemy.node.transform.position.x - arrowPosition.x,
                    enemy.node.transform.position.z - arrowPosition.z) < enemy.radius + 0.2);
            if (!hit) continue;
            arrow.hitIds.push(hit.id);
            this.totalArrowHits++;
            let damage = arrow.damage;
            if (this.rnd() < this.critChance) { damage *= 2; this.statCrits++; }
            hit.hp -= damage;
            hit.flash = 0.15;
            hit.node.transform.localScale = new Vector3(hit.scale * 1.15, hit.scale * 1.15, hit.scale * 1.15);
            hit.node.transform.position = new Vector3(hit.node.transform.position.x, hit.yBase,
                hit.node.transform.position.z + 0.35);
            const spark = this.sparks.find(item => !item.active);
            if (spark) {
                spark.active = true;
                spark.transform.position = new Vector3(hit.node.transform.position.x, hit.radius + 0.3,
                    hit.node.transform.position.z);
                spark.transform.localScale = new Vector3(0.4, 0.4, 0.4);
            }
            try { Laya.SoundManager.playSound("https://wechat-game.s3.bitiful.net/m7/land.wav", 1); } catch { /* 忽略 */ }
            const wx = (globalThis as any).wx;
            try { if (wx?.vibrateShort) wx.vibrateShort({ type: "light" }); } catch { /* 忽略 */ }
            if (arrow.explode) {
                for (const other of this.enemies) {
                    if (other === hit || other.hp <= 0) continue;
                    if (Math.hypot(other.node.transform.position.x - hit.node.transform.position.x,
                        other.node.transform.position.z - hit.node.transform.position.z) < 2.2) {
                        other.hp -= 2;
                        other.flash = 0.15;
                        other.node.transform.localScale = new Vector3(other.scale * 1.15, other.scale * 1.15, other.scale * 1.15);
                        this.statBoomHits++;
                    }
                }
            }
            if (arrow.hitIds.length > 1) this.statPierceHits++;
            if (arrow.pierce > 0) {
                arrow.pierce--;
                const next = this.enemies.find(enemy => !arrow.hitIds.includes(enemy.id));
                if (next) {
                    const arrowPosition2 = arrow.node.transform.position;
                    const nextPosition = next.node.transform.position;
                    const direction = Math.hypot(nextPosition.x - arrowPosition2.x, nextPosition.z - arrowPosition2.z) || 1;
                    arrow.vx = (nextPosition.x - arrowPosition2.x) / direction * 20;
                    arrow.vz = (nextPosition.z - arrowPosition2.z) / direction * 20;
                    arrow.life = Math.min(arrow.life, 0.9);
                    arrow.node.transform.rotationEuler = new Vector3(0, Math.atan2(-arrow.vx, -arrow.vz) * 57.3, 0);
                } else {
                    arrow.node.active = false;
                }
            } else {
                arrow.node.active = false;
            }
        }
        const dead = this.enemies.filter(enemy => enemy.hp <= 0);
        for (const enemy of dead) {
            this.scene.removeChild(enemy.node);
            this.enemies.splice(this.enemies.indexOf(enemy), 1);
            this.coins += enemy.coins;
            this.kills++;
            this.killsSinceUpgrade++;
            if (this.killsSinceUpgrade >= 4 && this.state === "play") {
                this.killsSinceUpgrade = 0;
                this.openUpgrade();
            }
        }
        if (this.spawnQueue > 0 && this.modelsLoaded.ready) {
            this.spawnTimer -= delta;
            if (this.spawnTimer <= 0) { this.spawnEnemy(); this.spawnQueue--; this.spawnTimer = 0.6; }
        }
        for (const enemy of this.enemies) {
            if (enemy.flash > 0) {
                enemy.flash -= delta;
                if (enemy.flash <= 0) {
                    enemy.node.transform.localScale = new Vector3(enemy.scale, enemy.scale, enemy.scale);
                }
            }
            const enemyPosition = enemy.node.transform.position;
            const toFire = Math.hypot(enemyPosition.x, enemyPosition.z);
            if (toFire > enemy.radius + 1.15) {
                let targetX = 0;
                let targetZ = 0;
                if (enemyPosition.z < -10.4 && Math.abs(enemyPosition.x) > 2.4) {
                    targetX = 0;
                    targetZ = -11.3;
                }
                const ddx = targetX - enemyPosition.x;
                const ddz = targetZ - enemyPosition.z;
                const distance = Math.hypot(ddx, ddz);
                if (distance > 0.01) {
                    const step = Math.min(enemy.speed * delta, distance);
                    enemyPosition.x += ddx / distance * step;
                    enemyPosition.z += ddz / distance * step;
                }
                const fixed = this.resolveObstacles(enemyPosition.x, enemyPosition.z, enemy.radius * 0.9);
                enemyPosition.x = fixed.x;
                enemyPosition.z = fixed.z;
                enemy.node.transform.position = enemyPosition;
            } else {
                this.fireHp -= enemy.attack * delta;
            }
        }
        if (this.fireHp <= 0) {
            this.fireHp = 0;
            this.state = "lose";
            this.hideCards();
            this.resultText.text = "关破…烽火熄灭了";
            this.resultText.visible = true;
            this.resultBg.visible = true;
            Laya.stage.addChild(this.resultBg);
            Laya.stage.addChild(this.resultText);
        } else if (this.spawnQueue === 0 && this.enemies.length === 0 && this.wave < 3) {
            this.startWave(this.wave + 1);
        } else if (this.spawnQueue === 0 && this.enemies.length === 0 && this.wave === 3) {
            this.state = "win";
            this.hideCards();
            this.resultText.text = "关隘守住！";
            this.resultText.visible = true;
            this.resultBg.visible = true;
            Laya.stage.addChild(this.resultBg);
            Laya.stage.addChild(this.resultText);
        }
        const ratio = Math.max(0, this.fireHp / 100);
        this.hpBarFill.graphics.clear();
        this.hpBarFill.graphics.drawRect(0, 0, 216 * ratio, 10, ratio > 0.3 ? "#21edba" : "#ff4d3a");
        this.hpBarFill.pos(((Laya.stage.width || 720) - 220) / 2 + 2, 110);
    }
}

interface Enemy {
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
    node: Laya.Sprite3D;
    vx: number;
    vz: number;
    life: number;
    pierce: number;
    explode: boolean;
    damage: number;
    hitIds: number[];
}

interface UpgradeChoice {
    id: string;
    name: string;
    desc: string;
}

interface UpgradeCard {
    sprite: Laya.Sprite;
    title: Laya.Text;
    desc: Laya.Text;
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
}
