<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RefreshCw } from '@lucide/vue';
import type { App } from '../store/boot';
import { syncDot } from '../store/syncDot';
import { online } from '../pwa';

/** A small dot by the trip name: grey until everything is synced, then green. Tap to see what it means. */
const props = defineProps<{ app: App }>();
const open = ref(false);
const real = computed(() => syncDot({ status: props.app.sync.status.value, online: online.value, waiting: props.app.store.state.waiting }));

/** A real sync can finish too fast to notice, so a tap shows "working" for a moment, long enough to trust and walk away from. */
const MIN_BUSY_MS = 1600;
const trying = ref(false);
const dot = computed(() => (trying.value
  ? { state: 'syncing' as const, title: 'Syncing…', text: 'Sending and fetching the latest changes. Carry on, the dot shows when it is done.', refresh: false }
  : real.value));

/** A ring that spreads from the dot when a sync finishes: green if everything is on the server, grey if not yet. */
const ripple = ref<{ key: number; good: boolean } | null>(null);
let rings = 0;
function burst(good: boolean) {
  ripple.value = { key: ++rings, good };
  setTimeout(() => { if (ripple.value?.key === rings) ripple.value = null; }, 4800);
}
// A sync that finishes by itself while the page is open gets the same green ripple.
watch(() => real.value.state, (now, was) => { if (now === 'synced' && was !== 'synced' && !trying.value) burst(true); });

async function syncNow() {
  if (trying.value) return;
  trying.value = true;
  open.value = false; // the dot shows the work; no need to wait with the card open
  const started = Date.now();
  props.app.sync.now();
  // Stay "working" for the minimum, and for as long as a real sync is still running.
  while (Date.now() - started < MIN_BUSY_MS || props.app.sync.status.value === 'syncing') {
    await new Promise((done) => setTimeout(done, 200));
    if (Date.now() - started > 15000) break;
  }
  trying.value = false;
  burst(real.value.state === 'synced');
}
</script>

<template>
  <div class="sync" @keydown.esc="open = false">
    <button type="button" class="hit" :aria-label="`${dot.title}. Tap for details`" :aria-expanded="open" @click="open = !open">
      <i class="dot" :class="[dot.state, ripple && (ripple.good ? 'glow good' : 'glow')]" aria-hidden="true" />
      <template v-if="dot.state === 'syncing'">
        <i class="ring work" aria-hidden="true" />
        <i class="ring work late" aria-hidden="true" />
      </template>
      <template v-else-if="ripple">
        <i :key="ripple.key" class="ring" :class="{ good: ripple.good }" aria-hidden="true" />
        <i :key="`${ripple.key}b`" class="ring late" :class="{ good: ripple.good }" aria-hidden="true" />
      </template>
    </button>
    <template v-if="open">
      <div class="shade" @click="open = false" />
      <div class="tip card" role="dialog" :aria-label="dot.title">
        <p class="head"><i class="dot" :class="dot.state" aria-hidden="true" /><b>{{ dot.title }}</b></p>
        <p class="body">{{ dot.text }}</p>
        <button v-if="dot.refresh || trying" type="button" class="btn" :disabled="trying" @click="syncNow">
          <RefreshCw :size="15" :class="{ spin: trying }" aria-hidden="true" />{{ trying ? 'Syncing…' : 'Sync now' }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* No positioning here: the card lines up with the right edge of the title row, within thumb reach. */
.sync { flex: none; }
.hit { position: relative; display: grid; place-items: center; width: 36px; height: 44px; border: 0; background: none; cursor: pointer; }
.dot { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: var(--muted); opacity: .75; transition: background-color .3s, opacity .3s; }
.dot.synced { background: var(--good); opacity: 1; }
.dot.glow { --glow: #8a8378; animation: glow 2s ease-in-out 2; }
.dot.glow.good { --glow: #4caf50; }
.dot.syncing { box-shadow: 0 0 8px 2px #e8a33a66; }
@keyframes glow { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 50% { box-shadow: 0 0 9px 3px var(--glow); } }
.dot.syncing { background: var(--warn); opacity: 1; animation: pulse 1s ease-in-out infinite; }
.ring { position: absolute; left: 50%; top: 50%; width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; border: 2px solid var(--muted); border-radius: 50%; opacity: 0; pointer-events: none; animation: spread 2s cubic-bezier(.2,.6,.3,1) 2 both; }
.ring.good { border-color: var(--good); }
.ring.work { border-color: var(--warn); animation-iteration-count: infinite; }
.ring.late { animation-delay: .35s; }
@keyframes spread { 0% { transform: scale(.6); opacity: .9; } 55% { opacity: .45; } 100% { transform: scale(4.2); opacity: 0; } }
.shade { position: fixed; inset: 0; z-index: 40; }
.tip { position: absolute; z-index: 41; top: calc(100% + 2px); right: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; width: min(300px, calc(100vw - 24px)); padding: 14px; }
.head { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; }
.tip .btn { align-self: flex-end; }
.body { margin: 0; font-size: 13.5px; line-height: 1.45; color: var(--muted); }
@keyframes pulse { 50% { opacity: .2; transform: scale(.7); } }
.spin { animation: turn .9s linear infinite; }
@keyframes turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dot.syncing, .dot.glow, .spin { animation: none; } .ring { display: none; } }
</style>
