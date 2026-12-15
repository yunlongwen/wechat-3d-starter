const { regClass } = Laya;

import { PortScene } from "./scene/PortScene";

@regClass()
export class Main extends Laya.Script {
  private portScene: PortScene | null = null;

  onStart(): void {
    try {
      this.configurePortraitStage();
      this.initializeDaqinPort();
      this.dismissDefaultSplash();
    } catch (error: unknown) {
      console.error("Failed to initialize Daqin Cargo Port 3D scene", error);
    }
  }

  private dismissDefaultSplash(): void {
    const g = globalThis as any;
    if (typeof g.document !== "undefined") {
      const el = g.document.getElementById("splash");
      if (el) {
        el.style.display = "none";
        el.style.pointerEvents = "none";
        el.style.opacity = "0";
      }
    }
  }

  private configurePortraitStage(): void {
    const g = globalThis as any;
    const winW = typeof g.window !== "undefined" ? g.window.innerWidth : 390;
    const winH = typeof g.window !== "undefined" ? g.window.innerHeight : 844;
    if (winH >= winW) {
      Laya.stage.scaleMode = Laya.Stage.SCALE_FIXED_WIDTH;
      Laya.stage.designWidth = 390;
      Laya.stage.designHeight = Math.max(700, Math.round((390 * winH) / Math.max(1, winW)));
    }
  }

  private initializeDaqinPort(): void {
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

    this.portScene = new PortScene(scene, camera);
    this.portScene.start();
  }

  onDestroy(): void {
    this.portScene?.destroy();
    this.portScene = null;
  }
}
