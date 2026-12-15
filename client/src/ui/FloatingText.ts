interface ActiveFloat {
  label: Laya.Text;
  elapsed: number;
  duration: number;
  startY: number;
}

export class FloatingTextManager {
  private readonly layer: Laya.Sprite;
  private readonly items: ActiveFloat[] = [];

  constructor(parent: Laya.Sprite) {
    this.layer = new Laya.Sprite();
    this.layer.name = "FloatingTextLayer";
    this.layer.mouseEnabled = false;
    parent.addChild(this.layer);
  }

  spawn(text: string, x: number, y: number, color = "#f2c94c", fontSize = 16): void {
    // Stagger concurrent floating texts vertically to prevent overlap
    const activeRecent = this.items.filter((it) => it.elapsed < 0.45).length;
    const staggeredY = y - activeRecent * 28;
    const label = new Laya.Text();
    label.text = text;
    label.fontSize = fontSize;
    label.bold = true;
    label.color = color;
    label.stroke = 3;
    label.strokeColor = "#1a1410";
    label.align = "center";
    label.size(240, 28);
    label.pos(x - 120, staggeredY);
    this.layer.addChild(label);
    this.items.push({ label, elapsed: 0, duration: 1.05, startY: staggeredY });
  }

  update(dtSec: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.elapsed += dtSec;
      const t = Math.min(1, it.elapsed / it.duration);
      it.label.y = it.startY - t * 52;
      it.label.alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      if (t >= 1) {
        it.label.destroy();
        this.items.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const it of this.items) {
      it.label.destroy();
    }
    this.items.length = 0;
  }
}
