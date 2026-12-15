<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { RotateCcw } from '@lucide/vue';
import { amountProblem, formatBaht, parseAmount } from '../domain/money';
import { fill, rebalance, refit, type Values } from '../domain/rebalance';
import { weighted } from '../domain/settle';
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
/**
 * Percent is where an even split lives: everyone starts equal, and nothing is
 * stored as a percentage until someone is changed.
 */
const modes: { id: SplitMode; label: string }[] = [
  { id: 'percent', label: 'Percent' },
  { id: 'exact', label: 'Amounts' },
  { id: 'shares', label: 'Shares' },
];
type Mode = SplitMode;
const mode = ref<Mode>('percent');

/** The way this trip was last split, so the next expense starts the same way. */
const remember = `jugbaht:split:${props.tripId}`;
function preferred(): Mode {
  try {
    const saved = localStorage.getItem(remember);
    return modes.find((m) => m.id === saved)?.id ?? 'percent';
  } catch {
    return 'percent';
  }
}

/** Each person's satang, percent or shares in whole hundredths, for the uneven modes. */
const values = ref<Values>({});
/** People set by hand, oldest first. The rest absorb changes. */
const touched = ref<string[]>([]);
const amountInput = useTemplateRef<HTMLInputElement>('amountInput');
defineExpose({ focus: () => amountInput.value?.focus() });

const ids = () => props.members.map((m) => m.id);

/** What was typed in each split mode, so trying another mode loses nothing. */
let kept: Partial<Record<Mode, { values: Values; touched: string[] }>> = {};

/** A half-typed new expense survives a reload, a trip switch or editing another row. */
const DRAFT = `jugbaht:draft:${props.tripId}`;
const forgetDraft = () => { try { sessionStorage.removeItem(DRAFT); } catch { /* nothing kept */ } };
function restoreDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null');
    if (!d) return;
    title.value = d.title;
    amount.value = d.amount;
    if (ids().includes(d.paidBy)) paidBy.value = d.paidBy;
    mode.value = modes.some((m) => m.id === d.mode) ? d.mode : 'percent';
    split.value = d.split.filter((id: string) => ids().includes(id));
    values.value = d.values;
    touched.value = d.touched;
  } catch { /* start blank */ }
}

function reset() {
  const e = props.editing;
  title.value = e?.title ?? '';
  amount.value = e ? (e.amount % 100 ? (e.amount / 100).toFixed(2) : String(e.amount / 100)) : '';
  paidBy.value = e?.paidBy ?? props.me ?? (ids().includes(paidBy.value) ? paidBy.value : ids()[0] ?? '');
  split.value = e ? [...e.splitBetween] : ids();
  mode.value = e ? e.split?.mode ?? 'percent' : preferred();
  values.value = { ...e?.split?.values };
  // A saved split is all deliberate, so adjust it one person at a time.
  touched.value = e?.split ? [...e.splitBetween] : [];
  error.value = '';
  kept = {};
  if (!e) restoreDraft();
  balance();
}

// People can arrive from another tab or a sync, so keep what is already typed.
watch(() => ids().join(), (_, before) => {
  const known = before.split(',');
  // Newcomers join an equal split only: adding them to an uneven one would unbalance it.
  split.value = ids().filter((id) => split.value.includes(id) || (!uneven.value && !known.includes(id)));
  if (!ids().includes(paidBy.value)) paidBy.value = ids()[0] ?? '';
});
watch(() => props.editing?.id, (id) => { if (id) amountInput.value?.focus(); });
watch(() => props.me, (me) => { if (me && !props.editing) paidBy.value = me; });

const satang = computed(() => parseAmount(amount.value));
/** True once anyone's figure was set by hand. Until then every split is an even one. */
const uneven = computed(() => touched.value.length > 0 || mode.value === 'shares' && people.value.some((id) => (values.value[id] ?? 100) !== 100));
// Keep the trip's member order so leftover satang are assigned the same way every time.
const people = computed(() => ids().filter((id) => split.value.includes(id)));

const chosen = computed(() => props.members
  .map((m, i) => ({ id: m.id, name: m.name, color: colorAt(m.slot ?? i), included: split.value.includes(m.id) })));

