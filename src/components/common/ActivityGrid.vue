<script setup lang="ts" generic="T extends { id: string }">
import { computed, onMounted, ref } from 'vue';
import type { ActivityTypeDto, ActivityUrgency, RecordActivityDto } from '@nusa-erp/core-manifest';
import { useRequest } from '@/composables/useRequest';
import { collaborationApi } from '@/features/collaboration/api';
import ActivityMarkDoneModal from './ActivityMarkDoneModal.vue';
import ActivityScheduleModal from './ActivityScheduleModal.vue';
import EmptyState from './EmptyState.vue';
import LoadingState from './LoadingState.vue';

/** What is planned for each record: one row per record, one column per type of activity. Slot `record` draws the first cell. */
const props = defineProps<{
  documentType: string;
  items: T[];
  loading: boolean;
  titleOf: (item: T) => string;
  noun: string;
  /** Show only the records that have something planned */
  onlyPlanned: boolean;
}>();
const emit = defineEmits<{ open: [item: T]; changed: []; 'update:onlyPlanned': [value: boolean] }>();

const types = ref<ActivityTypeDto[]>([]);
// shortcut: loads every planned activity of this kind of document, add ids to the request once there are thousands
const planned = useRequest(() => collaborationApi.listActivities({ documentType: props.documentType, status: 'PLANNED' }));
onMounted(async () => {
  void planned.run();
  types.value = await collaborationApi.listActivityTypes().catch(() => []);
});

const cells = computed(() => {
  const map = new Map<string, RecordActivityDto[]>();
  for (const a of [...(planned.data.value ?? [])].sort((x, y) => x.dueDate.localeCompare(y.dueDate))) {
    const key = `${a.documentId}|${a.activityTypeId}`;
    map.set(key, [...(map.get(key) ?? []), a]);
  }
  return map;
});
const cell = (item: T, type: ActivityTypeDto) => cells.value.get(`${item.id}|${type.id}`) ?? [];

const URGENCY: Record<Exclude<ActivityUrgency, 'DONE'>, { label: string; icon: string }> = {
  OVERDUE: { label: 'Overdue', icon: 'mdi-alert-circle-outline' },
  TODAY: { label: 'Today', icon: 'mdi-clock-alert-outline' },
  PLANNED: { label: 'Planned', icon: 'mdi-calendar-blank-outline' },
};
/** Only planned activities are loaded, so none is done */
const urgencyOf = (a: RecordActivityDto) => URGENCY[a.urgency as keyof typeof URGENCY];
const dayOf = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

const target = ref<{ item: T; typeId: string | null } | null>(null);
const scheduleOpen = ref(false);
const finishing = ref<RecordActivityDto | null>(null);
const doneOpen = ref(false);
function schedule(item: T, typeId: string | null) {
  target.value = { item, typeId };
  scheduleOpen.value = true;
}
function finish(item: T, activity: RecordActivityDto) {
  target.value = { item, typeId: null };
  finishing.value = activity;
  doneOpen.value = true;
}
function changed() {
  void planned.run();
  emit('changed');
}
function next(type: ActivityTypeDto) {
  changed();
  if (target.value) schedule(target.value.item as T, type.id);
}
</script>

