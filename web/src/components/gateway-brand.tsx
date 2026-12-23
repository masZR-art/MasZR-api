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
import { Pause, Play } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { palettes, type useGatewayScene } from '@/hooks/use-gateway-scene'
import { useSystemConfig } from '@/hooks/use-system-config'

import '@/styles/gateway.css'

import { mountLifeCore } from './life-core'

export function GatewayMark() {
  const { logo } = useSystemConfig()
  return <img src={logo} alt='' className='gateway-mark' />
}

export function GatewayArtwork({
  scene,
}: {
  scene: ReturnType<typeof useGatewayScene>
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const core = useRef<ReturnType<typeof mountLifeCore>>(undefined)
  const labels = {
    violet: t('Starlight violet'),
    aqua: t('Polar turquoise'),
    sunset: t('Sunset rose'),
  }
  const action = scene.playing ? t('Pause animation') : t('Play animation')

  useEffect(() => {
    if (
      !host.current ||
      typeof IntersectionObserver === 'undefined' ||
      typeof CanvasRenderingContext2D === 'undefined'
    ) {
      return
    }
    const instance = mountLifeCore(host.current)
    core.current = instance
    return () => {
      instance?.dispose()
      core.current = undefined
    }
  }, [])

  useEffect(() => {
    core.current?.play(scene.playing)
  }, [scene.playing])

  return (
    <>
      <div className='gateway-art'>
        <div ref={host} className='gateway-core' aria-hidden />
        {scene.playing && (
          <button
            type='button'
            className='gateway-transform'
            aria-label={t('Reshape the core')}
            title={t('Reshape the core')}
            onClick={() => core.current?.transform()}
          />
        )}
      </div>
      <div
        className='gateway-controls'
        role='group'
        aria-label={t('Light effects')}
      >
        {palettes.map((key) => (
          <Button
            key={key}
            type='button'
            variant='ghost'
            size='icon'
            data-tone={key}
            title={labels[key]}
            aria-label={labels[key]}
            aria-pressed={key === scene.palette}
            onClick={() => scene.select(key)}
          >
            <span aria-hidden />
          </Button>
        ))}
        {!scene.reduced && (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={action}
            title={action}
            onClick={scene.toggle}
          >
            {scene.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
        )}
      </div>
    </>
  )
}
