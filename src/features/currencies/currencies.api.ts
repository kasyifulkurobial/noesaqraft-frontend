import type { CurrencyDto, CurrencyInput } from '@nusa-erp/core-manifest';
import { apiClient } from '@/lib/api-client';

export const currenciesApi = {
  list: () => apiClient.get<CurrencyDto[]>('/currencies'),
  get: (id: string) => apiClient.get<CurrencyDto>(`/currencies/${id}`),
  create: (payload: CurrencyInput) => apiClient.post<CurrencyDto>('/currencies', payload),
  update: (id: string, payload: Partial<CurrencyInput>) => apiClient.patch<CurrencyDto>(`/currencies/${id}`, payload),
  remove: (id: string) => apiClient.delete<void>(`/currencies/${id}`),
};

export const formatRate = (rate: number | null) => (rate === null ? '—' : rate.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 10 }));
