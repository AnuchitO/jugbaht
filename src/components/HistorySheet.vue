<script setup lang="ts">
import { computed } from 'vue';
import { changesBetween, fieldLabel, previousOf } from '../domain/history';
import type { Version } from '../domain/ops';
import Modal from './Modal.vue';

/** Who did what to one expense, newest first, with a way back to any earlier version. */
const props = defineProps<{ title: string; steps: Version[]; nameOf: (id: string) => string; mine: (v: Version) => boolean }>();
const emit = defineEmits<{ restore: [opId: string]; close: [] }>();

const KIND = { added: 'Added', edited: 'Edited', deleted: 'Deleted', restored: 'Brought back' } as const;
const current = computed(() => [...props.steps].reverse().find((v) => v.applied));
const rows = computed(() => [...props.steps].reverse().map((v) => ({
  v,
  who: props.mine(v) ? 'You' : v.by ? props.nameOf(v.by) : 'Someone',
  when: new Date(v.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
  changes: v.kind === 'edited' ? changesBetween(previousOf(props.steps, v)?.expense, v.expense, v.changed, props.nameOf) : [],
  replaced: v.replaced.map((r) => {
    const was = props.steps.find((x) => x.opId === r.opId);
    return `${fieldLabel(r.field).toLowerCase()} from ${was ? (props.mine(was) ? 'you' : was.by ? props.nameOf(was.by) : 'someone') : 'someone'}`;
  }),
})));
</script>

<template>
  <Modal :title="`History of ${title}`" @close="emit('close')">
    <ul>
      <li v-for="r in rows" :key="r.v.opId" :class="{ muted: !r.v.applied }">
        <p class="head"><b>{{ r.who }}</b> {{ KIND[r.v.kind].toLowerCase() }} it <span class="muted">{{ r.when }}</span></p>
        <p v-if="!r.v.applied" class="muted">This edit came after it was deleted, so it was not applied.</p>
        <p v-for="c in r.changes" :key="c.field" class="change">{{ c.label }}: “{{ c.from }}” → “{{ c.to }}”</p>
        <p v-if="r.replaced.length" class="muted">Replaced the {{ r.replaced.join(' and the ') }}, made at the same time.</p>
        <p v-if="r.v === current" class="muted">This is the version now.</p>
        <button v-else type="button" class="btn" @click="emit('restore', r.v.opId)">
          {{ r.v.kind === 'deleted' ? 'Bring it back as it was' : 'Use this version' }}
        </button>
      </li>
    </ul>
  </Modal>
</template>

<style scoped>
ul { margin: 0; padding: 2px; overflow: auto; list-style: none; }
li { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 0; }
li + li { border-top: 1px solid var(--line-strong); }
p { margin: 0; font-size: 13.5px; overflow-wrap: anywhere; }
.head { font-size: 14px; }
.change { font-weight: 600; }
.btn { margin-top: 4px; }
</style>
