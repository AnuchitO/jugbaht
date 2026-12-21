<script setup lang="ts">
import { computed } from 'vue';
import { CloudOff, CloudUpload, Download, HardDrive, RefreshCw, TriangleAlert, Check } from '@lucide/vue';
import type { App } from '../store/boot';
import { install, installPrompt, online } from '../pwa';
import { VERSION_TEXT } from '../version';

const props = defineProps<{ app: App }>();
defineEmits<{ explain: [text: string] }>();

const view = computed(() => {
  const { state } = props.app.store;
  const status = props.app.sync.status.value;
  const waiting = state.waiting ? `, ${state.waiting} to send` : '';
  if (!props.app.durable || state.saveFailed) {
    return { icon: TriangleAlert, text: 'Not saved', tone: 'pill--orange', hint: 'This browser is blocking storage. Changes will be lost when you close the page.' };
  }
  if (state.refused.length) {
    return { icon: TriangleAlert, text: `${state.refused.length} refused`, tone: 'pill--orange', hint: state.refused.join(' ') };
  }
  if (!online.value) return { icon: CloudOff, text: `Offline${waiting}`, tone: 'pill--orange', hint: 'You can keep working. Changes are saved on this device.' };
  if (status === 'local') return { icon: HardDrive, text: 'On this device', tone: '', hint: 'No server is set up yet. Everything is saved on this device.' };
  if (status === 'syncing') return { icon: RefreshCw, text: 'Syncing', tone: '', hint: 'Sending and fetching changes.' };
  if (status === 'synced' && !state.waiting) return { icon: Check, text: 'Synced', tone: 'pill--green', hint: 'Everything is on the server.' };
  return { icon: CloudUpload, text: `Will retry${waiting}`, tone: 'pill--orange', hint: 'The server could not be reached. Changes are safe on this device.' };
});
</script>

<template>
  <div class="status">
    <button v-if="installPrompt" type="button" class="btn install" aria-label="Install app" @click="install">
      <Download :size="15" aria-hidden="true" /><span>Install</span>
    </button>
    <button type="button" class="pill" :class="view.tone" :title="view.hint" :aria-label="`${view.text}. ${view.hint}`" @click="$emit('explain', `${view.hint} (JugBaht ${VERSION_TEXT})`)">
      <component :is="view.icon" :size="13" aria-hidden="true" /><span :class="{ routine: view.tone !== 'pill--orange' }">{{ view.text }}</span>
    </button>
  </div>
</template>

<style scoped>
.status { display: flex; align-items: center; gap: 10px; margin-left: auto; min-width: 0; }
.install { min-height: 32px; height: 32px; padding: 0 10px; }
.pill { min-height: 28px; }
@media (pointer: coarse), (max-width: 800px) { .pill, .install { min-height: 44px; } }
@media (max-width: 800px) {
  .install { width: 34px; padding: 0; }
  .install span { display: none; }
  /* Only warnings need words on a phone; the icon covers the rest. Screen readers still get the text. */
  .routine { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
</style>
