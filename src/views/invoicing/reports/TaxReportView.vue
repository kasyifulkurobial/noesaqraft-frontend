<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { formatIdr, monthStartIso, todayIso } from '@/features/accounting/accounting.meta';

const dateFrom = ref(monthStartIso());
const dateTo = ref(todayIso());
const report = useRequest(() => accountingApi.getTaxReport(dateFrom.value || undefined, dateTo.value || undefined));
watch([dateFrom, dateTo], () => report.run(), { immediate: true });
const data = computed(() => report.data.value);
const isEmpty = computed(() => !data.value?.sections.some((s) => s.rows.length));

function exportCsv() {
  const rows: CsvCell[][] = [['Section', 'Tax', 'Tax base (DPP)', 'Tax']];
  for (const s of data.value!.sections) {
    for (const r of s.rows) rows.push([s.label, r.label, r.base, r.tax]);
    rows.push([s.label, 'Total', s.totalBase, s.totalTax]);
  }
  rows.push(['', 'Net VAT payable (output − input)', '', data.value!.netVat]);
  downloadCsv(`tax-report-${dateFrom.value}_${dateTo.value}`, rows);
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Tax Report" subtitle="Tax base and tax from posted invoices, bills and credit notes. POS sales and manual journal entries are not included." />

    <section class="wp-card mb-4" aria-label="Report period">
      <div class="wp-toolbar">
        <v-text-field v-model="dateFrom" type="date" label="From" density="compact" variant="outlined" hide-details />
        <v-text-field v-model="dateTo" type="date" label="To" density="compact" variant="outlined" hide-details />
        <v-spacer />
        <v-btn variant="tonal" class="text-none" prepend-icon="mdi-download-outline" :disabled="!data || isEmpty" @click="exportCsv">Export CSV</v-btn>
      </div>
    </section>

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ report.error.value }}</v-alert>
    <LoadingState v-if="report.loading.value && !data" :rows="4" :columns="3" />

    <section v-else-if="data" class="wp-card">
      <div class="wp-table-scroll">
        <v-table class="wp-table tax-table">
          <thead>
            <tr>
              <th scope="col">Tax</th>
              <th scope="col">Tax base (DPP)</th>
              <th scope="col">Tax amount</th>
            </tr>
          </thead>
          <tbody v-for="s in data.sections" :key="s.key">
            <tr class="section">
              <th scope="rowgroup">{{ s.label }}</th>
              <td class="wp-num wp-strong">{{ formatIdr(s.totalBase) }}</td>
              <td class="wp-num wp-strong">{{ formatIdr(s.totalTax) }}</td>
            </tr>
            <tr v-for="r in s.rows" :key="r.key">
              <td class="indent">{{ r.label }}</td>
              <td class="wp-num">{{ formatIdr(r.base) }}</td>
              <td class="wp-num">{{ formatIdr(r.tax) }}</td>
            </tr>
            <tr v-if="!s.rows.length">
              <td class="indent wp-muted" colspan="3">Nothing in this period</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="wp-total">
              <th scope="row">Net VAT payable (output − input)</th>
              <td></td>
              <td class="wp-num">{{ formatIdr(data.netVat) }}</td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tax-table th {
  text-align: left;
}
.section th,
.section td {
  background: var(--erp-surface-raised);
}
.indent {
  padding-left: 32px !important;
}
</style>
