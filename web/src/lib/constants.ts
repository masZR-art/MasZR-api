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
/**
 * Application-wide constants
 */

// System Configuration Defaults
export const DEFAULT_SYSTEM_NAME = 'New API'
export const DEFAULT_LOGO = '/logo.png'
export const SITE_NAME = 'MasZR AI'
export const SITE_LOGO = '/maszr.png'

export function siteName(name: unknown) {
  return typeof name === 'string' && name.trim() && name !== DEFAULT_SYSTEM_NAME
    ? name
    : SITE_NAME
}

export function siteLogo(logo: unknown) {
  return typeof logo === 'string' && logo.trim() && logo !== DEFAULT_LOGO
    ? logo
    : SITE_LOGO
}

export function siteIcon(logo: unknown) {
  const url = siteLogo(logo)
  return url === SITE_LOGO ? '/favicon.ico?v=maszr' : url
}

// LocalStorage Keys
export const STORAGE_KEYS = {
  SYSTEM_NAME: 'system_name',
  LOGO: 'logo',
  FOOTER_HTML: 'footer_html',
} as const
