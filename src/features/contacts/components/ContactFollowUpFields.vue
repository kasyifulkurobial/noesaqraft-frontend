<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ContactDetailDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { commercialApi } from '@/features/commercial/api';
import type { ContactProfile } from '../contact-profile';
import ContactFollowUpStatus from './ContactFollowUpStatus.vue';

/** Who reminds the customer of overdue invoices, and when */
const props = defineProps<{ contact: ContactDetailDto | null }>();
const profile = defineModel<ContactProfile>({ required: true });

const users = ref<{ value: string; title: string }[]>([]);
onMounted(() => void commercialApi.getCompanyUsers().then((rows) => (users.value = rows.map((u) => ({ value: u.id, title: u.fullName })))).catch(() => undefined));
const items = computed(() => {
  const { followUpUserId: id, followUpUserName: name } = props.contact ?? {};
  return id && name && !users.value.some((u) => u.value === id) ? [{ value: id, title: name }, ...users.value] : users.value;
});
</script>

<template>
  <div class="follow-up">
    <ContactFollowUpStatus v-if="contact" :contact="contact" />
    <v-radio-group v-model="profile.followUpMode" inline hide-details density="compact" label="Reminders">
      <v-radio label="Automatic" value="AUTOMATIC" color="primary" />
      <v-radio label="Manual" value="MANUAL" color="primary" />
    </v-radio-group>
    <p class="wp-hint">{{ profile.followUpMode === 'MANUAL' ? 'No reminder is sent by itself: you remind this customer yourself.' : 'Overdue invoices follow the follow-up levels.' }}</p>
    <AppDatePicker v-if="profile.followUpMode !== 'MANUAL'" v-model="profile.nextFollowUpDate" label="Next reminder" placeholder="As soon as a level is reached" hide-details />
    <v-autocomplete v-model="profile.followUpUserId" :items="items" label="Responsible" placeholder="As the follow-up level says" persistent-placeholder clearable variant="outlined" density="comfortable" hide-details />
  </div>
</template>

<style scoped>
.follow-up {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
