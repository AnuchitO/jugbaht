<script setup lang="ts">
import { computed } from 'vue';
import { colorAt } from '../colors';
import { dayOf, daysAgo } from '../domain/day';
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
    return back > 0 ? { text: `you get ${formatBaht(back)}`, tone: 'back' } : { text: 'just yours', tone: 'none' };
  }
  return share > 0 ? { text: `you owe ${formatBaht(share)}`, tone: 'owe' } : { text: 'not in this one', tone: 'none' };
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
          <button type="button" class="open" :aria-label="`Edit ${e.title}, ${formatBaht(e.amount)}`" @click="$emit('edit', e.id)">
          <span class="payer" :style="{ background: colorOf(e.paidBy) }" aria-hidden="true">{{ letter(e.paidBy) }}</span>
          <span class="main">
            <span class="line">
              <b class="what">{{ e.title }}</b>
              <strong>{{ formatBaht(e.amount) }}</strong>
            </span>
            <span class="line sub">
              <span class="muted">{{ nameOf(e.paidBy) }} paid{{ how(e) }}</span>
              <span class="mine" :class="yours(e)?.tone">{{ yours(e)?.text }}</span>
            </span>
          </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.empty { padding: 48px 24px; text-align: center; }
.list { padding: 0 8px 8px; }
.day { margin: 10px 4px 5px; font-size: 12px; font-weight: 700; color: var(--muted); }
ul { margin: 0; padding: 0; list-style: none; border: 1.3px solid var(--line-strong); border-radius: 10px; background: var(--field); overflow: hidden; }
li + li { border-top: 1px solid var(--line); }
.open { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; padding: 9px 11px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background-color .12s; }
.open:hover, .open:active { background: var(--paper-2); }
.open:focus-visible { outline: 2px solid var(--ink); outline-offset: -3px; }
.payer { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: #fff; font-size: 14px; font-weight: 800; text-shadow: 0 1px 1px rgba(0,0,0,.35); }
.main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.line { display: flex; align-items: baseline; justify-content: space-between; gap: 2px 8px; }
.sub { flex-wrap: wrap; font-size: 12px; }
.what { min-width: 0; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
strong { flex: none; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
.mine { margin-left: auto; font-weight: 700; font-variant-numeric: tabular-nums; }
.mine.owe { color: var(--bad); }
.mine.back { color: var(--green-ink); }
.mine.none { font-weight: 500; color: var(--muted); }
</style>
