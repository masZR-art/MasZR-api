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
import type { CoreFrame } from './renderer'

// Smaller CPU-rendered particle set for browsers without WebGL 2.
export function drawFallback(canvas: HTMLCanvasElement, frame: CoreFrame) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const radius = canvas.height / 3.35
  ctx.setTransform(radius, 0, 0, radius, canvas.width / 2, canvas.height / 2)
  ctx.clearRect(-canvas.width / radius, -2, (canvas.width * 2) / radius, 4)
  ctx.globalCompositeOperation = 'lighter'
  ctx.rotate(frame.time * 0.15 + frame.x * 0.6)
  const spin = frame.time * 0.42 + frame.y
  const tilt = Math.cos(spin)
  const depth = Math.sin(spin)
  for (let i = 0; i < 8400; i++) {
    const lat = ((i % 84) / 84) * Math.PI - Math.PI * 0.5
    const angle = Math.floor(i / 84) * Math.PI * 0.02 + lat * 0.65
    const drift = 0.09 * Math.sin(3 * angle + 4 * lat + frame.time)
    const ring = 0.74 + 0.25 * Math.cos(lat * 2 + angle * 3)
    const r = (1 - frame.shape) * Math.cos(lat) + frame.shape * ring + drift
    const z =
      Math.sin(lat) * (1 - frame.shape) +
      frame.shape * 0.29 * Math.sin(angle * 3 + lat)
    const scatter = frame.pulse * Math.sin(i * 76.7)
    const x = Math.cos(angle) * r + scatter * 0.67
    const y = Math.sin(angle) * r
    const projected = y * tilt - z * depth
    const size = 0.007 + 0.003 * (y * depth + z * tilt)
    ctx.fillStyle = x > 0.1 ? '#987aff' : '#67ddff'
    ctx.globalAlpha = 0.45 + 0.35 * Math.sin(i + frame.time)
    ctx.fillRect(x, projected + scatter, size, size)
  }
}
