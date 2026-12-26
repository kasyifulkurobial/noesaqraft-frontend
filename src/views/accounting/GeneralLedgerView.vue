<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue';
import GeneralLedgerPanel from './GeneralLedgerPanel.vue';
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader
      title="General Ledger"
      subtitle="Movements per account from posted journal entries, with initial, running and closing balance. Expand an account or filter to a single account, and click any item to open its source document."
    />
    <GeneralLedgerPanel />
  </div>
</template>
