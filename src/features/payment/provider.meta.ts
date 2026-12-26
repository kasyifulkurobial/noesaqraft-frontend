import { computed } from 'vue';
import { useRoute } from 'vue-router';
import type { PaymentProviderDto, PaymentProviderState } from '@nusa-erp/core-manifest';

/** Manual providers need no gateway; every other code is an online gateway that is not connected yet */
const MANUAL_CODES = ['custom', 'manual', 'wire_transfer', 'cash_on_delivery', 'none'];
export const isGateway = (code: string) => !MANUAL_CODES.includes(code);

export const STATE_LABELS: Record<PaymentProviderState, string> = { DISABLED: 'Disabled', ENABLED: 'Enabled', TEST: 'Test Mode' };

export const STATE_TONES: Record<PaymentProviderState, { label: string; color: string; bg: string }> = {
  DISABLED: { label: 'Disabled', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' },
  ENABLED: { label: 'Enabled', color: 'var(--erp-success)', bg: 'rgba(16, 185, 129, 0.12)' },
  TEST: { label: 'Test Mode', color: '#B45309', bg: 'rgba(245, 158, 11, 0.14)' },
};

/** No third-party logos are shipped: the initials stand in for them */
export const initialsOf = (p: Pick<PaymentProviderDto, 'name'>) =>
  p.name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The screens are reached from Sales and from Invoicing: stay in the app they were opened in */
export function useProviderListPath() {
  const route = useRoute();
  return computed(() => (route.path.startsWith('/invoicing') ? '/invoicing/payment-providers' : '/sales/payment-providers'));
}
