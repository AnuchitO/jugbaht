<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { colorAt, inkOn } from '../colors';
import { dayOf, daysAgo } from '../domain/day';
import { formatBaht } from '../domain/money';
import { expenseShares } from '../domain/settle';
import type { Expense, Member } from '../domain/types';

const props = defineProps<{ expenses: Expense[]; members: Member[]; me?: string; marks?: Map<string, 'changed' | 'replaced'> }>();
defineEmits<{ edit: [id: string] }>();

/** Two ways to read the same list: what each one means for you, or what was spent and who shared it. */
const KEY = 'jugbaht.listView';
const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const view = ref<'yours' | 'all'>(stored === 'all' ? 'all' : 'yours');
watch(view, (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode: it just will not be remembered */ } });
const showAll = computed(() => view.value === 'all' || !props.me);

/** Everyone who shares this expense, the payer first, for the little stack of faces. */
const SHOWN = 4;
function sharing(e: Expense) {
  const ids = [...expenseShares(e)].filter(([, owed]) => owed > 0).map(([id]) => id);
  const rest = ids.filter((id) => id !== e.paidBy);
  const order = [e.paidBy, ...rest];
  return order.map((id) => {
    const at = props.members.findIndex((m) => m.id === id);
    const color = colorAt(props.members[at]?.slot ?? Math.max(at, 0));
    return { id, color, ink: inkOn(color), initial: [...(props.members[at]?.name ?? '?')][0] ?? '?', payer: id === e.paidBy };
  });
}
const faces = (e: Expense) => sharing(e).slice(0, SHOWN);
const extra = (e: Expense) => Math.max(0, sharing(e).length - SHOWN);
const sharingNames = (e: Expense) => sharing(e).map((f) => nameOf(f.id)).join(', ');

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
    <div v-if="me" class="views" role="group" aria-label="What the list shows">
      <button type="button" :aria-pressed="view === 'yours'" :class="{ on: view === 'yours' }" @click="view = 'yours'">Yours</button>
      <button type="button" :aria-pressed="view === 'all'" :class="{ on: view === 'all' }" @click="view = 'all'">All spending</button>
    </div>
    <section v-for="g in groups" :key="g.day">
      <h3 v-if="g.day" class="day">{{ g.day }}</h3>
      <ul>
        <li v-for="e in g.items" :key="e.id">
          <button type="button" class="open" :aria-label="`Edit ${e.title}, ${formatBaht(e.amount)}${marks?.get(e.id) === 'replaced' ? ', part of your edit was replaced' : marks?.get(e.id) ? ', changed by someone else' : ''}`" @click="$emit('edit', e.id)">
          <span class="main">
            <b class="what">{{ e.title }}<i v-if="marks?.get(e.id)" class="dot" :class="marks.get(e.id)" aria-hidden="true" /></b>
            <span class="sub">{{ nameOf(e.paidBy) }} paid {{ formatBaht(e.amount) }}{{ how(e) }}</span>
          </span>
          <span v-if="showAll" class="side all">
            <strong>{{ formatBaht(e.amount) }}</strong>
            <span class="faces" :title="sharingNames(e)" role="img" :aria-label="`Shared by ${sharingNames(e)}`">
              <i v-for="(f, i) in faces(e)" :key="f.id" :class="{ payer: f.payer }" :style="{ background: f.color, color: f.ink, zIndex: SHOWN - i }">{{ f.initial }}</i>
              <i v-if="extra(e)" class="rest">+{{ extra(e) }}</i>
            </span>
          </span>
          <span v-else-if="yours(e)" class="side" :class="yours(e)!.tone">
            <strong v-if="yours(e)!.amount">{{ yours(e)!.amount }}</strong>
            <small>{{ yours(e)!.label }}</small>
          </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
/* The switch sits above the list, right-aligned, quiet until used. */
.views { display: flex; justify-content: flex-end; gap: 2px; margin: 4px 0 0; }
.views button { min-height: 36px; padding: 0 12px; border: 1.3px solid transparent; border-radius: 999px; background: none; color: var(--muted); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
.views button.on { border-color: var(--line-strong); background: var(--field); color: var(--ink); }
.views button:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
.faces { display: flex; padding-left: 6px; margin-top: 3px; }
.faces i { display: grid; place-items: center; width: 20px; height: 20px; margin-left: -6px; border: 2px solid var(--card); border-radius: 50%; font-style: normal; font-size: 9.5px; font-weight: 800; }
/* Whoever paid has a ring, so you can see who is owed. */
.faces i.payer { box-shadow: 0 0 0 1.5px var(--ink); }
.faces .rest { background: var(--field); color: var(--ink); font-size: 8.5px; }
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
