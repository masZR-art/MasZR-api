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

import { api } from '@/lib/api'

export type Point = {
  ts: number
  ok: boolean
  latency_ms?: number
  ttft_ms?: number
  tps?: number
}
export type Report = {
  models: Record<string, Point[]>
  minutes: number
  intervals?: Record<string, number>
  now: number
}
export function useProbes() {
  return useQuery({
    queryKey: ['model-probes'],
    queryFn: async () => {
      const response = await api.get<{ success: boolean; data: Report }>(
        '/api/perf-metrics/probes'
      )
      if (!response.data.success) throw new Error('Probe data unavailable')
      return response.data.data
    },
    staleTime: 30000,
    refetchInterval: 60000,
    retry: false,
  })
}
