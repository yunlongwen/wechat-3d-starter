const { regClass } = Laya;

import { DragMovement } from "./DragMovement";
import { RemoteTexture } from "./RemoteTexture";

@regClass()
export class Main extends Laya.Script {
    private panel: Laya.Sprite;

    onStart(): void {
        void this.initializePlayground().catch((error: unknown) => {
            console.error("Failed to initialize the 3D scene", error);
        });
    }

    private async initializePlayground(): Promise<void> {
        const checkerTexture = await Laya.loader.load("resources/checkerboard.png") as Laya.BaseTexture;
        if (this.destroyed) return;

        let scene: Laya.Scene3D | null = null;
        for (let index = 0; index < Laya.stage.numChildren; index++) {
            const child = Laya.stage.getChildAt(index);
            if (child instanceof Laya.Scene3D) {
                scene = child;
                break;
            }
        }
        if (!scene) {
            throw new Error("The startup 3D scene was not found on the stage");
        }
        scene.ambientColor = new Laya.Color(0.72, 0.72, 0.76, 1);

        let camera: Laya.Camera | null = null;
        for (let index = 0; index < scene.numChildren; index++) {
            const child = scene.getChildAt(index);
            if (child instanceof Laya.Camera) {
                camera = child;
                break;
            }
        }
        if (!camera) {
            throw new Error("The startup scene camera was not found");
        }
        camera.clearColor = new Laya.Color(0.65, 0.82, 0.94, 1);
        camera.fieldOfView = 45;
        camera.transform.position = new Laya.Vector3(0, 7, 10);
        camera.transform.rotationEuler = new Laya.Vector3(-32, 0, 0);

        const ground = new Laya.MeshSprite3D(Laya.PrimitiveMesh.createPlane(12, 12, 1, 1), "Ground");
        const groundMaterial = new Laya.BlinnPhongMaterial();
        groundMaterial.albedoColor = new Laya.Color(0.72, 0.78, 0.82, 1);
        ground.meshRenderer.material = groundMaterial;
        scene.addChild(ground);

        const crate = await Laya.loader.load("resources/crate@0.lh", Laya.Loader.HIERARCHY) as Laya.Prefab;
        if (this.destroyed) return;
        const player = crate.create() as Laya.Sprite3D;
        player.name = "Player";
        player.transform.position = new Laya.Vector3(0, 0.65, 0);
        player.transform.rotationEuler = new Laya.Vector3(0, -24, 0);
        const playerMaterial = new Laya.BlinnPhongMaterial();
        playerMaterial.albedoTexture = checkerTexture;
        player.getChildByName("Body").getComponent(Laya.MeshRenderer).material = playerMaterial;
        scene.addChild(player);

        const movement = new DragMovement();
        Laya.stage.on(Laya.Event.MOUSE_DOWN, this, (event: Laya.Event) => {
            event.preventDefault();
            const position = player.transform.position;
            movement.start(event.touchId, event.stageX, event.stageY, { x: position.x, z: position.z });
        });
        Laya.stage.on(Laya.Event.MOUSE_MOVE, this, (event: Laya.Event) => {
            const position = movement.move(event.touchId, event.stageX, event.stageY);
            if (position) {
                player.transform.position = new Laya.Vector3(position.x, 0.65, position.z);
            }
        });
        Laya.stage.on(Laya.Event.MOUSE_UP, this, (event: Laya.Event) => {
            movement.end(event.touchId);
        });

        this.addTextureControls(playerMaterial, checkerTexture);
    }

    private addTextureControls(material: Laya.BlinnPhongMaterial, local: Laya.BaseTexture): void {
        const panel = this.panel = new Laya.Sprite();
        panel.name = "TextureControls";
        Laya.stage.addChild(panel);
        const layout = () => {
            const scale = Math.min(1, (Laya.stage.width - 16) / 304);
            panel.scale(scale, scale);
            panel.pos((Laya.stage.width - 304 * scale) / 2, Laya.stage.height - 44 - 78 * scale);
        };
        layout();
        Laya.stage.on(Laya.Event.RESIZE, this, layout);
        const status = new Laya.Text();
        status.name = "TextureStatus";
        status.size(304, 28);
        status.align = "center";
        status.valign = "middle";
        status.color = "#152b43";
        status.fontSize = 15;
        status.bold = true;
        panel.addChild(status);
        const failed = new Set<string>();
        const remote = new RemoteTexture<Laya.BaseTexture>(
            async url => {
                const texture = await Laya.loader.load(url, {
                    type: Laya.Loader.TEXTURE2D, noRetry: true, silent: true, ignoreCache: failed.has(url)
                }).catch(() => null);
                if (texture) failed.delete(url);
                else failed.add(url);
                return texture;
            },
            (texture, state) => {
                if (this.destroyed) return;
                material.albedoTexture = texture ?? local;
                status.text = state;
            }
        );
        const labels = ["Wood", "A", "B", "404", "Retry"] as const;
        labels.forEach((label, index) => {
            const button = new Laya.Text();
            button.name = label;
            button.text = label;
            button.size(56, 46);
            button.pos(index * 62, 32);
            button.align = "center";
            button.valign = "middle";
            button.fontSize = 17;
            button.bold = true;
            button.color = "#ffffff";
            button.bgColor = ["#854131", "#b34116", "#1843a3", "#394961", "#11665d"][index];
            button.on(Laya.Event.MOUSE_DOWN, this, (event: Laya.Event) => event.stopPropagation());
            button.on(Laya.Event.CLICK, this, () => label === "Retry" ? remote.retry() : remote.select(label));
            panel.addChild(button);
        });
        void remote.select("Wood");
    }

    onDestroy(): void {
        Laya.stage.offAllCaller(this);
        this.panel?.destroy();
    }
}
