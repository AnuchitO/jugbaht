<script setup lang="ts">
import { computed } from 'vue';
import { dayOf, daysAgo } from '../domain/day';
import { formatBaht } from '../domain/money';
import { expenseShares } from '../domain/settle';
import type { Expense, Member } from '../domain/types';

const props = defineProps<{ expenses: Expense[]; members: Member[]; me?: string; marks?: Map<string, 'changed' | 'replaced'> }>();
defineEmits<{ edit: [id: string] }>();

const names = computed(() => new Map(props.members.map((m) => [m.id, m.name])));
const nameOf = (id: string) => (id === props.me ? 'You' : names.value.get(id) ?? '?');

/** What this expense means for you: the amount you owe or get back, said once. */
function yours(e: Expense): { amount?: string; label: string; tone: 'owe' | 'back' | 'none' } | undefined {
  if (!props.me) return undefined;
  const share = expenseShares(e).get(props.me) ?? 0;
  if (e.paidBy === props.me) {
    const back = e.amount - share;
    return back > 0 ? { amount: formatBaht(back), label: 'you get', tone: 'back' } : { label: 'just yours', tone: 'none' };
  }
  return share > 0 ? { amount: formatBaht(share), label: 'you owe', tone: 'owe' } : { label: 'not in this one', tone: 'none' };
}

/** Only said when it is not the usual: everyone, evenly. */
function how(e: Expense) {
  if (e.split) return ' · uneven';
  const n = e.splitBetween.length;
  return n === props.members.length ? '' : ` · ${n} ${n === 1 ? 'person' : 'people'}`;
}

const day = (key: string) => {
  if (!key) return '';
  const days = daysAgo(key);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
};

/** Newest first, with a heading for each day. */
const groups = computed(() => {
  const out: { day: string; items: Expense[] }[] = [];
  // Newest day first; within a day, the latest entered first.
  const ordered = [...props.expenses].reverse().sort((a, b) => dayOf(b).localeCompare(dayOf(a)));
  for (const e of ordered) {
    const label = day(dayOf(e));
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
          <button type="button" class="open" :aria-label="`Edit ${e.title}, ${formatBaht(e.amount)}${marks?.get(e.id) === 'replaced' ? ', part of your edit was replaced' : marks?.get(e.id) ? ', changed by someone else' : ''}`" @click="$emit('edit', e.id)">
          <span class="main">
            <b class="what">{{ e.title }}<i v-if="marks?.get(e.id)" class="dot" :class="marks.get(e.id)" aria-hidden="true" /></b>
            <span class="sub">{{ nameOf(e.paidBy) }} paid {{ formatBaht(e.amount) }}{{ how(e) }}</span>
          </span>
          <span v-if="yours(e)" class="side" :class="yours(e)!.tone">
            <strong v-if="yours(e)!.amount">{{ yours(e)!.amount }}</strong>
            <small>{{ yours(e)!.label }}</small>
          </span>
          <span v-else class="side"><strong>{{ formatBaht(e.amount) }}</strong></span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.empty { padding: 48px 24px; text-align: center; }
.list { padding: 0 0 8px; }
.day { margin: 14px 4px 6px; font-size: 12px; font-weight: 700; color: var(--muted); }
ul { margin: 0; padding: 0; list-style: none; border: 1px solid var(--rule); border-radius: 12px; background: var(--card); overflow: hidden; }
li + li { border-top: 1px solid var(--line); }
.open { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 62px; padding: 10px 14px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background-color .12s; }
.open:hover, .open:active { background: var(--field); }
.open:focus-visible { outline: 2px solid var(--ink); outline-offset: -3px; }
.main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.what { font-size: 15px; font-weight: 700; overflow-wrap: anywhere; }
.sub { font-size: 12px; color: var(--muted); }
/* A small dot, only when someone else changed this since you looked. Green: changed. Amber: part of your edit was replaced. */
.dot { display: inline-block; width: 8px; height: 8px; margin-left: 8px; border-radius: 50%; background: var(--edge-pop, #4caf50); vertical-align: middle; }
.dot.replaced { background: #e8a33a; }
.side { display: flex; flex: none; flex-direction: column; align-items: flex-end; line-height: 1.25; font-variant-numeric: tabular-nums; }
.side strong { font-size: 16px; font-weight: 800; }
.side small { font-size: 11px; font-weight: 600; color: var(--muted); }
.side.owe strong { color: var(--bad); }
.side.back strong { color: var(--green-ink); }
.side.none small { font-weight: 500; }
</style>
