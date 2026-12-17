<script setup lang="ts">
import { computed } from 'vue';
import { CloudOff, HardDrive, RefreshCw } from '@lucide/vue';
import type { App } from '../store/boot';
import { syncNotice } from '../store/syncNotice';
import { online } from '../pwa';

/** Where this trip's changes are, said once and calmly. Hidden when there is nothing to say. */
const props = defineProps<{ app: App; sharedUnsent: boolean }>();

const notice = computed(() => syncNotice({
  status: props.app.sync.status.value,
  online: online.value,
  waiting: props.app.store.state.waiting,
  sharedUnsent: props.sharedUnsent,
}));
const icon = computed(() => (props.app.sync.status.value === 'local' ? HardDrive : online.value ? RefreshCw : CloudOff));
</script>

<template>
  <p v-if="notice" class="note" role="status">
    <component :is="icon" :size="16" class="icon" :class="{ spin: notice.busy }" aria-hidden="true" />
    <span>{{ notice.text }}</span>
    <button v-if="notice.refresh" type="button" class="again" aria-label="Try syncing now" @click="app.sync.now()">
      <RefreshCw :size="16" aria-hidden="true" />
    </button>
  </p>
</template>

<style scoped>
.note { display: flex; align-items: center; gap: 10px; margin: 0; padding: 8px 8px 8px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--field); font-size: 13px; line-height: 1.35; }
.note span { flex: 1; min-width: 0; }
.icon { flex: none; color: var(--muted); }
.spin { animation: turn 1s linear infinite; }
.again { flex: none; display: grid; place-items: center; width: 44px; height: 44px; margin: -6px 0; border: 0; border-radius: 10px; background: none; color: inherit; cursor: pointer; }
.again:active { background: var(--line); }
@keyframes turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
