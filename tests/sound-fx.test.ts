import assert from "node:assert/strict";
import test from "node:test";

const fxModule = await import("../client/src/audio/SoundFX.ts").catch(() => null);

test("V3 Slice 2: SoundFX plays all 6 cues safely without WebAudio, respects mute toggle, and triggers wx vibrate hook", () => {
  assert.ok(fxModule, "SoundFX module should exist");
  const vibrated: string[] = [];
  const fx = new fxModule.SoundFX({
    vibrate: (type: "light" | "medium" | "heavy") => vibrated.push(type),
  });

  assert.equal(fx.muted, false);
  fx.play("place_wood");
  fx.play("place_heavy");
  fx.play("rotate");
  fx.play("synergy");
  fx.play("warning");
  fx.play("gong_depart");
  assert.deepEqual(vibrated, ["light", "heavy", "light", "medium", "medium", "heavy"]);

  fx.toggleMute();
  assert.equal(fx.muted, true);
  fx.play("gong_depart");
  assert.equal(vibrated.length, 6, "muted SoundFX should not trigger audio or haptic feedback");
});
