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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { requireServerSuccess } from '@/lib/server-error-message'

import { SettingsSection } from '../components/settings-section'

type Target = { channel: number; model: string }
type Config = {
  enabled: boolean
  minutes: number
  targets: Target[]
  intervals?: Record<string, number>
}
type Row = Target & {
  last: { ts: number; ok: boolean; code?: number }
  quota: number
}
type Settings = { config: Config; rows: Row[] }
const periods = [30, 60, 120, 360]
const path = '/api/option/model_probes'
const targetId = (target: Target) => `${target.channel}/${target.model}`

export function ModelProbes() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [draft, setDraft] = useState<Config>()
  const query = useQuery({
    queryKey: [path],
    queryFn: async () =>
      requireServerSuccess(
        (await api.get<{ success: boolean; data: Settings }>(path)).data
      ).data,
    refetchInterval: 30000,
  })
  const save = useMutation({
    mutationFn: async (config: Config) =>
      requireServerSuccess((await api.put(path, config)).data),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [path] })
      await client.invalidateQueries({ queryKey: ['model-probes'] })
      setDraft(undefined)
      toast.success(t('Checks saved'))
    },
    onError: () => toast.error(t('Save failed')),
  })
  if (!query.data) return <p>{query.isError ? t('Error') : t('Loading')}</p>
  const config = draft ?? query.data.config
  const rows = [...query.data.rows].sort(
    (a, b) => a.channel - b.channel || a.model.localeCompare(b.model)
  )
  const selected = new Set(config.targets.map(targetId))
  const targets = rows
    .filter((row) => selected.has(targetId(row)))
    .map(({ channel, model }) => ({ channel, model }))
  const periodLabel = (minutes: number) =>
    minutes <= 60
      ? `${minutes} ${t('minutes')}`
      : `${minutes / 60} ${t('hours')}`
  const intervals = Object.fromEntries(
    targets.flatMap((target) => {
      const id = targetId(target)
      const minutes = config.intervals?.[id]
      return minutes ? [[id, minutes]] : []
    })
  )
  const cost = (value: number) =>
    formatQuotaWithCurrency(value, { digitsSmall: 6 })
  return (
    <SettingsSection title={t('Active checks')}>
      <p className='text-muted-foreground text-sm'>
        {t(
          'Checks use upstream quota. Three consecutive failures trigger an alert.'
        )}
      </p>
      <div className='flex flex-wrap items-center gap-3'>
        <label className='flex items-center gap-2 text-sm'>
          <Switch
            disabled={save.isPending}
            checked={config.enabled}
            onCheckedChange={(enabled) => setDraft({ ...config, enabled })}
          />
          {t('Enabled')}
        </label>
        <span className='text-muted-foreground text-sm'>{t('Default')}</span>
        {periods.map((minutes) => (
          <Button
            key={minutes}
            disabled={save.isPending}
            size='sm'
            aria-pressed={config.minutes === minutes}
            variant={config.minutes === minutes ? 'secondary' : 'outline'}
            onClick={() => setDraft({ ...config, minutes })}
          >
            {periodLabel(minutes)}
          </Button>
        ))}
        <Button
          className='ml-auto'
          disabled={
            !draft ||
            save.isPending ||
            (config.enabled && !targets.length) ||
            targets.length > 100
          }
          onClick={() => save.mutate({ ...config, targets, intervals })}
        >
          {t('Save changes')}
        </Button>
      </div>
      <div className='text-muted-foreground flex flex-wrap justify-between gap-2 text-xs'>
        <span>
          {t('Priced chat models')} · {targets.length}/{rows.length}
        </span>
        <span>
          {t('Estimated check cost')} · {t('Last 7 days')}{' '}
          {cost(rows.reduce((sum, row) => sum + row.quota, 0))}
        </span>
      </div>
      <div className='divide-y rounded-xl border'>
        {rows.map(({ channel, model, last, quota }) => {
          const id = targetId({ channel, model })
          return (
            <div
              key={id}
              className='hover:bg-muted/40 flex flex-wrap items-center gap-3 px-3 py-2 text-sm'
            >
              <label className='flex min-w-0 flex-[1_1_14rem] cursor-pointer items-center gap-3'>
                <Checkbox
                  disabled={save.isPending}
                  checked={selected.has(id)}
                  onCheckedChange={(checked) =>
                    setDraft({
                      ...config,
                      targets: checked
                        ? [...targets, { channel, model }]
                        : targets.filter((row) => targetId(row) !== id),
                    })
                  }
                />
                <div className='min-w-0 flex-1'>
                  <div className='truncate' title={model}>
                    {model}
                  </div>
                  <span className='text-muted-foreground text-xs'>
                    {t('Channel')} #{channel}
                    {last.ts > 0
                      ? ` · ${new Date(last.ts * 1000).toLocaleString()}`
                      : ''}
                  </span>
                </div>
              </label>
              <Select
                disabled={!selected.has(id) || save.isPending}
                value={String(config.intervals?.[id] ?? 'default')}
                onValueChange={(value) => {
                  if (!value) return
                  const next = { ...config.intervals }
                  if (value === 'default') delete next[id]
                  else next[id] = Number(value)
                  setDraft({ ...config, intervals: next })
                }}
              >
                <SelectTrigger
                  size='sm'
                  aria-label={`${t('Active checks')} · #${channel} ${model}`}
                  className='w-40'
                >
                  <SelectValue>
                    {config.intervals?.[id]
                      ? periodLabel(config.intervals[id])
                      : `${t('Default')} · ${periodLabel(config.minutes)}`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='default'>{t('Use default')}</SelectItem>
                  {periods.map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {periodLabel(minutes)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className='min-w-20 text-right text-xs tabular-nums'>
                {last.ts > 0 ? (
                  <div
                    className={
                      last.ok ? 'text-emerald-500' : 'text-destructive'
                    }
                  >
                    {last.ok ? t('Healthy') : t('Failed')} {last.code}
                  </div>
                ) : (
                  t('No data')
                )}
                <div className='text-muted-foreground'>{cost(quota)}</div>
              </div>
            </div>
          )
        })}
      </div>
    </SettingsSection>
  )
}
