import type { Ref } from 'vue';
import type { PaginatedSalesOrdersResponse, SalesOrderListItemDto } from '@nusa-erp/core-manifest';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useRelatedButtons } from '@/composables/useRelatedButtons';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { salesApiService } from '../api/sales.service';

/**
 * Odoo-style "Sold" smart button on a Product / Variant / Template showing sold units in confirmed sales orders.
 */
export function useProductSalesButton(
  recordId: Ref<string | undefined>,
  uomSymbol: Ref<string | undefined>,
  scope: 'product' | 'template' = 'product',
) {
  const open = useTabNavigation('sales');
  return useRelatedButtons(
    'sales',
    'sales.read',
    recordId,
    (id) => salesApiService.getProductStats(id, scope),
    (d, id): SmartButtonItem[] => {
      const qty = Number(d?.soldQuantity ?? 0).toFixed(2);
      const uom = uomSymbol.value || 'Units';
      return [
        {
          id: `product-sold-${id}`,
          icon: 'mdi-chart-line',
          label: 'Sold',
          count: d ? `${qty} ${uom}` : '0.00 ' + uom,
          alwaysShow: true,
          module: 'sales',
          permission: 'sales.read',
          onClick: () => {
            const path = scope === 'product' ? `/sales/orders?productId=${id}` : '/sales/orders';
            open(path, 'Sales Order', 'mdi-clipboard-list-outline', 'orders', scope === 'product' ? `productId=${id}` : undefined);
          },
        },
      ];
    },
  );
}

/**
 * Quotations and Sales Orders of a CRM opportunity. Each button appears once the opportunity has such a document;
 * one document opens its form, several open the filtered list. Both stay inside the current tab (and app).
 */
export function useOpportunitySalesButtons(opportunityId: Ref<string | undefined>, refreshKey?: Ref<unknown>) {
  const open = useTabNavigation('sales');
  const openOrder = (o: SalesOrderListItemDto) => open(`/sales/orders/${o.id}`, o.documentNumber, 'mdi-file-document-outline', 'order-detail', o.id);
  const button = (id: string, kind: 'quotations' | 'orders', res: PaginatedSalesOrdersResponse | undefined) => ({
    id: `opp-${kind}-${id}`,
    icon: kind === 'quotations' ? 'mdi-file-document-edit-outline' : 'mdi-file-document-check-outline',
    label: kind === 'quotations' ? 'Quotations' : 'Orders',
    count: res ? res.meta.total : null,
    onClick: () => {
      if (res?.meta.total === 1) return openOrder(res.data[0]!);
      const path = kind === 'quotations' ? `/crm/quotations?opportunityId=${id}` : `/sales/orders?opportunityId=${id}`;
      open(path, kind === 'quotations' ? 'Quotations' : 'Sales Order', 'mdi-file-document-outline', kind === 'quotations' ? 'crm-quotations' : kind, `opportunityId=${id}`);
    },
  });

  return useRelatedButtons(
    'sales',
    'sales.read',
    opportunityId,
    async (id) => {
      const [quotations, orders] = await Promise.all([
        salesApiService.getQuotations({ opportunityId: id, limit: 1 }),
        salesApiService.getOrders({ opportunityId: id, status: 'CONFIRMED', limit: 1 }),
      ]);
      return { quotations, orders };
    },
    (d, id) => [button(id, 'quotations', d?.quotations), button(id, 'orders', d?.orders)],
    refreshKey,
  );
}
