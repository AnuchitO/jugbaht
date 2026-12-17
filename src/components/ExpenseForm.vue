<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { RotateCcw, Trash2 } from '@lucide/vue';
import { amountProblem, formatBaht, parseAmount } from '../domain/money';
import { adjust, fill, refit, slide, type Values } from '../domain/rebalance';
import { expenseShares, weighted } from '../domain/settle';
import { MAX_SHARES } from '../domain/ops';
import type { Expense, Member, SplitMode } from '../domain/types';
import { colorAt } from '../colors';
import { dayOf, localDay } from '../domain/day';
import { forTime, suggestNames } from '../domain/suggest';
import { History } from '@lucide/vue';
import ChangeNotice from './ChangeNotice.vue';
import SplitEditor from './SplitEditor.vue';
import type { Field, Version } from '../domain/ops';

const props = defineProps<{
  tripId: string; members: Member[]; me?: string; editing?: Expense; past?: { title: string; at: string }[];
  /** What others did to this expense, and how many steps its history has. */
  steps?: Version[]; news?: { fresh: Version[]; lost: { field: Field; by: Version; was: Version }[] };
}>();
const emit = defineEmits<{ save: [input: Omit<Expense, 'id' | 'createdAt'>, id?: string]; cancel: []; remove: [id: string]; history: []; take: [opId: string, field: Field] }>();

const title = ref('');
const amount = ref('');
/** The day it was spent: today unless someone says otherwise. */
const on = ref(localDay(new Date()));
const today = ref(localDay(new Date()));
const yesterday = computed(() => { const d = new Date(`${today.value}T12:00`); d.setDate(d.getDate() - 1); return localDay(d); });
const paidBy = ref('');
const split = ref<string[]>([]);
const error = ref('');
/**
 * Amounts is where an even split lives: everyone starts equal, with each share
 * also shown as a percent, and nothing is stored as uneven until someone is
 * changed. Older percent splits open here as amounts.
 */
const modes: { id: SplitMode; label: string }[] = [
  { id: 'exact', label: 'Amounts' },
  { id: 'shares', label: 'Shares' },
];
type Mode = SplitMode;
const mode = ref<Mode>('exact');

/** The way this trip was last split, so the next expense starts the same way. */
const remember = `jugbaht:split:${props.tripId}`;
function preferred(): Mode {
  try {
    const saved = localStorage.getItem(remember);
    return modes.find((m) => m.id === saved)?.id ?? 'exact';
  } catch {
    return 'exact';
  }
}

/** Each person's satang, percent or shares in whole hundredths, for the uneven modes. */
const values = ref<Values>({});
/** People set by hand, oldest first. The rest absorb changes. */
const touched = ref<string[]>([]);
/** What one even share is worth in the portions, so steps stay in proportion once exact amounts are typed. */
const unit = ref(100);
/** Most expenses are split evenly, so the controls for anything else stay away until asked for. */
const custom = ref(false);
const amountInput = useTemplateRef<HTMLInputElement>('amountInput');
const titleInput = useTemplateRef<HTMLInputElement>('titleInput');
const howBox = useTemplateRef<HTMLElement>('howBox');

/** Read again each time naming starts, since the app can stay open from breakfast to dinner. */
const clock = ref(new Date());
const pastNames = computed(() => (props.past ?? []).map((e) => e.title));
/** True while the name is only our guess, so every suggestion stays on offer. */
const guessed = ref(false);
const suggestions = computed(() => suggestNames(clock.value, pastNames.value, guessed.value ? '' : title.value));
function startNaming() {
  clock.value = new Date();
  naming.value = true;
}

