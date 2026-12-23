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
import { useLayoutEffect, useState } from 'react'

import { useMediaQuery } from '@/hooks/use-media-query'

export const palettes = ['violet', 'aqua', 'sunset'] as const
type Palette = (typeof palettes)[number]

function readSetting(key: string) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function saveSetting(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Browsers with disabled storage still support changing the current scene.
  }
}

export function useGatewayScene() {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [palette, setPalette] = useState<Palette>(() => {
    const saved = readSetting('gateway.palette')
    return palettes.find((value) => value === saved) ?? 'violet'
  })
  const [paused, setPaused] = useState(
    () => readSetting('gateway.paused') === 'true'
  )
  const [intro] = useState(!reduced && !paused)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.gatewayPalette = palette
    root.toggleAttribute('data-gateway-paused', paused)
  }, [palette, paused])

  return {
    palette,
    intro,
    playing: !paused && !reduced,
    reduced,
    select(value: Palette) {
      setPalette(value)
      saveSetting('gateway.palette', value)
    },
    toggle() {
      setPaused(!paused)
      saveSetting('gateway.paused', String(!paused))
    },
  }
}
