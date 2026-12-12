import * as T from 'three'

// Spent .30-06 brass leaves the Garand's port up and to the right. The eighth shot also throws the en-bloc clip.
// Pieces fly in world space, bounce off the ground and lie there until the ring of slots wraps round.
const CASES = 24, CLIPS = 3

export function casings(scene: T.Scene, ground: (x: number, z: number) => number) {
  const brass = new T.InstancedMesh(
    new T.CylinderGeometry(0.0062, 0.0062, 0.063, 8),
    new T.MeshStandardMaterial({ color: 0xb58a3c, metalness: 0.9, roughness: 0.32 }),
    CASES,
  )
  const clips = new T.InstancedMesh(
    new T.BoxGeometry(0.058, 0.016, 0.03),
    new T.MeshStandardMaterial({ color: 0x3d3d39, metalness: 0.7, roughness: 0.55 }),
    CLIPS,
  )
  type Piece = { p: T.Vector3; v: T.Vector3; q: T.Quaternion; spin: T.Vector3; bounces: number; live: boolean }
  const make = (count: number): Piece[] =>
    Array.from({ length: count }, () => ({
      p: new T.Vector3(0, -99, 0), v: new T.Vector3(), q: new T.Quaternion(), spin: new T.Vector3(), bounces: 0, live: false,
    }))
  const pieces = [make(CASES), make(CLIPS)]
  const next = [0, 0]
  for (const mesh of [brass, clips]) {
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  const matrix = new T.Matrix4(),
    one = new T.Vector3(1, 1, 1),
    turn = new T.Quaternion(),
    axis = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3(),
    ahead = new T.Vector3()
  let seed = 7
  const jitter = () => (((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5) * 2
  function throwPiece(kind: number, port: T.Vector3, camera: T.Camera, carried: T.Vector3) {
    const piece = pieces[kind][next[kind]]
    next[kind] = (next[kind] + 1) % pieces[kind].length
    right.set(1, 0, 0).transformDirection(camera.matrixWorld)
    up.set(0, 1, 0).transformDirection(camera.matrixWorld)
    ahead.set(0, 0, -1).transformDirection(camera.matrixWorld)
    piece.p.copy(port)
    // A camera jump (map, retry, checkpoint) is not the runner's velocity: carry at most a sprint.
    const carry = carried.length() > 9 ? 0 : 1
    // The clip leaves almost straight up and higher; brass goes right and a little forward.
    piece.v.copy(carried).multiplyScalar(carry)
      .addScaledVector(right, kind ? 0.5 + 0.2 * jitter() : 2.1 + 0.4 * jitter())
      .addScaledVector(up, kind ? 3.6 + 0.3 * jitter() : 2.5 + 0.4 * jitter())
      .addScaledVector(ahead, kind ? 0.2 : 0.45 + 0.3 * jitter())
    piece.q.setFromUnitVectors(axis.set(0, 1, 0), right)
    piece.spin.set(jitter() * 30, jitter() * 8, (kind ? 14 : 38) + 10 * jitter())
    piece.bounces = 0
    piece.live = true
  }
  return {
    pieces,
    /** Hide every piece, for a retry. */
    clear() {
      for (const list of pieces) for (const piece of list) {
        piece.live = false
        piece.p.set(0, -99, 0)
      }
    },
    eject(port: T.Vector3, camera: T.Camera, carried: T.Vector3, emptied: boolean, brass = true) {
      if (brass) throwPiece(0, port, camera, carried)
      if (emptied) throwPiece(1, port, camera, carried)
    },
    // Returns how many pieces struck the ground this step, for the tinkle.
    update(dt: number) {
      let landed = 0
      pieces.forEach((list, kind) => {
        const mesh = kind ? clips : brass
        list.forEach((piece, i) => {
          if (piece.live) {
            piece.v.y -= 9.8 * dt
            piece.p.addScaledVector(piece.v, dt)
            const bed = ground(piece.p.x, piece.p.z)
            if (bed < 0 && piece.p.y <= 0) {
              // Into the surf: no ring, it drifts down to the sand bed and lies there.
              piece.v.multiplyScalar(Math.exp(-6 * dt))
              piece.v.y = Math.max(piece.v.y, -0.35)
              if (piece.p.y <= bed + 0.006) {
                piece.p.y = bed + 0.006
                piece.live = false
              }
            }
            const floor = Math.max(0, bed) + (kind ? 0.008 : 0.006)
            if (bed >= 0 && piece.p.y <= floor && piece.v.y < 0) {
              piece.p.y = floor
              landed++
              if (++piece.bounces > 2 || piece.v.y > -0.6) {
                piece.live = false
                // Settle on its side, keeping its heading.
                const yaw = Math.atan2(piece.v.x, piece.v.z) + piece.spin.y
                piece.q.setFromEuler(new T.Euler(0, yaw, Math.PI / 2))
              } else {
                piece.v.set(piece.v.x * 0.45, -piece.v.y * 0.32, piece.v.z * 0.45)
                piece.spin.multiplyScalar(0.5)
              }
            }
            if (piece.live) {
              const rate = piece.spin.length()
              if (rate) piece.q.multiply(turn.setFromAxisAngle(axis.copy(piece.spin).divideScalar(rate), rate * dt))
            }
          }
          mesh.setMatrixAt(i, matrix.compose(piece.p, piece.q, one))
        })
        mesh.instanceMatrix.needsUpdate = true
      })
      return landed
    },
  }
}
