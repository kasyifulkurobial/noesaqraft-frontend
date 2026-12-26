import { ref, watch, type Ref } from 'vue';
import type { FiscalMapDto } from '@nusa-erp/core-manifest';
import { productsApiService } from '@/features/products/products.service';
import { taxesApi } from './taxes.service';

const NONE: FiscalMapDto = { fiscalPositionId: null, fiscalPositionName: null, taxes: {} };

interface TaxedLine {
  productId?: string | null;
  taxCodeId?: string | null;
}

/**
 * The partner's fiscal position (Odoo): which taxes replace the product defaults on a document or POS cart.
 * `positionId`: a position chosen on the document itself, used instead of the partner's.
 */
export function useFiscalTaxes(partnerId: Ref<string | null | undefined>, positionId?: Ref<string | null>) {
  const fiscal = ref<FiscalMapDto>(NONE);
  const load = (id: string | null | undefined) => (id ? taxesApi.fiscalMap(id, positionId?.value).catch(() => NONE) : Promise.resolve(NONE));

  watch(
    partnerId,
    async (id) => {
      const map = await load(id);
      if (id === partnerId.value) fiscal.value = map;
    },
    { immediate: true },
  );

  const apply = (map: FiscalMapDto, taxId: string | null) => (taxId && taxId in map.taxes ? (map.taxes[taxId]?.id ?? null) : taxId);
  const mapTax = (taxId: string | null): string | null => apply(fiscal.value, taxId);

  /**
   * Call when the user picks another partner: lines still on their product's default tax follow the new position;
   * a tax the user chose by hand stays.
   */
  async function remapLines<L extends TaxedLine>(
    newPartnerId: string | null | undefined,
    lines: Ref<L[]>,
    side: 'sale' | 'purchase',
    usable: (taxId: string) => boolean,
  ): Promise<void> {
    const before = fiscal.value;
    const after = await load(newPartnerId);
    if (newPartnerId !== partnerId.value) return;
    fiscal.value = after;
    if (!before.fiscalPositionId && !after.fiscalPositionId) return;
    const ids = [...new Set(lines.value.map((l) => l.productId).filter((v): v is string => Boolean(v)))];
    const defaults = new Map<string, string>();
    for (const p of await Promise.all(ids.map((id) => productsApiService.getProductById(id).catch(() => null)))) {
      const tax = side === 'sale' ? p?.saleTaxCodeId : p?.purchaseTaxCodeId;
      if (p && tax && usable(tax)) defaults.set(p.id, tax);
    }
    lines.value = lines.value.map((l) => {
      const def = l.productId ? defaults.get(l.productId) : undefined;
      if (!def || (l.taxCodeId ?? null) !== apply(before, def)) return l;
      return { ...l, taxCodeId: apply(after, def) };
    });
  }

  return { fiscal, mapTax, remapLines };
}