function toggle(id: string) {
  error.value = '';
  gesture = undefined;
  split.value = split.value.includes(id) ? split.value.filter((i) => i !== id) : [...split.value, id];
}

/** What amounts and percentages have to add up to. */
const whole = computed(() => (mode.value === 'percent' ? 10_000 : satang.value ?? 0));

/** Fill in newcomers and re-balance after the total, the mode or the people change. */
function balance() {
  if (mode.value === 'shares') {
    for (const id of people.value) values.value[id] ??= 100;
  } else if (whole.value) {
    values.value = refit(values.value, people.value, whole.value, touched.value);
  }
}
watch(() => [people.value.join(), whole.value].join('|'), () => { gesture = undefined; balance(); });
watch(() => props.editing?.id, reset, { immediate: true });

function setMode(next: SplitMode) {
  if (next === mode.value) return;
  gesture = undefined;
  kept[mode.value] = { values: values.value, touched: touched.value };
  mode.value = next;
  values.value = { ...kept[next]?.values };
  touched.value = [...(kept[next]?.touched ?? [])];
  error.value = '';
  balance();
}

function evenOut() {
  gesture = undefined;
  values.value = {};
  touched.value = [];
  error.value = '';
  balance();
}

/**
 * Dragging and +/- balance the others by themselves, always from where the
 * gesture began, so dragging back puts everyone back. A typed number never
 * changes another typed one.
 */
let gesture: { id: string; values: Values; touched: string[]; at: number } | undefined;
function setValue(id: string, next: number, typed: boolean) {
  error.value = '';
  if (mode.value === 'shares') values.value = { ...values.value, [id]: next };
  else if (typed) {
    gesture = undefined;
    values.value = fill(values.value, people.value, whole.value, id, next, touched.value);
  } else {
    if (!gesture || gesture.id !== id) gesture = { id, values: { ...values.value }, touched: [...touched.value], at: 0 };
    values.value = rebalance(gesture.values, people.value, whole.value, id, next, gesture.touched);
  }
  touched.value = [...touched.value.filter((t) => t !== id), id];
}

const summed = computed(() => mode.value === 'exact' || mode.value === 'percent');
/** Above 0 is still to hand out; below 0 is too much. */
const left = computed(() => (summed.value && whole.value
  ? whole.value - people.value.reduce((sum, id) => sum + (values.value[id] ?? 0), 0) : 0));
/** People whose figure was filled in for them. */
const auto = computed(() => (summed.value && whole.value && touched.value.length
  ? people.value.filter((id) => !touched.value.includes(id)) : []));
const nameOf = (id: string) => props.members.find((m) => m.id === id)?.name ?? '';
const inUnit = (v: number) => (mode.value === 'percent' ? `${v / 100}%` : formatBaht(v));

/** Scale what everyone has so it adds up: the usual way to share service and VAT. */
function spread() {
  const weights = people.value.map((id) => values.value[id] ?? 0);
  if (!weights.some(Boolean)) return;
  values.value = Object.fromEntries(weighted(whole.value, people.value, weights));
  touched.value = [...people.value];
  error.value = '';
}

/** People left at zero are not part of the split. */
const paying = computed(() => people.value.filter((id) => (values.value[id] ?? 0) > 0));

// The expense being edited was changed in another tab: show that, do not overwrite it.
watch(() => props.editing && JSON.stringify(props.editing), (now, before) => {
  if (!now || !before || JSON.parse(now).id !== JSON.parse(before).id) return;
  reset();
  error.value = 'This was just changed somewhere else. Here is the new version.';
});

watch([title, amount, paidBy, split, mode, values, touched], () => {
  if (props.editing) return;
  if (!title.value && !amount.value) return forgetDraft();
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify({
      title: title.value, amount: amount.value, paidBy: paidBy.value, split: split.value,
      mode: mode.value, values: values.value, touched: touched.value,
    }));
  } catch { /* not kept */ }
}, { deep: true });

