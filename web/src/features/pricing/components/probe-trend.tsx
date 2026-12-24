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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
} from '@/features/performance-metrics/lib/format'
import { cn } from '@/lib/utils'

import { useProbes, type Point, type Report } from '../hooks/use-probes'

type Bucket = { count: number; success: number; latency: number; time: number }

function barStyle(b: Bucket, max: number) {
  if (!b.count) return { color: 'bg-muted-foreground/20', height: '8%' }
  if (!b.success) return { color: 'bg-rose-500', height: '100%' }
  const height = Math.max(15, (b.latency / b.success / max) * 100)
  return {
    color:
      b.success === b.count
        ? 'from-indigo-500 to-cyan-400 bg-gradient-to-t'
        : 'bg-amber-400',
    height: `${height}%`,
  }
}

function average(points: Point[], key: 'ttft_ms' | 'tps') {
  const samples = points.filter((p) => p.ok && (p[key] ?? 0) > 0)
  return samples.length
    ? samples.reduce((sum, p) => sum + (p[key] ?? 0), 0) / samples.length
    : 0
}

export function ProbeTrend({
  report,
  name,
  expanded = false,
}: {
  report: Report
  name: string
  expanded?: boolean
}) {
  const { t } = useTranslation()
  const [hours, setHours] = useState(24)
  const [hover, setHover] = useState<number>()
  const points = report.models[name] ?? []
  const latest = points.at(-1)
  const start = report.now - hours * 3600
  const recent = points.filter((p) => p.ts > start)
  const success = recent.filter((p) => p.ok).length
  const minutes = report.intervals?.[name] ?? report.minutes
  const stale = latest && report.now - latest.ts > minutes * 60 * 2
  let state = t('Waiting')
  let statusColor = 'bg-amber-400'
  if (stale) state = t('Overdue')
  else if (latest) {
    state = latest.ok ? t('Healthy') : t('Failed')
    statusColor = latest.ok
      ? 'bg-emerald-500 shadow-[0_0_8px_#10b98166]'
      : 'bg-rose-500'
  }
  const count = hours === 24 ? 24 : 42
  const period = (hours * 3600) / count
  const bins: Bucket[] = Array.from({ length: count }, (_, i) => ({
    count: 0,
    success: 0,
    latency: 0,
    time: start + i * period,
  }))
  for (const point of recent) {
    const index = Math.min(
      bins.length - 1,
      Math.floor((point.ts - start) / period)
    )
    const bucket = bins[index]
    bucket.count++
    if (point.ok) {
      bucket.success++
      bucket.latency += point.latency_ms ?? 0
    }
  }
  const max = Math.max(1, ...bins.map((b) => b.latency / (b.success || 1)))
  const hint = (i: number) => {
    const b = bins[i]
    const date = new Date(b.time * 1000).toLocaleString(undefined, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    const value = b.count
      ? [
          formatUptimePct((100 * b.success) / b.count),
          formatLatency(b.latency / b.success),
        ].join(' · ')
      : t('No data')
    return `${date} · ${value}`
  }
  return (
    <div
      className={cn(
        'w-full min-w-0 space-y-2 text-xs tabular-nums',
        expanded && 'bg-muted/20 rounded-xl border p-4'
      )}
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='flex items-center gap-1.5 font-medium'>
          <span className={cn('size-2 rounded-full', statusColor)} />
          {state}
          <span className='text-muted-foreground font-normal'>
            {t('Active checks')}
          </span>
        </span>
        {expanded ? (
          <div className='flex gap-1'>
            {[24, 168].map((h) => (
              <Button
                key={h}
                size='sm'
                variant={hours === h ? 'secondary' : 'ghost'}
                aria-pressed={hours === h}
                onClick={() => {
                  setHours(h)
                  setHover(undefined)
                }}
              >
                {h === 24 ? '24h' : t('Last 7 days')}
              </Button>
            ))}
          </div>
        ) : (
          <span className='text-muted-foreground'>{t('Latency')} · 24h</span>
        )}
      </div>
      <div
        className={cn('flex items-end gap-[3px]', expanded ? 'h-24' : 'h-7')}
        role='img'
        aria-label={t('Latency')}
        onMouseLeave={() => setHover(undefined)}
      >
        {bins.map((b, i) => {
          const bar = barStyle(b, max)
          return (
            <div
              key={b.time}
              title={hint(i)}
              onMouseEnter={() => setHover(i)}
              className='bg-muted/50 flex h-full min-w-0 flex-1 items-end overflow-hidden rounded-sm hover:brightness-125'
            >
              <span
                className={cn('w-full rounded-sm', bar.color)}
                style={{ height: bar.height }}
              />
            </div>
          )
        })}
      </div>
      <div className='text-muted-foreground flex flex-wrap justify-between gap-x-2 gap-y-1 text-[11px]'>
        {hover !== undefined && bins[hover] ? (
          <span>{hint(hover)}</span>
        ) : (
          <>
            <span>
              {t('Success rate')}{' '}
              <b className='text-foreground'>
                {formatUptimePct((100 * success) / recent.length)}
              </b>
            </span>
            <span>
              {t('First token')}{' '}
              <b className='text-foreground'>
                {formatLatency(average(recent, 'ttft_ms'))}
              </b>
            </span>
            <span>
              {t('Throughput short')}{' '}
              <b className='text-foreground'>
                {formatThroughput(average(recent, 'tps'))}
              </b>
            </span>
          </>
        )}
      </div>
      {expanded && latest && (
        <div className='text-muted-foreground'>
          {t('Last updated')} {new Date(latest.ts * 1000).toLocaleString()} ·{' '}
          {t('Success rate')} {success}/{recent.length}
        </div>
      )}
    </div>
  )
}

export function ProbeDetails({ name }: { name: string }) {
  const { t } = useTranslation()
  const { data } = useProbes()
  return (
    <>
      {data?.models[name] && <ProbeTrend report={data} name={name} expanded />}
      <h3 className='text-sm font-medium'>{t('User traffic')}</h3>
    </>
  )
}
