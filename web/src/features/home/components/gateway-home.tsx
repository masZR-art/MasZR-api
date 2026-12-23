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
import { Claude, DeepSeek, Gemini, Grok, OpenAI, Qwen } from '@lobehub/icons'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Layers, Terminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { GatewayArtwork, GatewayMark } from '@/components/gateway-brand'
import { PublicHeader } from '@/components/layout'
import { Footer } from '@/components/layout/components/footer'
import { buttonVariants } from '@/components/ui/button'
import { useGatewayScene } from '@/hooks/use-gateway-scene'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { useTopNavLinks } from '@/hooks/use-top-nav-links'
import { SITE_NAME } from '@/lib/constants'
import { useAuthStore } from '@/stores/auth-store'

const providers = [OpenAI, Claude, Gemini, DeepSeek, Qwen, Grok]

export function GatewayHome() {
  const { t } = useTranslation()
  const scene = useGatewayScene()
  const { status, error, loading } = useStatus()
  const { systemName: name } = useSystemConfig()
  const signedIn = useAuthStore((state) => !!state.auth.user)
  const links = useTopNavLinks()
  const models = links.find((link) => link.href === '/pricing')
  const server =
    (typeof status?.server_address === 'string' &&
      status.server_address.trim()) ||
    window.location.origin
  const endpoint = `${server.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`
  const online = !!status && !error

  return (
    <div
      className='gateway gateway-home dark'
      data-palette={scene.palette}
      data-intro={scene.intro}
      data-playing={scene.playing}
    >
      <PublicHeader
        className='gateway-header'
        logo={<GatewayMark />}
        siteName={name}
        showThemeSwitch={false}
      />
      <main className='gateway-main'>
        <section className='gateway-hero'>
          <GatewayArtwork scene={scene} />
          {!loading && (
            <div className='gateway-status' data-online={online}>
              <span aria-hidden='true' />
              {online ? t('Gateway online') : t('Gateway unavailable')}
            </div>
          )}
          <div className='gateway-copy'>
            <h1>
              {name === SITE_NAME ? (
                <>
                  MasZR <span>AI</span>
                </>
              ) : (
                name
              )}
            </h1>
            <p>{t('One API for all your AI models.')}</p>
            <div className='gateway-actions'>
              <Link
                className={buttonVariants({ className: 'gateway-primary' })}
                to={signedIn ? '/dashboard' : '/sign-in'}
                search={signedIn ? {} : { redirect: '/dashboard' }}
              >
                {t('Open console')} <ArrowRight aria-hidden />
              </Link>
              {models && (
                <Link
                  className={buttonVariants({ variant: 'outline' })}
                  to={models.requiresAuth ? '/sign-in' : '/pricing'}
                  search={models.requiresAuth ? { redirect: '/pricing' } : {}}
                >
                  <Layers aria-hidden /> {t('Model Square')}
                </Link>
              )}
            </div>
            <div className='gateway-endpoint'>
              <Terminal size={17} aria-hidden />
              <code title={endpoint}>{endpoint}</code>
              <CopyButton value={endpoint} tooltip={t('Copy API URL')} />
            </div>
          </div>
        </section>
        <section className='gateway-models'>
          <h2>{t('Compatible model families')}</h2>
          <div>
            {providers.map((Provider) => {
              const logo = <Provider.Combine size={28} aria-hidden />
              return models ? (
                <Link
                  key={Provider.title}
                  className='gateway-provider'
                  aria-label={t('Find {{name}} models', {
                    name: Provider.title,
                  })}
                  to='/pricing'
                  search={{ search: Provider.title }}
                >
                  {logo}
                </Link>
              ) : (
                <span
                  className='gateway-provider'
                  key={Provider.title}
                  aria-label={Provider.title}
                  role='img'
                >
                  {logo}
                </span>
              )
            })}
          </div>
        </section>
      </main>
      <Footer name={name} compact className='gateway-footer' />
    </div>
  )
}
