<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ExecutiveSummaryRowDto } from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { formatDate, formatIdr, monthStartIso, todayIso } from '@/features/accounting/accounting.meta';

const dateFrom = ref(monthStartIso());
const dateTo = ref(todayIso());
const report = useRequest(() => accountingApi.getExecutiveSummary(dateFrom.value || undefined, dateTo.value || undefined));
watch([dateFrom, dateTo], () => report.run(), { immediate: true });
const data = computed(() => report.data.value);

function format(value: string | null, unit: ExecutiveSummaryRowDto['unit']) {
  if (value === null) return 'n/a';
  if (unit === 'money') return formatIdr(value);
  const n = new Intl.NumberFormat('en', { maximumFractionDigits: unit === 'days' ? 0 : 2 }).format(Number(value));
  return unit === 'percent' ? `${n}%` : unit === 'days' ? `${n} days` : n;
}

function exportCsv() {
  const d = data.value!;
  const rows: CsvCell[][] = [['Section', 'Figure', `${d.dateFrom} to ${d.dateTo}`, `${d.compareFrom} to ${d.compareTo}`]];
  for (const s of d.sections) for (const r of s.rows) rows.push([s.label, r.label, r.value ?? '', r.previous ?? '']);
  downloadCsv(`executive-summary-${d.dateFrom}_${d.dateTo}`, rows);
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Executive Summary" subtitle="Cash, profitability and position, next to the period of the same length before it." />

    <section class="wp-card mb-4" aria-label="Report period">
      <div class="wp-toolbar">
        <v-text-field v-model="dateFrom" type="date" label="From" density="compact" variant="outlined" hide-details />
        <v-text-field v-model="dateTo" type="date" label="To" density="compact" variant="outlined" hide-details />
        <v-spacer />
        <v-btn variant="tonal" class="text-none" prepend-icon="mdi-download-outline" :disabled="!data" @click="exportCsv">Export CSV</v-btn>
      </div>
    </section>

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ report.error.value }}</v-alert>
    <LoadingState v-if="report.loading.value && !data" :rows="6" :columns="3" />

    <section v-else-if="data" class="wp-card">
      <div class="wp-table-scroll">
        <v-table class="wp-table summary-table">
          <thead>
            <tr>
              <th scope="col">Figure</th>
              <th scope="col">{{ formatDate(data.dateFrom) }} – {{ formatDate(data.dateTo) }}</th>
              <th scope="col">{{ formatDate(data.compareFrom) }} – {{ formatDate(data.compareTo) }}</th>
            </tr>
          </thead>
          <tbody v-for="s in data.sections" :key="s.label">
            <tr class="section">
              <th scope="rowgroup" colspan="3">{{ s.label }}</th>
            </tr>
            <tr v-for="r in s.rows" :key="r.key">
              <td class="indent">{{ r.label }}</td>
              <td class="wp-num wp-strong">{{ format(r.value, r.unit) }}</td>
              <td class="wp-num wp-muted">{{ format(r.previous, r.unit) }}</td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.summary-table th {
  text-align: left;
}
.section th {
  background: var(--erp-surface-raised);
}
.indent {
  padding-left: 32px !important;
}
</style>
