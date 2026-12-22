import * as THREE from 'three'
import { resolution } from './renderBudget'

/** One camera per mounted scene. No movement or operation state is stored here. */
export function bindCamera(
  target: HTMLDivElement,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  compact: boolean,
) {
  let revision = 0
  const resize = () => {
    const width = Math.max(1, target.clientWidth)
    const height = Math.max(1, target.clientHeight)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(width, height, resolution(width, height, window.devicePixelRatio, compact))
    revision++
  }
  const observer = new ResizeObserver(resize)
  observer.observe(target)
  resize()
  let yaw = 0.21,
    pitch = 0.255,
    distance = 9.6,
    pointer: { id: number; x: number; y: number } | null = null
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    renderer.domElement.setPointerCapture(event.pointerId)
  }
  const drag = (event: PointerEvent) => {
    if (!pointer || pointer.id !== event.pointerId) return
    revision++
    yaw -= (event.clientX - pointer.x) * 0.006
    pitch = THREE.MathUtils.clamp(pitch + (event.clientY - pointer.y) * 0.004, 0.18, 1.1)
    pointer.x = event.clientX
    pointer.y = event.clientY
  }
  const up = (event: PointerEvent) => {
    if (pointer?.id === event.pointerId) pointer = null
  }
  const zoom = (event: WheelEvent) => {
    event.preventDefault()
    revision++
    distance = THREE.MathUtils.clamp(distance + event.deltaY * 0.008, 4, 19)
  }
  const cameraKey = (event: KeyboardEvent) => {
    if (event.key === 'Home') {
      yaw = 0.21
      pitch = 0.255
      distance = 9.6
      event.preventDefault()
    } else if (event.key === '+' || event.key === '=') {
      distance = Math.max(4, distance - 1)
      event.preventDefault()
    } else if (event.key === '-') {
      distance = Math.min(19, distance + 1)
      event.preventDefault()
    } else if (event.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      yaw += event.key === 'ArrowLeft' ? 0.12 : event.key === 'ArrowRight' ? -0.12 : 0
      pitch = THREE.MathUtils.clamp(
        pitch + (event.key === 'ArrowUp' ? 0.08 : event.key === 'ArrowDown' ? -0.08 : 0),
        0.18,
        1.1,
      )
    } else return
    revision++
  }
  target.addEventListener('keydown', cameraKey, true)
  renderer.domElement.style.touchAction = 'none'
  renderer.domElement.addEventListener('pointerdown', down)
  renderer.domElement.addEventListener('pointermove', drag)
  renderer.domElement.addEventListener('pointerup', up)
  renderer.domElement.addEventListener('pointercancel', up)
  renderer.domElement.addEventListener('lostpointercapture', up)
  renderer.domElement.addEventListener('wheel', zoom, { passive: false })
  let cameraReady = false
  const aim = new THREE.Vector3(),
    desired = new THREE.Vector3()
  function follow(position: THREE.Vector3, dt: number, reduced: boolean) {
    aim.copy(position)
    aim.y += 1
    desired.set(
      aim.x + Math.sin(yaw) * distance * Math.cos(pitch),
      aim.y + Math.sin(pitch) * distance,
      aim.z + Math.cos(yaw) * distance * Math.cos(pitch),
    )
    if (!cameraReady || reduced) {
      camera.position.copy(desired)
      cameraReady = true
    } else camera.position.lerp(desired, 1 - Math.exp(-dt * 9))
    camera.lookAt(aim)
  }
  function dispose() {
    observer.disconnect()
    target.removeEventListener('keydown', cameraKey, true)
    renderer.domElement.removeEventListener('pointerdown', down)
    renderer.domElement.removeEventListener('pointermove', drag)
    renderer.domElement.removeEventListener('pointerup', up)
    renderer.domElement.removeEventListener('pointercancel', up)
    renderer.domElement.removeEventListener('lostpointercapture', up)
    renderer.domElement.removeEventListener('wheel', zoom)
  }
  return { follow, dispose, revision: () => revision }
}
