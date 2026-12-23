import { apiClient } from '@/lib/api-client';
import type {
  PriceListDto,
  PriceListPayload,
  PriceListRuleWithParentDto,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const priceListsApi = {
  getPriceLists: () => apiClient.get<PriceListDto[]>('/product-price-lists'),
  getPriceList: (id: string) => apiClient.get<PriceListDto>(`/product-price-lists/${id}`),
  createPriceList: (payload: PriceListPayload) => apiClient.post<PriceListDto>('/product-price-lists', payload),
  updatePriceList: (id: string, payload: PriceListPayload) => apiClient.put<PriceListDto>(`/product-price-lists/${id}`, payload),
  duplicatePriceList: (id: string) => apiClient.post<PriceListDto>(`/product-price-lists/${id}/duplicate`, {}),
  deletePriceList: (id: string) => apiClient.delete<{ success: boolean }>(`/product-price-lists/${id}`),
  getRulesForTarget: (params: { productId?: string; templateId?: string; categoryId?: string }) =>
    apiClient.get<PriceListRuleWithParentDto[]>(`/product-price-lists/rules${qs({ ...params })}`),
  addRuleToPriceList: (priceListId: string, payload: PriceListPayload['items'][number]) =>
    apiClient.post<PriceListDto>(`/product-price-lists/${priceListId}/rules`, payload),
  deleteRuleFromPriceList: (priceListId: string, ruleId: string) =>
    apiClient.delete<{ success: boolean }>(`/product-price-lists/${priceListId}/rules/${ruleId}`),
};
