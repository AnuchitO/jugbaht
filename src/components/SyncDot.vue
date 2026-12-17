<script setup lang="ts">
import { computed, ref } from 'vue';
import { RefreshCw } from '@lucide/vue';
import type { App } from '../store/boot';
import { syncDot } from '../store/syncDot';
import { online } from '../pwa';

/** A small dot by the trip name: grey until everything is synced, then green. Tap to see what it means. */
const props = defineProps<{ app: App }>();
const open = ref(false);
const dot = computed(() => syncDot({ status: props.app.sync.status.value, online: online.value, waiting: props.app.store.state.waiting }));
</script>

<template>
  <div class="sync" @keydown.esc="open = false">
    <button type="button" class="hit" :aria-label="`${dot.title}. Tap for details`" :aria-expanded="open" @click="open = !open">
      <i class="dot" :class="dot.state" aria-hidden="true" />
    </button>
    <template v-if="open">
      <div class="shade" @click="open = false" />
      <div class="tip card" role="dialog" :aria-label="dot.title">
        <p class="head"><i class="dot" :class="dot.state" aria-hidden="true" /><b>{{ dot.title }}</b></p>
        <p class="body">{{ dot.text }}</p>
        <button v-if="dot.refresh" type="button" class="btn" @click="app.sync.now()">
          <RefreshCw :size="15" aria-hidden="true" />Sync now
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sync { position: relative; flex: none; }
.hit { display: grid; place-items: center; width: 36px; height: 44px; border: 0; background: none; cursor: pointer; }
.dot { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: var(--muted); opacity: .75; transition: background-color .3s, opacity .3s; }
.dot.synced { background: var(--good); opacity: 1; }
.dot.syncing { animation: pulse 1.2s ease-in-out infinite; }
.shade { position: fixed; inset: 0; z-index: 40; }
.tip { position: absolute; z-index: 41; top: calc(100% + 2px); right: -44px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; width: min(300px, calc(100vw - 24px)); padding: 14px; }
.head { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; }
.body { margin: 0; font-size: 13.5px; line-height: 1.45; color: var(--muted); }
@keyframes pulse { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .dot.syncing { animation: none; } }
</style>