<template>
  <section class="wp-card">
    <div class="head">
      <ul class="legend" aria-label="Colours">
        <li v-for="(u, key) in URGENCY" :key="key" :class="key.toLowerCase()"><v-icon :icon="u.icon" size="16" />{{ u.label }}</li>
      </ul>
      <v-switch :model-value="onlyPlanned" color="primary" density="compact" inset hide-details :label="`Only ${noun}s with an activity`" @update:model-value="emit('update:onlyPlanned', Boolean($event))" />
    </div>

    <v-alert v-if="planned.error.value" type="error" variant="tonal" density="compact" class="mb-3">{{ planned.error.value }}</v-alert>
    <LoadingState v-if="loading && !items.length" :rows="4" :columns="4" />
    <EmptyState
      v-else-if="!items.length"
      icon="mdi-calendar-check-outline"
      :title="onlyPlanned ? 'Nothing is planned' : `No ${noun}s match`"
      :description="onlyPlanned ? `Show all ${noun}s and use + to plan a call, a reminder or a check.` : 'Change the filters to see more.'"
      :action-label="onlyPlanned ? `Show all ${noun}s` : undefined"
      action-icon="mdi-format-list-bulleted"
      @action="emit('update:onlyPlanned', false)"
    />
    <v-table v-else class="wp-table grid" density="comfortable">
      <thead>
        <tr>
          <th scope="col" class="record">{{ noun[0]!.toUpperCase() + noun.slice(1) }}</th>
          <th v-for="t in types" :key="t.id" scope="col"><v-icon :icon="t.icon" size="16" class="mr-1" />{{ t.name }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.id">
          <th scope="row" class="record">
            <v-btn variant="text" class="link-btn" @click="emit('open', item)">{{ titleOf(item) }}</v-btn>
            <div class="wp-muted"><slot name="record" :item="item" /></div>
          </th>
          <td v-for="t in types" :key="t.id">
            <v-menu v-if="cell(item, t).length" location="bottom start" :close-on-content-click="false">
              <template #activator="{ props: menu }">
                <v-btn
                  v-bind="menu"
                  variant="flat"
                  size="small"
                  class="due text-none"
                  :class="cell(item, t)[0]!.urgency.toLowerCase()"
                  :prepend-icon="urgencyOf(cell(item, t)[0]!).icon"
                  :aria-label="`${t.name} of ${titleOf(item)}: ${urgencyOf(cell(item, t)[0]!).label}, ${dayOf(cell(item, t)[0]!.dueDate)}`"
                >
                  {{ dayOf(cell(item, t)[0]!.dueDate) }}<span v-if="cell(item, t).length > 1" class="more">+{{ cell(item, t).length - 1 }}</span>
                </v-btn>
              </template>
              <v-card class="details" rounded="lg">
                <ul>
                  <li v-for="a in cell(item, t)" :key="a.id">
                    <div>
                      <strong>{{ a.summary }}</strong>
                      <span class="wp-muted">{{ urgencyOf(a).label }}, {{ dayOf(a.dueDate) }} · {{ a.assignedToName }}</span>
                    </div>
                    <v-btn variant="outlined" size="small" class="text-none" prepend-icon="mdi-check" @click="finish(item, a)">Done</v-btn>
                  </li>
                </ul>
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="schedule(item, t.id)">Plan another</v-btn>
              </v-card>
            </v-menu>
            <v-btn v-else icon="mdi-plus" variant="text" size="x-small" class="add" :aria-label="`Plan ${t.name} for ${titleOf(item)}`" @click="schedule(item, t.id)" />
          </td>
        </tr>
      </tbody>
    </v-table>

    <ActivityScheduleModal
      v-if="target"
      v-model="scheduleOpen"
      :document-type="documentType"
      :document-id="target.item.id"
      :document-number="titleOf(target.item as T)"
      :initial-type-id="target.typeId"
      @scheduled="changed"
    />
    <ActivityMarkDoneModal v-model="doneOpen" :activity="finishing" @done="changed" @done-and-next="next" />
  </section>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: 12px;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}

.legend li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: none;
}

.grid .record {
  min-width: 220px;
  font-weight: 400;
}

.grid th,
.grid td {
  white-space: nowrap;
}

.overdue {
  background-color: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.today {
  background-color: var(--erp-status-warning-bg);
  color: var(--erp-status-warning);
}

.planned {
  background-color: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.more {
  margin-left: 6px;
  font-weight: 400;
}

.add {
  color: var(--erp-text-muted);
}

.details {
  width: 340px;
  max-width: 90vw;
  margin-top: 4px;
  padding: 12px;
  border: 1px solid var(--erp-border);
}

.details ul {
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
}

.details li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  font-size: 13px;
}

.details li span {
  display: block;
  font-size: 12px;
}
</style>
