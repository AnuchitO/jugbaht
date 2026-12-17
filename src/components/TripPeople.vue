<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, Pencil, Plus } from '@lucide/vue';
import { colorAt, inkOn } from '../colors';
import { formatBaht } from '../domain/money';
import type { Member } from '../domain/types';
import { isPlaceholder } from '../store/trips';

/**
 * Who is on the trip, in one small row: faces, a plus to add someone, and a count. Everything else
 * (names, nicknames, how each stands, sending the link) is one tap away in the people list, so it is
 * not repeated here. When someone has no real name yet, the row says so and goes straight to them.
 */
const props = defineProps<{ members: Member[]; me?: string; spent: number }>();
const emit = defineEmits<{ person: [id: string]; add: []; open: [] }>();

const SHOWN = 5;
const faces = computed(() => props.members.slice(0, SHOWN));
const more = computed(() => Math.max(0, props.members.length - SHOWN));
const unnamed = computed(() => props.members.filter((m) => isPlaceholder(m.name)));
const names = computed(() => props.members.map((m) => (m.id === props.me ? `${m.name} (you)` : m.name)).join(', '));
function open() {
  if (unnamed.value[0]) emit('person', unnamed.value[0].id);
  else emit('open');
}
</script>

<template>
  <div class="people">
    <button type="button" class="open" :aria-label="unnamed.length ? `${unnamed.length} still need a name. Give them one` : `${members.length} people: ${names}. Open the list`" @click="open">
      <span class="stack" aria-hidden="true">
        <i v-for="(m, i) in faces" :key="m.id" :style="{ background: colorAt(m.slot ?? i), color: inkOn(colorAt(m.slot ?? i)), zIndex: SHOWN - i }">{{ [...m.name][0] }}</i>
        <i v-if="more" class="rest">+{{ more }}</i>
      </span>
      <span v-if="unnamed.length" class="label todo"><Pencil :size="13" aria-hidden="true" />{{ unnamed.length }} {{ unnamed.length === 1 ? 'needs' : 'need' }} a name</span>
      <span v-else class="label"><span class="count">{{ members.length }} {{ members.length === 1 ? 'person' : 'people' }}</span><span class="names">{{ names }}</span></span>
      <span v-if="spent" class="spent">{{ formatBaht(spent) }} spent</span>
      <ChevronRight :size="16" class="go" aria-hidden="true" />
    </button>
    <button type="button" class="plus" aria-label="Add a person" @click="emit('add')"><Plus :size="16" :stroke-width="2.5" aria-hidden="true" /></button>
  </div>
</template>

<style scoped>
.people { display: flex; align-items: center; gap: 2px; min-width: 0; }
.open { display: flex; flex: 1; align-items: center; gap: 10px; min-width: 0; min-height: 44px; padding: 0 4px; border: 0; background: none; color: var(--muted); font-size: 12.5px; text-align: left; cursor: pointer; }
.open:hover { color: var(--ink); }
.stack { display: flex; flex: none; padding-left: 8px; }
.stack i { display: grid; place-items: center; width: 28px; height: 28px; margin-left: -8px; border: 2px solid var(--paper); border-radius: 50%; font-style: normal; font-size: 12px; font-weight: 800; }
.stack .rest { background: var(--field); color: var(--ink); text-shadow: none; font-size: 10.5px; }
.label { display: flex; flex: 1; align-items: center; gap: 6px; min-width: 0; }
.label.todo { color: var(--ink); font-weight: 700; }
.names { display: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spent { flex: none; font-variant-numeric: tabular-nums; }
.go { flex: none; opacity: .6; }
.plus { display: grid; flex: none; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
.plus svg { box-sizing: content-box; padding: 6px; border: 1.3px dashed var(--line-strong); border-radius: 50%; }
.plus:hover { color: var(--ink); }
.plus:hover svg { border-color: var(--ink); }

/* A wide screen has room for the names themselves. */
@media (min-width: 801px) {
  .count { display: none; }
  .names { display: inline; }
}
</style>
