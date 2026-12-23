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
import { fragmentSource, vertexSource } from './shaders'

export type CoreFrame = {
  time: number
  shape: number
  pulse: number
  x: number
  y: number
}

function createProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null
  const program = createProgram(gl)
  if (!program) return null
  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const time = uniform('uTime')
  const shape = uniform('uShape')
  const pulse = uniform('uPulse')
  const pointer = uniform('uPointer')
  const viewport = uniform('uViewport')
  const scale = uniform('uScale')
  const layer = uniform('uLayer')
  const samples = uniform('uSamples')

  return {
    draw(frame: CoreFrame, compact: boolean) {
      const radius = canvas.height / 3.35
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(time, frame.time)
      gl.uniform1f(shape, frame.shape)
      gl.uniform1f(pulse, frame.pulse)
      gl.uniform2f(pointer, frame.x, frame.y)
      gl.uniform2f(
        viewport,
        (2 * radius) / canvas.width,
        (2 * radius) / canvas.height
      )
      gl.uniform1f(scale, radius / (compact ? 138 : 184))
      const drawLayer = (index: number, count: number, primitive: number) => {
        gl.uniform1i(layer, index)
        gl.uniform1f(samples, count)
        gl.drawArrays(primitive, 0, count)
      }
      drawLayer(0, 448 * (compact ? 110 : 196), gl.POINTS)
      drawLayer(1, compact ? 2200 : 4400, gl.POINTS)
      drawLayer(2, 320 * (compact ? 90 : 196), gl.POINTS)
      drawLayer(3, 384 * (compact ? 42 : 70), gl.LINES)
      drawLayer(4, 320 * (compact ? 44 : 84), gl.LINES)
      drawLayer(5, 1, gl.POINTS)
    },
    dispose() {
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
