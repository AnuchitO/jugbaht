<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, Folder, FolderOpen, Plus } from '@lucide/vue';
import { colorAt } from '../colors';
import { formatBaht } from '../domain/money';
import { balances } from '../domain/settle';
import type { Store } from '../store/trips';
import { BUILT_AT, VERSION_TEXT } from '../version';

/** Your trips, each saying where you stand. The home screen on a phone. */
const props = defineProps<{ store: Store }>();
const emit = defineEmits<{ picked: []; create: [] }>();

const rows = computed(() => props.store.state.trips.map((trip, i) => {
  const me = trip.members.find((m) => m.id === props.store.state.me[trip.id]);
  const net = me ? balances(trip).get(me.id) ?? 0 : 0;
  const people = `${trip.members.length} ${trip.members.length === 1 ? 'person' : 'people'}`;
  const text = !me ? people
    : net > 0 ? `you get ${formatBaht(net)}` : net < 0 ? `you owe ${formatBaht(-net)}` : 'all square';
  return { id: trip.id, name: trip.name, color: colorAt(i + 1), text, tone: net > 0 ? 'gets' : net < 0 ? 'owes' : '' };
}));

function pick(id: string) {
  props.store.select(id);
  emit('picked');
}
</script>

<template>
  <nav class="side" aria-label="Trips">
    <h2><Folder :size="17" fill="currentColor" aria-hidden="true" />Your trips</h2>

    <p class="muted">Split trip costs and see who pays whom.</p>
    <p v-if="!rows.length" class="muted">No trips yet. Start one below.</p>
    <ul v-else>
      <li v-for="r in rows" :key="r.id">
        <button type="button" class="trip" :class="{ 'is-on': r.id === store.state.activeId }" @click="pick(r.id)">
          <component :is="r.id === store.state.activeId ? FolderOpen : Folder" :size="20" :color="r.color" :fill="r.color" aria-hidden="true" />
          <span class="text">
            <strong>{{ r.name }}</strong>
            <small :class="r.tone">{{ r.text }}</small>
          </span>
          <ChevronRight :size="15" class="muted" aria-hidden="true" />
        </button>
      </li>
    </ul>

    <button type="button" class="btn btn--pop new" @click="emit('create')"><Plus :size="16" aria-hidden="true" />New trip</button>
    <p class="version" :title="`Built ${new Date(BUILT_AT).toLocaleString()}`">JugBaht {{ VERSION_TEXT }}</p>
  </nav>
</template>

<style scoped>
.side { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; padding: 16px 12px 14px 14px; }
h2 { display: flex; align-items: center; gap: 9px; font-size: 15px; }
ul { flex: 1; min-height: 0; overflow: auto; padding: 2px; }
li + li { margin-top: 6px; }
.trip { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 54px; padding: 8px 10px; border: 1.3px solid var(--line); border-radius: 10px; background: var(--card); text-align: left; }
.trip.is-on { border-color: var(--edge-pop); box-shadow: var(--pop-shadow); }
.trip svg { flex: none; }
.text { display: flex; flex: 1; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
small { color: var(--muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
small.gets { color: var(--green-ink); font-weight: 700; }
small.owes { color: var(--ink); font-weight: 700; }
.new { flex: none; min-height: 44px; margin-top: auto; }
.version { flex: none; margin: 0; text-align: center; color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
</style>
