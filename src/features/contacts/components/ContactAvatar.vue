<script setup lang="ts">
import { computed } from 'vue';
import { contactsApiService } from '../contacts.service';

/** The photo or logo of a contact, or an icon while there is none. Decorative: the name always stands next to it. */
const props = withDefaults(defineProps<{ contact: { id: string; type: 'PERSON' | 'COMPANY'; imageUpdatedAt?: string | null }; size?: number }>(), { size: 32 });
const src = computed(() => (props.contact.imageUpdatedAt ? contactsApiService.imageUrl(props.contact.id, props.contact.imageUpdatedAt) : null));
</script>

<template>
  <span class="avatar" :class="{ person: contact.type === 'PERSON' }" :style="{ '--size': `${size}px` }" aria-hidden="true">
    <img v-if="src" :src="src" alt="" loading="lazy" />
    <v-icon v-else :icon="contact.type === 'PERSON' ? 'mdi-account-outline' : 'mdi-domain'" :size="Math.round(size * 0.55)" />
  </span>
</template>

<style scoped>
.avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 var(--size);
  width: var(--size);
  height: var(--size);
  overflow: hidden;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background-color: var(--erp-primary-soft);
  color: var(--erp-link);
}

.avatar.person {
  border-radius: 50%;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: var(--erp-surface);
}

.avatar.person img {
  object-fit: cover;
}
</style>