let added = 0;
function submit() {
  // The second tap of a double tap would find an empty form and complain.
  if (Date.now() - added < 600) return;
  if (!satang.value) error.value = amountProblem(amount.value);
  else if (!split.value.length) error.value = 'Pick at least one person to split between.';
  else if (!paying.value.length) error.value = 'Give at least one person more than zero.';
  else if (paying.value.length < people.value.length) {
    const none = people.value.filter((id) => !paying.value.includes(id)).map(nameOf).join(', ');
    const one = people.value.length - paying.value.length === 1;
    error.value = `${none} ${one ? 'is ticked but has' : 'are ticked but have'} 0. Give ${one ? 'them' : 'each'} an amount, or untick.`;
  }
  else if (left.value) error.value = left.value > 0 ? `${inUnit(left.value)} is not assigned yet.` : `The split is ${inUnit(-left.value)} over.`;
  else {
    emit('save', {
      title: title.value.trim() || 'Expense',
      amount: satang.value,
      paidBy: paidBy.value,
      splitBetween: paying.value,
      // Everyone given the same is just an equal split, and stays editable as one.
      split: !uneven.value || new Set(paying.value.map((id) => values.value[id])).size === 1
        ? undefined
        : { mode: mode.value, values: Object.fromEntries(paying.value.map((id) => [id, values.value[id]!])) },
    }, props.editing?.id);
    if (!props.editing) {
      try { localStorage.setItem(remember, mode.value); } catch { /* not remembered */ }
      forgetDraft();
      added = Date.now();
      reset();
    }
    // After an edit the parent closes it, and the change of `editing` resets the form.
    // Resetting here would save the old values as a new draft.
  }
}
</script>

<template>
  <form class="card form" novalidate @submit.prevent="submit">
    <h2>{{ editing ? 'Edit expense' : 'Add an expense' }}</h2>
    <p v-if="members.length < 2" class="muted">Add at least two people to this trip first.</p>
    <template v-else>
      <label>
        <span>Amount in baht</span>
        <input ref="amountInput" v-model="amount" class="field amount" inputmode="decimal" placeholder="0" @focus="($event.target as HTMLInputElement).select()" />
      </label>
      <label>
        <span>What for (optional)</span>
        <input v-model="title" class="field" maxlength="60" placeholder="Dinner, fuel, tickets" />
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
          <button v-if="touched.length" type="button" class="reset" @click="evenOut">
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
        <p v-else-if="!uneven" class="muted note">Shared evenly. {{ mode === 'percent' ? 'Move anyone’s percent to change that.' : mode === 'shares' ? 'Give someone more shares to change that.' : 'Type an amount to change that.' }}</p>
        <SplitEditor :mode="mode" :people="chosen" :values="values" :total="satang" :auto="auto" :even="!uneven" @set="setValue" @toggle="toggle" />
      </div>
      <div class="actions">
        <p v-if="left" class="left" role="status">
          <span><strong>{{ inUnit(Math.abs(left)) }}</strong> {{ left > 0 ? 'left to assign' : 'over' }}</span>
          <button type="button" class="btn" @click="spread">Spread in proportion</button>
        </p>
        <p v-else-if="auto.length === 1" class="muted note">{{ nameOf(auto[0]!) }} gets what is left: {{ inUnit(values[auto[0]!] ?? 0) }}</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="buttons">
          <button v-if="editing" type="button" class="btn" @click="emit('cancel')">Cancel</button>
          <button type="submit" class="btn btn--pop">{{ editing ? 'Save changes' : 'Add expense' }}</button>
        </div>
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
.modes { display: grid; grid-template-columns: repeat(3, 1fr); overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; }
.modes button { min-height: 34px; padding: 0 2px; border: 0; background: var(--field); font-size: 12px; }
.modes button + button { border-left: 1px solid var(--line-strong); }
.modes button:focus-visible { outline-offset: -4px; }
.modes button.is-on { background: var(--green); font-weight: 800; }
.note { padding-top: 6px; font-size: 11.5px; }
.actions { display: flex; flex-direction: column; gap: 6px; position: sticky; bottom: 0; padding: 8px 0; margin-bottom: -8px; background: var(--card); }
.choice span { min-height: 44px; }
.buttons { display: flex; gap: 8px; }
@media (pointer: coarse), (max-width: 800px) {
  .form .field { min-height: 44px; }
  .modes button { min-height: 44px; }
}
.buttons .btn--pop { flex: 1; }
.left { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.left .btn { min-height: 32px; font-size: 12px; }
.form :deep(li) { scroll-margin-bottom: 150px; }
</style>
