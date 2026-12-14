<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { RotateCcw } from '@lucide/vue';
import { formatBaht, parseAmount } from '../domain/money';
import { fit, rebalance, type Values } from '../domain/rebalance';
import type { Expense, Member, SplitMode } from '../domain/types';
import { colorAt } from '../colors';
import SplitEditor from './SplitEditor.vue';

const props = defineProps<{ tripId: string; members: Member[]; me?: string; editing?: Expense }>();
const emit = defineEmits<{ save: [input: Omit<Expense, 'id' | 'createdAt'>, id?: string]; cancel: [] }>();

const title = ref('');
const amount = ref('');
const paidBy = ref('');
const split = ref<string[]>([]);
const error = ref('');
const modes: { id: SplitMode | 'equal'; label: string }[] = [
  { id: 'equal', label: 'Equally' },
  { id: 'exact', label: 'Amounts' },
  { id: 'percent', label: 'Percent' },
  { id: 'shares', label: 'Shares' },
];
type Mode = SplitMode | 'equal';
const mode = ref<Mode>('equal');

/** The way this trip was last split, so the next expense starts the same way. */
const remember = `jugbaht:split:${props.tripId}`;
function preferred(): Mode {
  try {
    const saved = localStorage.getItem(remember);
    return modes.find((m) => m.id === saved)?.id ?? 'equal';
  } catch {
    return 'equal';
  }
}

/** Each person's satang, percent or shares in whole hundredths, for the uneven modes. */
const values = ref<Values>({});
/** People set by hand, oldest first. The rest absorb changes. */
const touched = ref<string[]>([]);
const titleInput = useTemplateRef<HTMLInputElement>('titleInput');

const ids = () => props.members.map((m) => m.id);

function reset() {
  const e = props.editing;
  title.value = e?.title ?? '';
  amount.value = e ? String(e.amount / 100) : '';
  paidBy.value = e?.paidBy ?? props.me ?? (ids().includes(paidBy.value) ? paidBy.value : ids()[0] ?? '');
  split.value = e ? [...e.splitBetween] : ids();
  mode.value = e ? e.split?.mode ?? 'equal' : preferred();
  values.value = { ...e?.split?.values };
  // A saved split is all deliberate, so adjust it one person at a time.
  touched.value = e?.split ? [...e.splitBetween] : [];
  error.value = '';
  balance();
}

// People can arrive from another tab or a sync, so keep what is already typed.
watch(() => ids().join(), (_, before) => {
  const known = before.split(',');
  // Newcomers join an equal split only: adding them to an uneven one would unbalance it.
  split.value = ids().filter((id) => split.value.includes(id) || (mode.value === 'equal' && !known.includes(id)));
  if (!ids().includes(paidBy.value)) paidBy.value = ids()[0] ?? '';
});
watch(() => props.editing?.id, (id) => { if (id) titleInput.value?.focus(); });
watch(() => props.me, (me) => { if (me && !props.editing) paidBy.value = me; });

const satang = computed(() => parseAmount(amount.value));
// Keep the trip's member order so leftover satang are assigned the same way every time.
const people = computed(() => ids().filter((id) => split.value.includes(id)));

const chosen = computed(() => props.members
  .map((m, i) => ({ id: m.id, name: m.name, color: colorAt(m.slot ?? i), included: split.value.includes(m.id) })));

function toggle(id: string) {
  error.value = '';
  split.value = split.value.includes(id) ? split.value.filter((i) => i !== id) : [...split.value, id];
}

/** What amounts and percentages have to add up to. */
const whole = computed(() => (mode.value === 'percent' ? 10_000 : satang.value ?? 0));

/** Fill in newcomers and re-balance after the total, the mode or the people change. */
function balance() {
  if (mode.value === 'shares') {
    for (const id of people.value) values.value[id] ??= 100;
  } else if (mode.value !== 'equal' && whole.value) {
    values.value = fit(values.value, people.value, whole.value, touched.value);
  }
}
watch(() => [people.value.join(), whole.value].join('|'), balance);
watch(() => props.editing?.id, reset, { immediate: true });

function setMode(next: SplitMode | 'equal') {
  if (next === mode.value) return;
  mode.value = next;
  evenOut();
}

function evenOut() {
  values.value = {};
  touched.value = [];
  error.value = '';
  balance();
}

function setValue(id: string, next: number) {
  error.value = '';
  values.value = mode.value === 'shares'
    ? { ...values.value, [id]: next }
    : rebalance(values.value, people.value, whole.value, id, next, touched.value);
  touched.value = [...touched.value.filter((t) => t !== id), id];
}

