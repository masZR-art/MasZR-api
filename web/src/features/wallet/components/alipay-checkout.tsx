import { useQuery } from '@tanstack/react-query'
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
import {
  ArrowUpRight,
  Check,
  CircleCheck,
  Clock3,
  Loader2,
  RotateCw,
} from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { IconAlipay } from '@/assets/brand-icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatQuotaWithCurrency } from '@/lib/currency'

import { startAlipay, getAlipayQuote, queryAlipay } from '../api'
import { submitPaymentForm } from '../lib/payment'
import type { AlipayConfig, AlipayQuote } from '../types'

function credit(quote: AlipayQuote) {
  return formatQuotaWithCurrency(quote.quota, {
    digitsSmall: 2,
    digitsLarge: 2,
    abbreviate: false,
  })
}

export function AlipayCheckout({ config }: { config: AlipayConfig }) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<number | null>(
    config.options[0]?.amount ?? null
  )
  const [input, setInput] = useState('')
  const [custom, setCustom] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [failed, setFailed] = useState(false)
  const lock = useRef(false)
  const value = Number(input)
  const valid = Number.isSafeInteger(value) && value >= config.minimum
  useEffect(() => {
    if (selected !== null || !valid) return
    const timer = window.setTimeout(() => setCustom(value), 350)
    return () => window.clearTimeout(timer)
  }, [selected, value, valid])
  const customQuote = useQuery({
    queryKey: ['wallet', 'alipay', 'quote', custom],
    queryFn: () => getAlipayQuote(custom),
    enabled: selected === null && valid && custom === value,
    retry: false,
    gcTime: 0,
  })
  const customPrice =
    valid && value === custom && !customQuote.isFetching && !customQuote.isError
      ? customQuote.data
      : undefined
  const quote =
    selected === null
      ? customPrice
      : config.options.find((option) => option.amount === selected)
  const invalid =
    selected === null &&
    input !== '' &&
    (!valid || (value === custom && customQuote.isError))
  const checkout = async () => {
    if (!quote || lock.current) return
    lock.current = true
    setSubmitting(true)
    setFailed(false)
    try {
      const data = await startAlipay(
        quote,
        window.matchMedia('(pointer: coarse) and (max-width: 1024px)')
          .matches || /Android|iPhone|iPad/i.test(navigator.userAgent)
      )
      if (
        data.gateway !== 'https://openapi.alipay.com/gateway.do?charset=utf-8'
      ) {
        throw new Error('Invalid gateway')
      }
      try {
        sessionStorage.setItem('maszr.alipay', data.order)
      } catch {
        /* Storage is optional for the return redirect. */
      }
      submitPaymentForm(data.gateway, data.fields, true)
    } catch {
      setFailed(true)
    } finally {
      lock.current = false
      setSubmitting(false)
    }
  }
  return (
    <div className='alipay-layout'>
      <div className='min-w-0 space-y-4'>
        <div className='flex items-center gap-2 text-sm font-medium'>
          <span className='rounded-lg bg-[#1677ff] p-1.5 text-white'>
            <IconAlipay className='size-4' />
          </span>
          {t('Alipay')}
        </div>
        <div
          role='group'
          aria-label={t('Credit amount')}
          className='grid grid-cols-2 gap-2 min-[370px]:grid-cols-3 sm:grid-cols-4'
        >
          {config.options.map((option) => (
            <Button
              type='button'
              variant='outline'
              key={option.amount}
              aria-pressed={selected === option.amount}
              onClick={() => {
                setSelected(option.amount)
                setInput('')
                setFailed(false)
              }}
              className='alipay-option'
            >
              {selected === option.amount && (
                <Check className='absolute top-2 right-2 size-3.5' />
              )}
              <span className='text-base font-semibold tabular-nums sm:text-lg'>
                {credit(option)}
              </span>
              <span className='text-muted-foreground text-xs tabular-nums'>
                ¥{option.price}
              </span>
            </Button>
          ))}
          <Button
            type='button'
            variant='outline'
            className='alipay-option min-[370px]:col-span-2 sm:col-span-1'
            aria-pressed={selected === null}
            onClick={() => {
              setSelected(null)
              setFailed(false)
            }}
          >
            {t('Custom Amount')}
          </Button>
        </div>
        {selected === null && (
          <div className='flex flex-wrap items-center gap-2'>
            <Label htmlFor='alipay-amount'>{t('Credit amount')}</Label>
            <Input
              id='alipay-amount'
              className='min-w-32 flex-1'
              value={input}
              type='number'
              inputMode='numeric'
              step={1}
              min={config.minimum}
              placeholder={t('Minimum {{amount}}', { amount: config.minimum })}
              aria-invalid={invalid}
              onChange={(e) => {
                setInput(e.target.value)
                setFailed(false)
              }}
            />
            {invalid && (
              <p role='alert' className='text-destructive w-full text-xs'>
                {t('Invalid top-up amount')}
              </p>
            )}
          </div>
        )}
      </div>
      <div className='alipay-summary'>
        <div className='flex items-center justify-between gap-2 text-sm'>
          <span className='text-muted-foreground'>{t('Credit amount')}</span>
          <strong>{quote ? credit(quote) : '—'}</strong>
        </div>
        <div className='flex items-center justify-between gap-2 border-t pt-4'>
          <span className='text-muted-foreground text-sm'>
            {t('Amount to pay:')}
          </span>
          <strong
            aria-live='polite'
            className='text-2xl tracking-tight tabular-nums'
          >
            {quote ? `¥${quote.price}` : '—'}
          </strong>
        </div>
        <Button
          className='alipay-submit'
          onClick={checkout}
          disabled={!quote || submitting}
          type='button'
        >
          {submitting ? <Loader2 className='animate-spin' /> : <IconAlipay />}
          {t('Pay with Alipay')}
          <ArrowUpRight />
        </Button>
        {failed && (
          <p role='alert' className='text-destructive text-sm'>
            {t('Failed to start payment')}
          </p>
        )}
      </div>
    </div>
  )
}