const naming = ref(false);
/** From the amount, straight to naming it. */
async function toTitle() {
  // The likeliest name goes in already selected: Next accepts it, typing replaces it.
  if (!props.editing && !title.value.trim()) {
    title.value = forTime(new Date())[0]!;
    guessed.value = true;
  }
  titleInput.value?.focus();
  await nextTick();
  titleInput.value?.select();
}
/** From naming it, straight down to who shares it, with the keyboard out of the way. */
function toSplit() {
  // Whichever box has the keyboard open (the name, or the amount when a suggestion was tapped first) lets go of it.
  titleInput.value?.blur();
  amountInput.value?.blur();
  (document.activeElement as HTMLElement | null)?.blur?.();
  howBox.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
/** Once a name is chosen the suggestions step aside, until the name is edited. */
const named = ref(false);
function pick(text: string) {
  named.value = true;
  guessed.value = false;
  title.value = text;
  toSplit();
}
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
    const known = modes.some((m) => m.id === d.mode);
    mode.value = known ? d.mode : 'exact';
    split.value = d.split.filter((id: string) => ids().includes(id));
    // A draft made in the old Percent tab cannot be read as amounts.
    values.value = known ? d.values : {};
    touched.value = known ? d.touched : [];
  } catch { /* start blank */ }
}

function reset() {
  const e = props.editing;
  title.value = e?.title ?? '';
  today.value = localDay(new Date());
  on.value = e ? dayOf(e) || today.value : today.value;
  amount.value = e ? (e.amount % 100 ? (e.amount / 100).toFixed(2) : String(e.amount / 100)) : '';
  paidBy.value = e?.paidBy ?? props.me ?? (ids().includes(paidBy.value) ? paidBy.value : ids()[0] ?? '');
  split.value = e ? [...e.splitBetween] : ids();
  mode.value = e ? (e.split?.mode === 'shares' ? 'shares' : e.split ? 'exact' : 'shares') : 'shares';
  // An old percent split opens as the amounts it works out to.
  values.value = e?.split?.mode === 'percent' ? Object.fromEntries(expenseShares(e)) : { ...e?.split?.values };
  // A saved split is all deliberate, so adjust it one person at a time.
  touched.value = e?.split ? [...e.splitBetween] : [];
  error.value = '';
  kept = {};
  guessed.value = false;
  named.value = false;
  if (!e) restoreDraft();
  // Typed amounts are kept as portions worth about their own size, so read the scale back from them.
  const positive = Object.values(values.value).filter((v) => v > 0);
  unit.value = mode.value === 'shares' && positive.length ? Math.max(1, Math.round(positive.reduce((x, y) => x + y, 0) / positive.length)) : 100;
  custom.value = !!e?.split || uneven.value;
  balance();
}

// People can arrive from another tab or a sync, so keep what is already typed.
watch(() => ids().join(), (_, before) => {
  const known = before.split(',');
  // Newcomers join an equal split only: adding them to an uneven one would unbalance it.
  split.value = ids().filter((id) => split.value.includes(id) || (!uneven.value && !known.includes(id)));
  if (!ids().includes(paidBy.value)) paidBy.value = ids()[0] ?? '';
});
watch(amount, () => { error.value = ''; });
watch(() => props.me, (me) => { if (me && !props.editing) paidBy.value = me; });

const satang = computed(() => parseAmount(amount.value));
/** True once anyone's figure was set by hand. Until then every split is an even one. */
const uneven = computed(() => mode.value === 'shares' ? people.value.some((id) => (values.value[id] ?? unit.value) !== (values.value[people.value[0]!] ?? unit.value)) : touched.value.length > 0);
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
    for (const id of people.value) values.value[id] ??= unit.value;
  } else if (whole.value) {
    values.value = refit(values.value, people.value, whole.value, touched.value);
  }
}
watch(() => [people.value.join(), whole.value].join('|'), () => { gesture = undefined; balance(); });
watch(() => props.editing?.id, reset, { immediate: true });