/** People left at zero are not part of the split. */
const paying = computed(() => people.value.filter((id) => mode.value === 'equal' || (values.value[id] ?? 0) > 0));

function submit() {
  if (!title.value.trim()) error.value = 'Say what the money was for.';
  else if (!satang.value) error.value = 'Enter an amount above 0, with up to 2 decimals.';
  else if (!split.value.length) error.value = 'Pick at least one person to split between.';
  else if (!paying.value.length) error.value = 'Give at least one person more than zero.';
  else {
    emit('save', {
      title: title.value.trim(),
      amount: satang.value,
      paidBy: paidBy.value,
      splitBetween: paying.value,
      split: mode.value === 'equal'
        ? undefined
        : { mode: mode.value, values: Object.fromEntries(paying.value.map((id) => [id, values.value[id]!])) },
    }, props.editing?.id);
    if (!props.editing) {
      try { localStorage.setItem(remember, mode.value); } catch { /* not remembered */ }
    }
    reset();
  }
}
</script>

<template>
  <form class="card form" novalidate @submit.prevent="submit">
    <h2>{{ editing ? 'Edit expense' : 'Add an expense' }}</h2>
    <p v-if="members.length < 2" class="muted">Add at least two people to this trip first.</p>
    <template v-else>
      <label>
        <span>What for</span>
        <input ref="titleInput" v-model="title" class="field" maxlength="60" placeholder="Dinner, fuel, tickets" />
      </label>
      <label>
        <span>Amount in baht</span>
        <input v-model="amount" class="field amount" inputmode="decimal" placeholder="0" />
      </label>
      <fieldset>
        <legend>Paid by</legend>
        <label v-for="(m, i) in members" :key="m.id" class="choice">
          <input v-model="paidBy" type="radio" name="paidBy" :value="m.id" />
          <span><i :style="{ background: colorAt(m.slot ?? i) }" />{{ m.name }}<small v-if="m.id === me">(you)</small></span>
        </label>
      </fieldset>
      <div class="how" role="group" aria-labelledby="split-title">
        <div class="how-head">
          <span id="split-title">Split</span>
          <button v-if="mode !== 'equal' && touched.length" type="button" class="reset" @click="evenOut">
            <RotateCcw :size="12" aria-hidden="true" />Make even
          </button>
        </div>
        <div class="modes">
          <button
            v-for="m in modes" :key="m.id" type="button" :class="{ 'is-on': mode === m.id }"
            :aria-pressed="mode === m.id" @click="setMode(m.id)"
          >{{ m.label }}</button>
        </div>
        <p v-if="mode === 'exact' && !satang" class="muted note">Enter the total first.</p>
        <SplitEditor :mode="mode" :people="chosen" :values="values" :total="satang" @set="setValue" @toggle="toggle" />
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button v-if="editing" type="button" class="btn" @click="emit('cancel')">Cancel</button>
        <button type="submit" class="btn btn--pop">{{ editing ? 'Save changes' : 'Add expense' }}</button>
      </div>
    </template>
  </form>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
h2 { font-size: 17px; font-weight: 800; }
label > span, legend { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.amount { font-size: 17px; font-weight: 800; font-variant-numeric: tabular-nums; }
fieldset { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; border: 0; }
.choice { position: relative; }
.choice input { position: absolute; opacity: 0; pointer-events: none; }
.choice span { display: inline-flex; align-items: center; gap: 6px; margin: 0; min-height: 32px; padding: 0 11px; border: 1.3px solid var(--line-strong); border-radius: 8px; background: var(--field); cursor: pointer; font-weight: 500; }
.choice i { width: 9px; height: 9px; border-radius: 50%; }
.choice input:checked + span { border-color: var(--ink); background: var(--green); box-shadow: var(--pop-shadow); font-weight: 700; }
.choice input:focus-visible + span { outline: 2px solid var(--ink); outline-offset: 2px; }
.how-head { display: flex; align-items: center; justify-content: space-between; min-height: 22px; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.reset { display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px; border: 0; background: none; font-size: 11.5px; font-weight: 700; text-decoration: underline; }
.modes { display: grid; grid-template-columns: repeat(4, 1fr); overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; }
.modes button { min-height: 34px; padding: 0 2px; border: 0; background: var(--field); font-size: 12px; }
.modes button + button { border-left: 1px solid var(--line-strong); }
.modes button.is-on { background: var(--green); font-weight: 800; }
.note { padding-top: 6px; font-size: 11.5px; }
.actions { display: flex; gap: 8px; }
.actions .btn--pop { flex: 1; }
</style>
