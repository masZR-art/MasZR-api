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
import { useQuery } from '@tanstack/react-query'
import { Download, Terminal } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { getUserModels } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

const clients = {
  'codex-desktop': 'Codex Desktop',
  codex: 'Codex CLI',
  claude: 'Claude Code',
} as const
type Client = keyof typeof clients

function configTemplate(claude: boolean, model: string, base: string) {
  if (claude) {
    return JSON.stringify(
      {
        env: {
          ANTHROPIC_BASE_URL: base,
          CLAUDE_CODE_MAX_CONTEXT_TOKENS: '65536',
          ANTHROPIC_MODEL: model,
          ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
          ANTHROPIC_DEFAULT_SONNET_MODEL: model,
          ANTHROPIC_DEFAULT_OPUS_MODEL: model,
        },
      },
      null,
      2
    )
  }
  return [
    'model_provider = "maszr"',
    `model = ${JSON.stringify(model)}`,
    'web_search = "disabled"',
    '',
    '[model_providers.maszr]',
    'name = "MasZR AI"',
    `base_url = "${base}/v1"`,
    `model_catalog_url = "${base}/v1/models?format=codex"`,
    'wire_api = "responses"',
    'env_key = "MASZR_API_KEY"',
    'supports_websockets = false',
  ].join('\n')
}

export function AgentSetup() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [client, setClient] = useState<Client>('codex-desktop')
  const [selected, setSelected] = useState('')
  const { data } = useQuery({
    queryKey: ['user-models-ccswitch'],
    queryFn: async () => requireServerSuccess(await getUserModels()),
    enabled: open,
    staleTime: 5 * 60 * 1000,
  })
  const models = data?.data ?? []
  const preferred = 'deepseek-v4.1-flash'
  const model = selected || (models.includes(preferred) ? preferred : models[0])
  const claude = client === 'claude'
  const base = window.location.origin
  const file = {
    'codex-desktop': 'config.toml',
    codex: 'maszr.config.toml',
    claude: 'settings.json',
  }[client]
  const config = model ? `${configTemplate(claude, model, base)}\n` : ''

  return (
    <>
      <Button size='sm' variant='outline' onClick={() => setOpen(true)}>
        <Terminal aria-hidden='true' />
        {t('Quick setup')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('Quick setup')}
        contentClassName='sm:max-w-xl'
        contentHeight='auto'
        bodyClassName='space-y-4'
        footer={
          <>
            <Button
              variant='outline'
              render={
                <a
                  href={`https://docs.maszr.space/#${client}`}
                  target='_blank'
                  rel='noopener noreferrer'
                />
              }
            >
              {t('Setup guide')}
            </Button>
            <Button
              disabled={!config}
              onClick={() => {
                const link = document.createElement('a')
                link.download = file
                link.href = URL.createObjectURL(
                  new Blob([config], { type: 'text/plain;charset=utf-8' })
                )
                link.click()
                setTimeout(() => URL.revokeObjectURL(link.href), 1000)
              }}
            >
              <Download />
              {t('Download')} {file}
            </Button>
          </>
        }
      >
        <div className='flex flex-wrap gap-2'>
          {(Object.keys(clients) as Client[]).map((id) => (
            <Button
              key={id}
              size='sm'
              variant={client === id ? 'default' : 'outline'}
              aria-pressed={client === id}
              onClick={() => setClient(id)}
            >
              {clients[id]}
            </Button>
          ))}
        </div>
        <div className='space-y-2'>
          <Label htmlFor='agent-model'>{t('Model')}</Label>
          <Combobox
            id='agent-model'
            aria-label={t('Model')}
            options={models.map((name) => ({ label: name, value: name }))}
            value={model ?? ''}
            onValueChange={(value) => setSelected(value ?? '')}
            placeholder={t('Select or enter model name')}
            emptyText={t('No models found')}
          />
          <p className='text-muted-foreground text-sm'>
            {t(
              'Choose a model allowed by your key. Set the key locally using the setup guide.'
            )}
          </p>
        </div>
        <div className='bg-muted/40 rounded-lg border p-3'>
          <div className='flex items-center justify-between gap-2 text-sm'>
            <code className='break-all'>{claude ? base : `${base}/v1`}</code>
            <CopyButton
              value={claude ? base : `${base}/v1`}
              aria-label={t('Copy API URL')}
            />
          </div>
          <div className='flex items-center justify-between gap-2 border-t pt-1 text-sm'>
            <span>{file}</span>
            {config && (
              <CopyButton value={config} aria-label={`${t('Copy')} ${file}`} />
            )}
          </div>
          <pre className='max-h-52 overflow-auto text-xs leading-5 break-all whitespace-pre-wrap select-text'>
            {config}
          </pre>
        </div>
        <code className='text-xs'>
          {claude ? 'ANTHROPIC_API_KEY' : 'MASZR_API_KEY'}
        </code>
      </Dialog>
    </>
  )
}