function setMode(next: SplitMode) {
  if (next === mode.value) return;
  custom.value = true;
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
  unit.value = 100;
  custom.value = false;
  mode.value = 'shares';
  kept = {};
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
/**
 * Someone's exact amount was typed or picked. People already set keep what they have; the rest
 * share what is left in the proportions they had. The portions become the amounts themselves
 * (scaled down only if the bill is very large), so the shares come out to the satang.
 */
function setAmount(id: string, satangAmount: number) {
  if (mode.value !== 'shares' || !satang.value) return;
  error.value = '';
  gesture = undefined;
  custom.value = true;
  const ids = people.value;
  const total = satang.value;
  const weights = ids.map((i) => values.value[i] ?? 0);
  const now = weighted(total, ids, weights.some(Boolean) ? weights : ids.map(() => 1));
  const others = ids.filter((o) => o !== id);
  let held = others.filter((o) => touched.value.includes(o));
  let free = others.filter((o) => !held.includes(o));
  if (!free.length) { free = others; held = []; }
  const heldSum = held.reduce((sum, o) => sum + (now.get(o) ?? 0), 0);
  const mine = Math.min(Math.max(0, satangAmount), Math.max(0, total - heldSum));
  const freeWeights = free.map((o) => values.value[o] ?? 0);
  const rest = weighted(total - mine - heldSum, free, freeWeights.some(Boolean) ? freeWeights : free.map(() => 1));
  const amounts = new Map<string, number>([[id, mine], ...held.map((o) => [o, now.get(o) ?? 0] as [string, number]), ...rest]);
  const shrink = Math.max(1, Math.ceil(total / MAX_SHARES));
  values.value = Object.fromEntries(ids.map((i) => [i, Math.round((amounts.get(i) ?? 0) / shrink)]));
  unit.value = Math.max(1, Math.round(total / ids.length / shrink));
  touched.value = [...touched.value.filter((t) => t !== id), id];
}
/** Locking keeps someone's figure where it is; unlocking lets it be worked out again. */
function toggleLock(id: string) {
  gesture = undefined;
  custom.value = true;
  touched.value = touched.value.includes(id) ? touched.value.filter((t) => t !== id) : [...touched.value, id];
}
/** Set when a slider could not move because everyone else is locked. */
const stuck = ref(false);
function setValue(id: string, next: number, typed: boolean) {
  error.value = '';
  custom.value = true;
  if (mode.value === 'shares') {
    // People already set keep their percentage; this one moves and the rest follow.
    if (!gesture || gesture.id !== id) gesture = { id, values: { ...values.value }, touched: [...touched.value], at: 0 };
    values.value = adjust(gesture.values, people.value, id, next, gesture.touched.filter((t) => t !== id));
  }
  else if (typed) {
    gesture = undefined;
    values.value = fill(values.value, people.value, whole.value, id, next, touched.value);
  } else {
    if (!gesture || gesture.id !== id) gesture = { id, values: { ...values.value }, touched: [...touched.value], at: 0 };
    const moved = slide(gesture.values, people.value, whole.value, id, next, gesture.touched.filter((t) => t !== id));
    stuck.value = !moved;
    if (moved) values.value = moved;
    else return;
  }
  stuck.value = false;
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
const heading = computed(() => {
  if (uneven.value) return 'Split your way';
  const n = people.value.length;
  if (!n) return 'Split between nobody yet';
  if (n === 1) return `Just ${nameOf(people.value[0]!)}`;
  return n === props.members.length ? `Split evenly, all ${n}` : `Split evenly, ${n} people`;
});
/** Says in words what happens to the people nobody has set by hand. */
const sure = ref(false);
let sureTimer: ReturnType<typeof setTimeout> | undefined;
function askDelete() {
  if (sure.value) { clearTimeout(sureTimer); sure.value = false; emit('remove', props.editing!.id); return; }
  sure.value = true;
  sureTimer = setTimeout(() => { sure.value = false; }, 3000);
}
const hint = computed(() => {
  if (mode.value === 'exact' && !satang.value) return 'Enter the amount first.';
  if (stuck.value) return 'Everyone else is locked. Unlock someone to move money.';
  if (left.value) return '';
  if (!uneven.value) return mode.value === 'shares' ? 'Slide, or tap + for more.' : 'Drag a slider or type an amount.';
  if (mode.value === 'shares') return 'Slide to 0 if they skipped it.';
  if (!auto.value.length) return '';
  const rest = formatBaht(auto.value.reduce((sum, id) => sum + (values.value[id] ?? 0), 0));
  return auto.value.length === 1 ? `${nameOf(auto.value[0]!)} gets the remaining ${rest}.` : `The other ${auto.value.length} share the remaining ${rest}.`;
});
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
  else if (mode.value !== 'shares' && paying.value.length < people.value.length) {
    const none = people.value.filter((id) => !paying.value.includes(id)).map(nameOf).join(', ');
    const one = people.value.length - paying.value.length === 1;
    error.value = `${none} ${one ? 'is ticked but has' : 'are ticked but have'} 0. Give ${one ? 'them' : 'each'} an amount, or untick.`;
  }
  else if (left.value) error.value = left.value > 0 ? `${inUnit(left.value)} is not assigned yet.` : `The split is ${inUnit(-left.value)} over.`;
  else {
    emit('save', {
      title: title.value.trim() || 'Expense',
      amount: satang.value,
      on: /^\d{4}-\d{2}-\d{2}$/.test(on.value) && on.value <= today.value ? on.value : today.value,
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
    <ChangeNotice v-if="editing && news" :steps="steps ?? []" :fresh="news.fresh" :lost="news.lost" :name-of="nameOf" @take="(opId, field) => emit('take', opId, field)" />
    <p v-if="members.length < 2" class="muted">Add at least two people to this trip first.</p>
    <template v-else>
      <label class="total">
        <span>Amount</span>
        <span class="field big">
          <i aria-hidden="true">฿</i>
          <input ref="amountInput" v-model="amount" inputmode="decimal" enterkeyhint="next" placeholder="0" aria-label="Amount in baht" @keydown.enter.prevent="toTitle" @focus="($event.target as HTMLInputElement).select()" />
        </span>
      </label>
      <label>
        <span>What for (optional)</span>
        <input
          ref="titleInput" v-model="title" class="field" maxlength="60" placeholder="Dinner, fuel, tickets"
          enterkeyhint="next" autocomplete="off" @keydown.enter.prevent="toSplit"
          @input="guessed = false; named = false" @focus="startNaming" @blur="naming = false"
        />
      </label>
      <div v-if="suggestions.length && !named" class="hints" role="group" aria-label="Suggested names">
        <!-- pointerdown is held back so the keyboard does not collapse before the tap lands. -->
        <button v-for="t in suggestions" :key="t" type="button" @pointerdown.prevent @click="pick(t)">{{ t }}</button>
      </div>
      <fieldset>
        <legend>Paid by</legend>
        <label v-for="(m, i) in members" :key="m.id" class="choice">
          <input v-model="paidBy" type="radio" name="paidBy" :value="m.id" />
          <span><i :style="{ background: colorAt(m.slot ?? i) }" />{{ m.name }}<small v-if="m.id === me">(you)</small></span>
        </label>
      </fieldset>
      <div ref="howBox" class="how" role="group" aria-labelledby="split-title">
        <div class="how-head">
          <span id="split-title">{{ heading }}</span>
          <button type="button" class="reset" :class="{ gone: !uneven }" :disabled="!uneven" :tabindex="uneven ? 0 : -1" @click="evenOut">
            <RotateCcw :size="12" aria-hidden="true" />Make even
          </button>
        </div>
        <SplitEditor :mode="mode" :people="chosen" :values="values" :total="satang" :even="!uneven" :auto="auto" :locked="touched" :unit="unit" @set="setValue" @toggle="toggle" @lock="toggleLock" @amount="setAmount" />
      </div>
      <div class="when" role="group" aria-label="Date">
        <input v-model="on" type="date" :max="today" class="field" :class="{ 'is-on': on !== today && on !== yesterday }" aria-label="Another day" />
        <button type="button" :class="{ 'is-on': on === today }" :aria-pressed="on === today" @click="on = today">Today</button>
        <button type="button" :class="{ 'is-on': on === yesterday }" :aria-pressed="on === yesterday" @click="on = yesterday">Yesterday</button>
      </div>
      <div class="foot">
        <p class="muted note" role="status">{{ hint }}</p>
      </div>
      <div class="actions">
        <p v-if="left" class="left" role="status">
          <span><strong>{{ inUnit(Math.abs(left)) }}</strong> {{ left > 0 ? 'left to assign' : 'over' }}</span>
          <button type="button" class="btn" @click="spread">Spread in proportion</button>
        </p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button v-if="editing && (steps?.length ?? 0) > 1" type="button" class="past" @click="emit('history')"><History :size="14" aria-hidden="true" />History</button>
        <div class="buttons">
          <button v-if="editing" type="button" class="btn danger" :aria-label="sure ? `Confirm delete ${editing.title}` : `Delete ${editing.title}`" @click="askDelete"><Trash2 :size="14" aria-hidden="true" />{{ sure ? 'Tap again' : 'Delete' }}</button>
          <button v-if="editing" type="button" class="btn" @click="emit('cancel')">Cancel</button>
          <button type="submit" class="btn btn--pop">{{ editing ? 'Save changes' : 'Add expense' }}</button>
        </div>
      </div>
    </template>
  </form>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 14px; padding: 16px; }
h2 { font-size: 17px; font-weight: 800; }
label > span, legend { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.big { display: flex !important; align-items: center; gap: 8px; margin: 0 !important; min-height: 60px; padding: 0 14px; cursor: text; }
.big:focus-within { outline: 2px solid var(--ink); outline-offset: 1px; }
.big i { font-style: normal; font-size: 22px; font-weight: 700; color: var(--muted); }
.big input { flex: 1; min-width: 0; align-self: stretch; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 28px !important; font-weight: 800; font-variant-numeric: tabular-nums; }
fieldset { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; border: 0; }
.choice { position: relative; }
.choice input { position: absolute; opacity: 0; pointer-events: none; }
.choice span { display: inline-flex; align-items: center; gap: 6px; margin: 0; min-height: 32px; padding: 0 11px; border: 1.3px solid var(--line-strong); border-radius: 8px; background: var(--field); cursor: pointer; font-weight: 500; }
.choice i { width: 9px; height: 9px; border-radius: 50%; }
.choice input:checked + span { border-color: var(--edge-pop); background: var(--green); box-shadow: var(--pop-shadow); font-weight: 700; }
.choice input:focus-visible + span { outline: 2px solid var(--ink); outline-offset: 2px; }
.past { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 2px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 600; text-decoration: underline; cursor: pointer; }
.hints { display: flex; gap: 8px; margin-top: -6px; padding-bottom: 2px; overflow-x: auto; scrollbar-width: none; }
.hints button { flex: none; min-height: 38px; max-width: 100%; padding: 0 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1.3px solid var(--line-strong); border-radius: 999px; background: var(--field); font-size: 13.5px; font-weight: 600; }
.when { display: flex; align-items: center; gap: 8px; }
.when button, .when input { flex: none; min-height: 38px; padding: 0 14px; border: 1.3px solid var(--line-strong); border-radius: 999px; background: var(--field); font-size: 13.5px; font-weight: 600; }
.when input { flex: 1; min-width: 0; padding: 0 12px; }
.when .is-on { border-color: var(--edge-pop); background: var(--green); }
.hints button:active { background: var(--green); }
.how-head { position: sticky; top: 0; z-index: 6; padding: 4px 0; background: var(--card); display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.reset.gone { visibility: hidden; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: -4px; }
.foot .note { flex: 1; min-width: 0; margin: 0; min-height: 2.8em; display: flex; align-items: center; }
.reset { flex: none; display: inline-flex; align-items: center; gap: 5px; min-height: 30px; padding: 0 10px; border: 1.3px solid var(--line-strong); border-radius: 999px; background: var(--field); font-size: 12px; font-weight: 700; }
.reset:active { background: var(--green); }
.modes { margin-top: 10px; display: grid; grid-template-columns: repeat(2, 1fr); overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; }
.modes button { min-height: 34px; padding: 0 2px; border: 0; background: var(--field); font-size: 12px; }
.modes button + button { border-left: 1px solid var(--line-strong); }
.modes button:focus-visible { outline-offset: -4px; }
.modes button.is-on { background: var(--green); font-weight: 800; }
.note { min-height: 1.5em; padding: 2px 0 4px; font-size: 12px; }
.actions { display: flex; flex-direction: column; gap: 6px; position: sticky; bottom: 0; padding: 8px 0; margin-bottom: -8px; background: var(--card); }
.choice span { min-height: 44px; }
.buttons .btn { white-space: nowrap; }
.buttons { display: flex; gap: 8px; }
@media (pointer: coarse), (max-width: 800px) {
  .form .field { min-height: 44px; }
  .modes button { min-height: 44px; }
  .reset { min-height: 36px; }
}
.buttons .btn--pop { flex: 1; }
.danger { color: var(--bad); border-color: var(--bad); }
.danger svg { margin-right: 4px; }
.left { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.left .btn { min-height: 32px; font-size: 12px; }
.form :deep(li) { scroll-margin-bottom: 150px; }
</style>
