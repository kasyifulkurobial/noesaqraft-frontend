<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const registry = useModuleRegistryStore();

const moduleId = computed(() => (typeof route.query.module === 'string' ? route.query.module : ''));
const moduleName = computed(() => registry.getModuleById(moduleId.value)?.name ?? moduleId.value);
// Only same-app paths are followed back
const from = computed(() => (typeof route.query.from === 'string' && route.query.from.startsWith('/') && !route.query.from.startsWith('//') ? route.query.from : '/'));
const canInstall = computed(() => auth.hasPermission('modules.read'));
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <section class="wp-card not-installed" aria-labelledby="not-installed-title">
      <v-icon icon="mdi-puzzle-outline" size="28" color="var(--erp-text-secondary)" class="mb-3" />
      <h1 id="not-installed-title" class="not-installed-title">{{ moduleName }} is not installed</h1>
      <p class="wp-hint mb-4">
        The page <span class="mono wrap">{{ from }}</span> belongs to the {{ moduleName }} app, which is not active for this company.
        <template v-if="canInstall">Install it from the Apps Catalog to use this page.</template>
        <template v-else>Ask your system administrator to install it.</template>
      </p>
      <div class="d-flex flex-wrap ga-2">
        <v-btn v-if="canInstall" color="primary" elevation="0" class="text-none" prepend-icon="mdi-apps" @click="router.push('/admin/apps')">
          Open Apps Catalog
        </v-btn>
        <v-btn variant="text" class="text-none" @click="router.push('/')">Go to Home</v-btn>
      </div>
    </section>
  </div>
</template>

<style scoped>
.not-installed {
  max-width: 720px;
}

.not-installed-title {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--erp-text-primary);
  margin: 0 0 8px;
}

.mono {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, 'Liberation Mono', monospace;
  font-size: 13px;
}

.wrap {
  overflow-wrap: anywhere;
}
</style>
