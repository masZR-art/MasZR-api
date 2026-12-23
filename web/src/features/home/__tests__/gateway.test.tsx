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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import { SignIn } from '@/features/auth/sign-in'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

import { GatewayHome } from '../components/gateway-home'

function renderGateway(path = '/') {
  const client = new QueryClient()
  client.setQueryData(STATUS_QUERY_KEY, {
    server_address: 'https://api.example.com/proxy/v1/',
    register_enabled: false,
    password_login_enabled: true,
  })
  client.setQueryData(['notice'], { success: true, data: '' })
  const root = createRootRoute({ component: Outlet })
  const auth = createRoute({ getParentRoute: () => root, id: '(auth)' })
  const signIn = createRoute({
    getParentRoute: () => auth,
    path: '/sign-in',
    component: SignIn,
  })
  const home = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: GatewayHome,
  })
  const router = createRouter({
    routeTree: root.addChildren([home, auth.addChildren([signIn])]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

it('copies the configured endpoint with exactly one API version', async () => {
  const user = userEvent.setup()
  renderGateway()
  await user.click(await screen.findByRole('button', { name: 'Copy API URL' }))
  expect(await navigator.clipboard.readText()).toBe(
    'https://api.example.com/proxy/v1'
  )
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeVisible()
})

it('routes guests to sign-in with the console as their return destination', async () => {
  renderGateway()
  const link = await screen.findByRole('link', { name: 'Open console' })
  const target = new URL(
    link.getAttribute('href') ?? '',
    window.location.origin
  )
  expect(target.pathname).toBe('/sign-in')
  expect(target.searchParams.get('redirect')).toBe('/dashboard')
})

it('keeps the selected color when opening sign-in with reduced motion', async () => {
  const user = userEvent.setup()
  renderGateway()
  await user.click(
    await screen.findByRole('button', { name: 'Polar turquoise' })
  )
  expect(document.documentElement.dataset.gatewayPalette).toBe('aqua')
  await user.click(screen.getByRole('link', { name: 'Open console' }))
  await screen.findByPlaceholderText('Enter password')
  expect(
    screen.getByRole('button', { name: 'Polar turquoise' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('button', { name: 'Pause animation' })).toBeNull()
  sessionStorage.removeItem('gateway.palette')
})

it('links model logos to a prefilled model search', async () => {
  renderGateway()
  const provider = await screen.findByRole('link', {
    name: 'Find Claude models',
  })
  expect(provider).toHaveAttribute('href', '/pricing?search=Claude')
})

it('keeps private sign-in accessible with a password toggle and a way home', async () => {
  const user = userEvent.setup()
  renderGateway('/sign-in')
  const input = await screen.findByPlaceholderText('Enter password')
  expect(input).toHaveAttribute('type', 'password')
  await user.click(screen.getByRole('button', { name: 'Show password' }))
  expect(input).toHaveAttribute('type', 'text')
  expect(
    screen.queryByRole('link', { name: 'Sign up' })
  ).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute(
    'href',
    '/'
  )
})
