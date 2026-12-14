<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue';
import { Check } from '@lucide/vue';
import { formatBaht } from '../domain/money';
import type { Payment, Repayment } from '../domain/types';

const props = defineProps<{
  paid: Repayment[];
  pending: Payment[];
  selected: number;
  nameOf: (id: string) => string;
}>();
defineEmits<{ select: [index: number]; undo: [id: string] }>();

const list = useTemplateRef<HTMLElement>('list');
watch(() => props.selected, async () => {
  await nextTick();
  const el = list.value?.querySelector<HTMLElement>('[aria-current="step"]');
  if (el) list.value!.scrollTo({ left: el.offsetLeft - list.value!.clientWidth / 2 + el.offsetWidth / 2 });
});
</script>

<template>
  <section class="card timeline" aria-labelledby="timeline-title">
    <header>
      <h2 id="timeline-title">Payments</h2>
      <p class="muted">{{ paid.length }} of {{ paid.length + pending.length }} paid</p>
    </header>
    <ol ref="list">
      <li v-for="r in paid" :key="r.id" class="is-paid">
        <button type="button" title="Undo this payment" :aria-label="`Undo: ${nameOf(r.from)} paid ${nameOf(r.to)} ${formatBaht(r.amount)}`" @click="$emit('undo', r.id)">
          <span class="node"><Check :size="14" :stroke-width="3" aria-hidden="true" /></span>
          <span class="who">{{ nameOf(r.from) }} → {{ nameOf(r.to) }}</span>
          <span class="sum">{{ formatBaht(r.amount) }} paid</span>
        </button>
      </li>
      <li v-for="(p, i) in pending" :key="p.from + p.to">
        <button type="button" :aria-current="i === selected ? 'step' : undefined" @click="$emit('select', i)">
          <span class="node">{{ paid.length + i + 1 }}</span>
          <span class="who">{{ nameOf(p.from) }} → {{ nameOf(p.to) }}</span>
          <span class="sum">{{ formatBaht(p.amount) }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.timeline { padding: 10px 14px 8px; min-width: 0; }
header { display: flex; justify-content: space-between; gap: 12px; }
h2 { font-size: 13px; }
header p { font-size: 11px; }
ol { display: flex; overflow-x: auto; position: relative; padding-top: 6px; }
li { flex: 1 0 118px; position: relative; }
li:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 17px;
  left: calc(50% + 15px);
  width: calc(100% - 30px);
  border-top: 1.5px solid var(--line-strong);
}
button { display: flex; flex-direction: column; align-items: center; width: 100%; padding: 4px; border: 0; background: none; border-radius: 8px; }
.node { display: grid; place-items: center; width: 27px; height: 27px; border: 1.3px solid var(--ink-2); border-radius: 50%; background: var(--field); font-weight: 700; }
.who { margin-top: 3px; font-size: 11px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sum { font-size: 11px; color: var(--muted); }
[aria-current] .node { background: var(--green); border: 1.5px solid var(--ink); box-shadow: var(--pop-shadow); }
[aria-current] .who { font-weight: 800; }
.is-paid .node { background: var(--green-2); }
.is-paid .who { color: var(--muted); }
</style>