export function AlipayResult({ onPaid }: { onPaid: () => Promise<void> }) {
  const { t } = useTranslation()
  const [order, setOrder] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get(
      'alipay_order'
    )
    try {
      return fromUrl || sessionStorage.getItem('maszr.alipay')
    } catch {
      return fromUrl
    }
  })
  const active = !!order && /^MZA[0-9a-f]{32}$/.test(order)
  const [attempt, setAttempt] = useState(0)
  const settled = useRef(false)
  const result = useQuery({
    queryKey: ['wallet', 'alipay', 'status', order, attempt],
    queryFn: () => queryAlipay(order ?? ''),
    enabled: active,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    refetchInterval: (query) =>
      query.state.data === 'pending' && query.state.dataUpdateCount < 4
        ? 5000
        : false,
  })
  useEffect(() => {
    if (
      !active ||
      settled.current ||
      !['success', 'expired'].includes(result.data ?? '')
    ) {
      return
    }
    settled.current = true
    try {
      sessionStorage.removeItem('maszr.alipay')
    } catch {
      /* private browsing */
    }
    if (result.data === 'success') void onPaid()
  }, [active, result.data, onPaid])
  if (!active) return null
  const paid = result.data === 'success'
  const expired = result.data === 'expired'
  let message = t('Waiting for payment')
  if (paid) message = t('Payment received')
  else if (expired) message = t('Expired')
  else if (result.isError) message = t('Failed to query payment status')
  const close = () => {
    try {
      sessionStorage.removeItem('maszr.alipay')
    } catch {
      /* private browsing */
    }
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname
    )
    setOrder(null)
  }
  return (
    <div
      role='status'
      className='bg-card flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm'
    >
      {paid ? (
        <CircleCheck className='text-emerald-500' />
      ) : (
        <Clock3 className='text-primary' />
      )}
      <div className='min-w-0 flex-1'>
        <p className='font-medium'>{message}</p>
        <p className='text-muted-foreground text-xs break-all'>{order}</p>
      </div>
      {!paid && !expired && (
        <Button
          size='sm'
          variant='outline'
          disabled={result.isFetching}
          onClick={() => setAttempt((a) => a + 1)}
        >
          <RotateCw />
          {t('Check payment')}
        </Button>
      )}
      <Button variant='ghost' size='sm' onClick={close}>
        {t('Close')}
      </Button>
    </div>
  )
}
