import * as THREE from 'three'

/**
 * Compile shaders (in parallel, off the critical path, via KHR_parallel_shader_compile) and upload
 * textures one per frame for content that is about to appear, so it never causes a hitch on first draw.
 */
export async function prewarm(gl: THREE.WebGLRenderer, camera: THREE.Camera, target: THREE.Scene, objects: THREE.Object3D[]) {
  const temp = new THREE.Scene()
  const textures = new Set<THREE.Texture>()
  for (const o of objects) {
    o.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      const proxy = (m as THREE.InstancedMesh).isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, m.material, 1) // keep the instancing shader variant
        : new THREE.Mesh(m.geometry, m.material)
      proxy.frustumCulled = false
      // shadow flags are part of three.js program keys: match them or the real draw compiles again
      proxy.receiveShadow = m.receiveShadow
      proxy.castShadow = m.castShadow
      temp.add(proxy)
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) textures.add(v as THREE.Texture)
      }
    })
  }
  // compile the variant used in real frames: the scene renders into the (linear) post-processing buffer
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
  const prev = gl.getRenderTarget()
  gl.setRenderTarget(rt)
  const pending = gl.compileAsync(temp, camera, target)
  gl.setRenderTarget(prev)
  await pending
  rt.dispose()
  for (const t of textures) {
    gl.initTexture(t)
    await new Promise((r) => requestAnimationFrame(r))
  }
  temp.clear()
}
