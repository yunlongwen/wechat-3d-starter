export interface WorldPosition {
    x: number;
    z: number;
}

interface DragOrigin {
    pointerId: number;
    screenX: number;
    screenY: number;
    worldPosition: WorldPosition;
}

export class DragMovement {
    private origin: DragOrigin | null = null;
    private readonly worldLimit: number;
    private readonly worldUnitsPerPixel: number;

    constructor(worldLimit = 5, worldUnitsPerPixel = 0.015) {
        this.worldLimit = worldLimit;
        this.worldUnitsPerPixel = worldUnitsPerPixel;
    }

    start(pointerId: number, screenX: number, screenY: number, worldPosition: WorldPosition): void {
        if (this.origin && this.origin.pointerId !== pointerId) {
            return;
        }

        this.origin = {
            pointerId,
            screenX,
            screenY,
            worldPosition: { ...worldPosition }
        };
    }

    move(pointerId: number, screenX: number, screenY: number): WorldPosition | null {
        if (!this.origin || this.origin.pointerId !== pointerId) {
            return null;
        }

        return {
            x: this.clamp(this.origin.worldPosition.x + (screenX - this.origin.screenX) * this.worldUnitsPerPixel),
            z: this.clamp(this.origin.worldPosition.z + (screenY - this.origin.screenY) * this.worldUnitsPerPixel)
        };
    }

    end(pointerId: number): void {
        if (this.origin?.pointerId === pointerId) {
            this.origin = null;
        }
    }

    private clamp(value: number): number {
        return Math.max(-this.worldLimit, Math.min(this.worldLimit, value));
    }
}
