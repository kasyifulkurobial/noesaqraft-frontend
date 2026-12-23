import type { SalesOrderDeliveryStatus } from '@nusa-erp/core-manifest';

/** ErpStatusChip props for the state of a subscription contract */
export function subscriptionStateChip(state: string | null | undefined): { status: string; label: string } {
  switch (state) {
    case 'IN_PROGRESS':
      return { status: 'ACTIVE', label: 'In progress' };
    case 'PAUSED':
      return { status: 'WAITING', label: 'Paused' };
    case 'CLOSED':
      return { status: 'CLOSED', label: 'Closed' };
    case 'RENEWED':
      return { status: 'CLOSED', label: 'Renewed' };
    default:
      return { status: 'DRAFT', label: 'Draft' };
  }
}

/** ErpStatusChip props for the delivery status of a confirmed order */
export function deliveryStatusChip(status: SalesOrderDeliveryStatus): { status: string; label: string } {
  switch (status) {
    case 'TO_DELIVER':
      return { status: 'WAITING', label: 'To deliver' };
    case 'PARTIALLY_DELIVERED':
      return { status: 'PARTIAL', label: 'Partially delivered' };
    case 'FULLY_DELIVERED':
      return { status: 'DONE', label: 'Fully delivered' };
    default:
      return { status: 'DRAFT', label: 'Nothing to deliver' };
  }
}
