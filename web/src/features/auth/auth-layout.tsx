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
import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { GatewayArtwork, GatewayMark } from '@/components/gateway-brand'
import { LanguageSwitcher } from '@/components/language-switcher'
import { useGatewayScene } from '@/hooks/use-gateway-scene'
import { useSystemConfig } from '@/hooks/use-system-config'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const scene = useGatewayScene()
  const { systemName } = useSystemConfig()

  return (
    <div
      className='gateway gateway-login dark'
      data-palette={scene.palette}
      data-intro={scene.intro}
      data-playing={scene.playing}
    >
      <header className='gateway-login-header'>
        <Link to='/' className='gateway-wordmark'>
          <GatewayMark />
          {systemName}
        </Link>
        <LanguageSwitcher />
        <Link to='/' className='gateway-return'>
          <ArrowLeft size={16} aria-hidden />
          {t('Back to Home')}
        </Link>
      </header>
      <main className='gateway-access'>
        <GatewayArtwork scene={scene} />
        <section className='gateway-panel'>
          <GatewayMark />
          {children}
        </section>
      </main>
    </div>
  )
}
