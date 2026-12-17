<script setup lang="ts">
import { computed } from 'vue';
import { changesBetween, fieldLabel, partText, previousOf } from '../domain/history';
import type { Field, Version } from '../domain/ops';

/**
 * Said once, inside the edit form, when someone else changed this expense or replaced part
 * of your own edit. Nothing here appears on the list itself.
 */
const props = defineProps<{
  steps: Version[];
  fresh: Version[];
  lost: { field: Field; by: Version; was: Version }[];
  nameOf: (id: string) => string;
}>();
const emit = defineEmits<{ take: [opId: string, field: Field] }>();

const who = (v: Version) => (v.by ? props.nameOf(v.by) : 'Someone');
const edits = computed(() => props.fresh.filter((v) => v.kind === 'edited').map((v) => ({
  v,
  changes: changesBetween(previousOf(props.steps, v)?.expense, v.expense, v.changed, props.nameOf),
})).filter((x) => x.changes.length));
</script>

<template>
  <aside v-if="lost.length || edits.length" class="notice" aria-label="Changes from others">
    <p v-for="l in lost" :key="`${l.by.opId}-${l.field}`">
      <b>{{ who(l.by) }}</b> changed the {{ fieldLabel(l.field).toLowerCase() }} at the same time, so yours
      (“{{ partText(l.was.expense, l.field, nameOf) }}”) was replaced.
      <button type="button" class="take" @click="emit('take', l.was.opId, l.field)">Restore mine</button>
    </p>
    <p v-for="e in edits" :key="e.v.opId">
      <b>{{ who(e.v) }}</b> changed
      <span v-for="(c, i) in e.changes" :key="c.field">{{ i ? ' and ' : '' }}{{ c.label.toLowerCase() }} (“{{ c.from }}” → “{{ c.to }}”)</span>.
    </p>
  </aside>
</template>

<style scoped>
.notice { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--line-strong); border-left: 4px solid var(--edge-pop, #d8a23a); border-radius: 10px; background: var(--field); font-size: 13px; }
p { margin: 0; overflow-wrap: anywhere; }
.take { margin-left: 4px; padding: 2px 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
