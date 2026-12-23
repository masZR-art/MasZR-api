/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { drawFallback } from './fallback'
import { createRenderer, type CoreFrame } from './renderer'

// Carry only the final pose between the two routes. Each page owns its GPU resources.
let lastPose:
  | {
      login: boolean
      frame: CoreFrame
      rect: DOMRect
      timestamp: number
    }
  | undefined

export function mountLifeCore(host: HTMLElement) {
  const scene = host.closest<HTMLElement>('.gateway')
  if (!scene) return
  let canvas = document.createElement('canvas')
  let renderer = createRenderer(canvas)
  if (!renderer) canvas = document.createElement('canvas')
  canvas.dataset.renderer = renderer ? 'webgl' : 'canvas'
  host.append(canvas)
  const login = scene.classList.contains('gateway-login')
  const origin = lastPose
  let rect = host.getBoundingClientRect()
  let travel: Animation | undefined
  let painted = false
  let playing = false
  let visible = true
  let compact = false
  let animation = 0
  let previous = 0
  let impulse = 0
  let shape = login ? 1 : 0
  let targetX = 0
  let targetY = 0
  const frame: CoreFrame = {
    time: performance.now() / 1000,
    pulse: 0,
    shape,
    x: 0,
    y: 0,
  }
  if (
    origin &&
    origin.login !== login &&
    performance.now() - origin.timestamp < 1800 &&
    scene.dataset.playing === 'true' &&
    rect.height &&
    origin.rect.height
  ) {
    Object.assign(frame, origin.frame)
    const start = origin.rect
    const x = start.left + start.width / 2 - rect.left - rect.width / 2
    const y = start.top + start.height / 2 - rect.top - rect.height / 2
    travel = host.animate(
      [
        {
          transform: `translate(${x}px, ${y}px) scale(${start.height / rect.height})`,
        },
        { transform: 'none' },
      ],
      { duration: 950, easing: 'cubic-bezier(.24,.73,.22,1)' }
    )
  }

  function rememberPosition() {
    rect = host.getBoundingClientRect()
  }
  window.addEventListener('scroll', rememberPosition, { passive: true })

  function render() {
    if (renderer) renderer.draw(frame, compact)
    else drawFallback(canvas, frame)
    // Only a painted frame can replace the previous route's pose. Strict Mode
    // may mount and dispose a scene before its first animation frame.
    painted = true
  }

  function tick(now: number) {
    animation = requestAnimationFrame(tick)
    const elapsed = now - previous
    const fps = renderer && !compact ? 60 : 30
    if (elapsed < 1000 / fps - 1) return
    const dt = Math.min(elapsed / 1000, 0.065)
    previous = now
    frame.time += dt
    const ease = 1 - Math.exp(-dt * 5)
    frame.x += (targetX - frame.x) * ease
    frame.y += (targetY - frame.y) * ease
    frame.shape += (shape - frame.shape) * (1 - Math.exp(-dt * 3))
    frame.pulse += (impulse - frame.pulse) * (1 - Math.exp(-dt * 11))
    impulse *= Math.exp(-dt * 3.6)
    render()
  }

  function schedule() {
    cancelAnimationFrame(animation)
    if (playing && visible && !document.hidden) {
      previous = performance.now()
      animation = requestAnimationFrame(tick)
    }
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas
    if (!clientWidth || !clientHeight) return
    if (travel?.playState !== 'running') rememberPosition()
    compact = window.innerWidth <= 760
    const ratio = Math.min(
      window.devicePixelRatio,
      compact ? 1.75 : 1.5,
      2100 / clientWidth
    )
    canvas.width = Math.round(clientWidth * ratio)
    canvas.height = Math.round(clientHeight * ratio)
    render()
  })
  resize.observe(canvas)
  function useFallback() {
    resize.disconnect()
    renderer = null
    canvas = document.createElement('canvas')
    canvas.dataset.renderer = 'canvas'
    host.replaceChildren(canvas)
    resize.observe(canvas)
  }
  canvas.addEventListener('webglcontextlost', useFallback, { once: true })
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  })
  observer.observe(host)
  document.addEventListener('visibilitychange', schedule)

  function move(event: PointerEvent) {
    if (!playing) return
    const rect = host.getBoundingClientRect()
    if (!rect.height) return
    targetX = Math.tanh(
      ((event.clientX - rect.left - rect.width / 2) * 2) / rect.height
    )
    targetY = Math.tanh(
      ((rect.top + rect.height / 2 - event.clientY) * 2) / rect.height
    )
  }
  function reset() {
    targetX = 0
    targetY = 0
  }
  function focus(event: FocusEvent) {
    if (playing && event.target instanceof HTMLInputElement) impulse = 0.34
  }
  scene.addEventListener('pointermove', move)
  scene.addEventListener('pointerleave', reset)
  scene.addEventListener('focusin', focus)
  return {
    play(value: boolean) {
      playing = value
      if (!playing) {
        travel?.cancel()
        impulse = 0
        frame.pulse = 0
        frame.shape = shape
        render()
      }
      schedule()
    },
    transform() {
      shape = 1 - shape
      impulse = 1.6
    },
    dispose() {
      if (playing && painted) {
        lastPose = { login, frame, rect, timestamp: performance.now() }
      }
      travel?.cancel()
      window.removeEventListener('scroll', rememberPosition)
      cancelAnimationFrame(animation)
      resize.disconnect()
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      scene.removeEventListener('pointermove', move)
      scene.removeEventListener('pointerleave', reset)
      scene.removeEventListener('focusin', focus)
      canvas.removeEventListener('webglcontextlost', useFallback)
      renderer?.dispose()
      canvas.remove()
    },
  }
}
