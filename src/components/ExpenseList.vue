<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight } from '@lucide/vue';
import { colorAt } from '../colors';
import { formatBaht } from '../domain/money';
import { expenseShares } from '../domain/settle';
import type { Expense, Member } from '../domain/types';

const props = defineProps<{ expenses: Expense[]; members: Member[]; me?: string }>();
defineEmits<{ edit: [id: string] }>();

const index = computed(() => new Map(props.members.map((m, i) => [m.id, { name: m.name, color: colorAt(m.slot ?? i) }])));
const nameOf = (id: string) => (id === props.me ? 'You' : index.value.get(id)?.name ?? '?');
const colorOf = (id: string) => index.value.get(id)?.color ?? 'var(--line-strong)';
const letter = (id: string) => [...(index.value.get(id)?.name ?? '?')][0];

/** What this expense means for you: what you owe, or what you get back. */
function yours(e: Expense): { text: string; tone: 'owe' | 'back' | 'none' } | undefined {
  if (!props.me) return undefined;
  const share = expenseShares(e).get(props.me) ?? 0;
  if (e.paidBy === props.me) {
    const back = e.amount - share;
    return back > 0 ? { text: `You get back ${formatBaht(back)}`, tone: 'back' } : { text: 'Just yours', tone: 'none' };
  }
  return share > 0 ? { text: `You owe ${formatBaht(share)}`, tone: 'owe' } : { text: 'Not in this one', tone: 'none' };
}

function how(e: Expense) {
  const n = e.splitBetween.length;
  if (n === props.members.length && !e.split) return 'Everyone, evenly';
  return `${e.split ? 'Uneven' : 'Even'}, ${n} ${n === 1 ? 'person' : 'people'}`;
}

const day = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
};

/** Newest first, with a heading for each day. */
const groups = computed(() => {
  const out: { day: string; items: Expense[] }[] = [];
  for (const e of [...props.expenses].reverse()) {
    const label = day(e.createdAt);
    const last = out.at(-1);
    if (last && last.day === label) last.items.push(e);
    else out.push({ day: label, items: [e] });
  }
  return out;
});
</script>

<template>
  <p v-if="!expenses.length" class="empty muted">No expenses yet. Add the first one to see who owes what.</p>
  <div v-else class="list">
    <section v-for="g in groups" :key="g.day">
      <h3 v-if="g.day" class="day">{{ g.day }}</h3>
      <ul>
        <li v-for="e in g.items" :key="e.id">
          <button type="button" class="open" :aria-label="`Edit ${e.title}, ${formatBaht(e.amount)}`" @click="$emit('edit', e.id)">
          <span class="payer" :style="{ background: colorOf(e.paidBy) }" aria-hidden="true">{{ letter(e.paidBy) }}</span>
          <div class="main">
            <div class="line">
              <h4>{{ e.title }}</h4>
              <strong>{{ formatBaht(e.amount) }}</strong>
            </div>
            <p class="meta muted">{{ nameOf(e.paidBy) }} paid · {{ how(e) }}</p>
            <div class="line">
              <span class="mine" :class="yours(e)?.tone">{{ yours(e)?.text }}</span>
              <ChevronRight class="go" :size="16" aria-hidden="true" />
            </div>
          </div>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.empty { padding: 48px 24px; text-align: center; }
.list { padding: 0 12px 8px; }
.day { margin: 14px 4px 4px; font-size: 12px; font-weight: 700; color: var(--muted); }
ul { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
li { border: 1.3px solid var(--line-strong); border-radius: 10px; background: var(--field); transition: border-color .12s, box-shadow .12s; }
li:hover { border-color: var(--ink); }
li:active { box-shadow: inset 0 0 0 1px var(--ink); }
.open { display: flex; gap: 10px; width: 100%; min-height: 64px; padding: 10px 12px; border: 0; border-radius: 9px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.open:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.go { flex: none; color: var(--muted); }
.payer { flex: none; display: grid; place-items: center; width: 32px; height: 32px; margin-top: 1px; border-radius: 50%; color: #fff; font-size: 14px; font-weight: 800; text-shadow: 0 1px 1px rgba(0,0,0,.35); }
.main { flex: 1; min-width: 0; }
.line { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h4 { min-width: 0; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
strong { flex: none; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
.meta { margin: 1px 0 2px; font-size: 12px; }
.mine { font-size: 12.5px; font-weight: 700; }
.mine.owe { color: var(--bad); }
.mine.back { color: var(--green-ink); }
.mine.none { font-weight: 500; color: var(--muted); }
</style>
