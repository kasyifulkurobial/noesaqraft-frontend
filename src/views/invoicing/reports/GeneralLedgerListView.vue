<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue';
import GeneralLedgerPanel from '@/views/accounting/GeneralLedgerPanel.vue';
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader
      title="General Ledger"
      subtitle="Every account with movements or a balance. Expand an account to inspect its journal items, or click an item to open its source document."
    />
    <GeneralLedgerPanel />
  </div>
</template>
