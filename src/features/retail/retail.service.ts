import { apiClient } from '@/lib/api-client';
import type {
  PriceListDto,
  PriceListPayload,
  PriceListRuleWithParentDto,
  ResolvedPriceDto,
  RetailCatalogItemDto,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const retailApi = {
  getCatalog: (params: { search?: string; templateId?: string; registerId?: string } = {}) => apiClient.get<RetailCatalogItemDto[]>(`/retail/catalog${qs({ ...params })}`),
  lookup: (code: string, registerId?: string) => apiClient.get<RetailCatalogItemDto>(`/retail/lookup${qs({ code, registerId })}`),
  pricePreview: (productId: string, registerId?: string) => apiClient.get<ResolvedPriceDto>(`/retail/price-preview${qs({ productId, registerId })}`),
  getPriceLists: () => apiClient.get<PriceListDto[]>('/retail/price-lists'),
  getPriceList: (id: string) => apiClient.get<PriceListDto>(`/retail/price-lists/${id}`),
  createPriceList: (payload: PriceListPayload) => apiClient.post<PriceListDto>('/retail/price-lists', payload),
  updatePriceList: (id: string, payload: PriceListPayload) => apiClient.put<PriceListDto>(`/retail/price-lists/${id}`, payload),
  getRulesForTarget: (params: { productId?: string; templateId?: string; categoryId?: string }) =>
    apiClient.get<PriceListRuleWithParentDto[]>(`/retail/price-lists/rules${qs({ ...params })}`),
  addRuleToPriceList: (priceListId: string, payload: PriceListPayload['items'][number]) =>
    apiClient.post<PriceListDto>(`/retail/price-lists/${priceListId}/rules`, payload),
  deleteRuleFromPriceList: (priceListId: string, ruleId: string) =>
    apiClient.delete<{ success: boolean }>(`/retail/price-lists/${priceListId}/rules/${ruleId}`),
};
