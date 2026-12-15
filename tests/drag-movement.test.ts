import assert from "node:assert/strict";
import test from "node:test";

const movementModule = await import("../client/src/DragMovement.ts").catch(() => null);

function createMovement() {
  assert.ok(movementModule, "DragMovement should be available");
  return new movementModule.DragMovement();
}

test("horizontal drag moves the object in either direction", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 0, z: 0 });

  assert.deepEqual(movement.move(1, 200, 100), { x: 1.5, z: 0 });
  assert.deepEqual(movement.move(1, 0, 100), { x: -1.5, z: 0 });
});

test("vertical drag moves the object across the ground plane", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 0, z: 0 });

  assert.deepEqual(movement.move(1, 100, 200), { x: 0, z: 1.5 });
});

test("dragging clamps the object to the playable boundary", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 4.5, z: -4.5 });

  assert.deepEqual(movement.move(1, 300, 0), { x: 5, z: -5 });
});

test("a different pointer cannot move the active drag", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 0, z: 0 });

  assert.equal(movement.move(2, 200, 200), null);
  assert.deepEqual(movement.move(1, 100, 100), { x: 0, z: 0 });
});

test("a second pointer cannot replace the active drag", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 0, z: 0 });
  movement.start(2, 200, 200, { x: 2, z: 2 });

  assert.equal(movement.move(2, 300, 300), null);
  assert.deepEqual(movement.move(1, 200, 100), { x: 1.5, z: 0 });
});

test("ending a drag prevents later movement", () => {
  const movement = createMovement();
  movement.start(1, 100, 100, { x: 0, z: 0 });

  movement.end(1);

  assert.equal(movement.move(1, 200, 200), null);
});
