import { computed, ref, watch } from 'vue';
import type { FinancialJournalDto, PaymentMethod } from '@nusa-erp/core-manifest';
import { invoicingApi } from '../api/invoicing.service';

/** The cash, bank and card journals a payment can use, with the ways the chosen one moves money in a direction */
export function usePaymentJournals(outbound: () => boolean) {
  const journals = ref<FinancialJournalDto[]>([]);
  const journalId = ref<string | null>(null);
  const methodLine = ref<string | null>(null);

  const journal = computed(() => journals.value.find((j) => j.id === journalId.value) ?? null);
  const methodLines = computed(() => (outbound() ? journal.value?.outboundMethods : journal.value?.inboundMethods) ?? []);
  const options = computed(() => journals.value.map((j) => ({ value: j.id, title: `${j.code} — ${j.name}` })));
  /** What the money is in the ledger follows from the journal */
  const method = computed<PaymentMethod>(() => (journal.value?.type === 'CASH' ? 'CASH' : journal.value?.type === 'CREDIT' ? 'OTHER' : 'BANK_TRANSFER'));

  // A method the new journal (or direction) does not know gives way to its first one
  watch(methodLines, (lines) => {
    if (!methodLine.value || !lines.includes(methodLine.value)) methodLine.value = lines[0] ?? null;
  });

  async function load() {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive && ['CASH', 'BANK', 'CREDIT'].includes(j.type));
    journalId.value ??= journals.value.find((j) => j.type === 'BANK')?.id ?? journals.value[0]?.id ?? null;
  }

  return { journals, journalId, journal, methodLine, methodLines, method, options, load };
}
