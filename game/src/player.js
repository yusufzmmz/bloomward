// COVERAGE PASS — my take: player.js is the body in the world, an AABB that walks, jumps and collides so the camera has a real place to stand.
// VINEWARD — witnessed rewrite.
// VINEWARD's walker: a small AABB moved through the voxel grid one axis at a time, with gravity,
// jumping, a one-block step-up and pointer-lock mouse look. The camera itself is written by
// applyToCamera, so this module needs no Three.js import and stays easy to test.
//
// Role in VINEWARD: this module owns player movement and collision against the voxel world, and
// supplies eye position + look direction that main.js uses for block targeting and the shrine check.
// Shot staging bypasses this module entirely: the screenshot cameras in main.js are set by hand,
// so a staged frame never inherits leftover player position or look direction.

const BODY = {
  width: 0.6,
  height: 1.8,
  eye: 1.62,
  speed: 4.6,
  jump: 8.2,
  gravity: 26,
  maxFall: 32,
  stepHeight: 1.02,
  reach: 5.5,
  sensitivity: 0.0022,
  pitchLimit: 1.45,
};

const HALF = BODY.width / 2;
const CONTROLS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);

export function createPlayer(world, canvas, spawn = world.spawn) {
  const state = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw ?? 0,
    pitch: -0.08,
    onGround: true,
    walk: 0,
    bob: 0,
    fell: false,
  };
  const keys = new Set();

  // ---- input ---------------------------------------------------------------------------------

  function onKeyDown(event) {
    if (!CONTROLS.has(event.code)) return;
    keys.add(event.code);
    if (document.pointerLockElement === canvas) event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onBlur() {
    keys.clear();
  }

  function onMouseMove(event) {
    if (document.pointerLockElement !== canvas) return;
    state.yaw -= (event.movementX || 0) * BODY.sensitivity;
    state.pitch -= (event.movementY || 0) * BODY.sensitivity;
    state.pitch = Math.max(-BODY.pitchLimit, Math.min(BODY.pitchLimit, state.pitch));
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('mousemove', onMouseMove);

  // ---- collision -----------------------------------------------------------------------------

  /** Whether the player's box at (x, y, z) overlaps any solid voxel. */
  function collides(x, y, z) {
    const minX = Math.floor(x - HALF + 1e-6);
    const maxX = Math.floor(x + HALF - 1e-6);
    const minY = Math.floor(y + 1e-6);
    const maxY = Math.floor(y + BODY.height - 1e-6);
    const minZ = Math.floor(z - HALF + 1e-6);
    const maxZ = Math.floor(z + HALF - 1e-6);

    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cz = minZ; cz <= maxZ; cz += 1) {
        for (let cx = minX; cx <= maxX; cx += 1) {
          if (world.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  function moveHorizontal(dx, dz) {
    if (dx !== 0) {
      const nx = state.x + dx;
      if (!collides(nx, state.y, state.z)) state.x = nx;
      else if (state.onGround && !collides(nx, state.y + BODY.stepHeight, state.z)) {
        state.x = nx;
        state.y += BODY.stepHeight;
      } else state.vx = 0;
    }
    if (dz !== 0) {
      const nz = state.z + dz;
      if (!collides(state.x, state.y, nz)) state.z = nz;
      else if (state.onGround && !collides(state.x, state.y + BODY.stepHeight, nz)) {
        state.z = nz;
        state.y += BODY.stepHeight;
      } else state.vz = 0;
    }
  }

  // ---- physics -------------------------------------------------------------------------------

  function respawn() {
    state.x = spawn.x;
    state.y = spawn.y;
    state.z = spawn.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.pitch = -0.08;
    state.onGround = true;
    state.fell = true;
  }

  /** Advance one fixed step from the held keys. */
  function update(dt) {
    const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

    const sin = Math.sin(state.yaw);
    const cos = Math.cos(state.yaw);
    // Forward is -Z at yaw 0; right is +X at yaw 0.
    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const length = Math.hypot(wishX, wishZ);
    if (length > 1) {
      wishX /= length;
      wishZ /= length;
    }

    const acceleration = state.onGround ? 18 : 8;
    const blend = Math.min(1, dt * acceleration);
    state.vx += (wishX * BODY.speed - state.vx) * blend;
    state.vz += (wishZ * BODY.speed - state.vz) * blend;

    if (keys.has('Space') && state.onGround) {
      state.vy = BODY.jump;
      state.onGround = false;
    }
    state.vy = Math.max(-BODY.maxFall, state.vy - BODY.gravity * dt);

    moveHorizontal(state.vx * dt, 0);
    moveHorizontal(0, state.vz * dt);

    const nextY = state.y + state.vy * dt;
    if (!collides(state.x, nextY, state.z)) {
      state.y = nextY;
      state.onGround = false;
    } else if (state.vy <= 0) {
      // Land on the block below: its top is the next whole block above the attempted feet position.
      state.y = Math.ceil(nextY - 1e-6);
      if (collides(state.x, state.y, state.z)) state.y += 0.01;
      state.vy = 0;
      state.onGround = true;
    } else {
      state.vy = 0;
    }

    const speed = Math.hypot(state.vx, state.vz);
    if (state.onGround && speed > 0.45) state.walk += speed * dt;
    const targetBob = state.onGround && speed > 0.45 ? Math.sin(state.walk * 7.2) * 0.035 : 0;
    state.bob += (targetBob - state.bob) * Math.min(1, dt * 12);

    if (state.y < -15) respawn();
  }

  /** Place the camera at the player's eye and point it by yaw and pitch. */
  function applyToCamera(camera) {
    camera.rotation.order = 'YXZ';
    camera.rotation.y = state.yaw;
    camera.rotation.x = state.pitch;
    camera.rotation.z = 0;
    camera.position.set(state.x, state.y + BODY.eye + state.bob, state.z);
  }

  /** The eye position used by both the camera and the voxel raycast. */
  function eye() {
    return { x: state.x, y: state.y + BODY.eye + state.bob, z: state.z };
  }

  /** The unit view direction for the current yaw and pitch. */
  function lookDirection() {
    const cp = Math.cos(state.pitch);
    return {
      x: -Math.sin(state.yaw) * cp,
      y: Math.sin(state.pitch),
      z: -Math.cos(state.yaw) * cp,
    };
  }

  /** Whether a voxel would overlap the player's body. Used to refuse placing inside yourself. */
  function intersectsBlock(x, y, z) {
    return (
      state.x + HALF > x &&
      state.x - HALF < x + 1 &&
      state.y + BODY.height > y &&
      state.y < y + 1 &&
      state.z + HALF > z &&
      state.z - HALF < z + 1
    );
  }

  return { state, update, applyToCamera, respawn, collides, eye, lookDirection, intersectsBlock, reach: BODY.reach };
}