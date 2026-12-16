<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { RotateCcw, SlidersHorizontal, Trash2 } from '@lucide/vue';
import { amountProblem, formatBaht, parseAmount } from '../domain/money';
import { fill, rebalance, refit, type Values } from '../domain/rebalance';
import { expenseShares, weighted } from '../domain/settle';
import type { Expense, Member, SplitMode } from '../domain/types';
import { colorAt } from '../colors';
import SplitEditor from './SplitEditor.vue';

const props = defineProps<{ tripId: string; members: Member[]; me?: string; editing?: Expense; past?: { title: string; at: string }[] }>();
const emit = defineEmits<{ save: [input: Omit<Expense, 'id' | 'createdAt'>, id?: string]; cancel: []; remove: [id: string] }>();

const title = ref('');
const amount = ref('');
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
/** Most expenses are split evenly, so the controls for anything else stay away until asked for. */
const custom = ref(false);
const amountInput = useTemplateRef<HTMLInputElement>('amountInput');
const titleInput = useTemplateRef<HTMLInputElement>('titleInput');
const howBox = useTemplateRef<HTMLElement>('howBox');

/** Meals are named by the clock: what this trip usually buys at this hour comes first. */
const part = (hour: number) => (hour >= 5 && hour < 10 ? 'morning' : hour < 15 ? 'midday' : hour < 18 ? 'afternoon' : hour < 24 ? 'evening' : 'night');
const STARTERS: Record<string, string[]> = {
  morning: ['Breakfast', 'Coffee'], midday: ['Lunch', 'Coffee'], afternoon: ['Coffee', 'Snacks'],
  evening: ['Dinner', 'Drinks'], night: ['Taxi', 'Drinks'],
};
const MORE = ['Taxi', 'Groceries', 'Hotel', 'Tickets', 'Fuel'];
const ranked = computed(() => {
  const now = part(new Date().getHours());
  const score = new Map<string, number>();
  for (const e of props.past ?? []) score.set(e.title, (score.get(e.title) ?? 0) + 1 + (part(new Date(e.at).getHours()) === now ? 3 : 0));
  // A Map keeps first-seen order, so equal scores stay newest first.
  for (const t of [...STARTERS[now]!, ...MORE]) if (!score.has(t)) score.set(t, 0);
  return [...score].sort((a, b) => b[1] - a[1]).map(([t]) => t);
});
/** True while the name is only our guess, so every suggestion stays on offer. */
const guessed = ref(false);
const suggestions = computed(() => {
  const typed = guessed.value ? '' : title.value.trim().toLowerCase();
  const hits = typed
    ? ranked.value.filter((t) => t.toLowerCase().includes(typed) && t.toLowerCase() !== typed)
        .sort((a, b) => Number(b.toLowerCase().startsWith(typed)) - Number(a.toLowerCase().startsWith(typed)))
    : ranked.value;
  return hits.slice(0, 5);
});

/**
 * A web page cannot add words to the phone's own suggestion strip, so on a touch
 * screen the names sit in a bar glued to the top of the keyboard instead.
 */
const touch = window.matchMedia('(pointer: coarse)').matches;
const naming = ref(false);
const lift = ref(0);
function track() {
  const v = window.visualViewport;
  lift.value = v ? Math.max(0, Math.round(window.innerHeight - v.offsetTop - v.height)) : 0;
}
onMounted(() => { window.visualViewport?.addEventListener('resize', track); window.visualViewport?.addEventListener('scroll', track); });
onBeforeUnmount(() => { window.visualViewport?.removeEventListener('resize', track); window.visualViewport?.removeEventListener('scroll', track); });
/** From the amount, straight to naming it. */
async function toTitle() {
  // The likeliest name goes in already selected: Next accepts it, typing replaces it.
  if (!props.editing && !title.value.trim() && ranked.value[0]) { title.value = ranked.value[0]; guessed.value = true; }
  titleInput.value?.focus();
  await nextTick();
  titleInput.value?.select();
}
/** From naming it, straight down to who shares it, with the keyboard out of the way. */
function toSplit() {
  titleInput.value?.blur();
  howBox.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function pick(text: string) {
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
  amount.value = e ? (e.amount % 100 ? (e.amount / 100).toFixed(2) : String(e.amount / 100)) : '';
  paidBy.value = e?.paidBy ?? props.me ?? (ids().includes(paidBy.value) ? paidBy.value : ids()[0] ?? '');
  split.value = e ? [...e.splitBetween] : ids();
  mode.value = e ? (e.split?.mode === 'shares' ? 'shares' : 'exact') : preferred();
  // An old percent split opens as the amounts it works out to.
  values.value = e?.split?.mode === 'percent' ? Object.fromEntries(expenseShares(e)) : { ...e?.split?.values };
  // A saved split is all deliberate, so adjust it one person at a time.
  touched.value = e?.split ? [...e.splitBetween] : [];
  error.value = '';
  kept = {};
  guessed.value = false;
  if (!e) restoreDraft();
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
  custom.value = false;
  mode.value = 'exact';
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
const heading = computed(() => {
  if (custom.value) return 'Split your way';
  const n = people.value.length;
  if (!n) return 'Split between nobody yet';
  if (n === 1) return `Just ${nameOf(people.value[0]!)}`;
  return n === props.members.length ? `Split evenly, all ${n}` : `Split evenly, ${n} people`;
});
/** Says in words what happens to the people nobody has set by hand. */
const hint = computed(() => {
  if (mode.value === 'exact' && !satang.value) return 'Enter the amount first.';
  if (left.value) return '';
  if (!uneven.value) return mode.value === 'shares' ? 'Give someone 2 shares and they pay twice as much.' : 'Change anyone’s amount and the others adjust.';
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
          @input="guessed = false" @focus="naming = true; track()" @blur="naming = false"
        />
      </label>
      <Teleport v-if="touch" to="body">
        <div v-if="naming && suggestions.length" class="hints dock" role="group" aria-label="Suggested names" :style="{ bottom: `${lift}px` }">
          <button v-for="t in suggestions" :key="t" type="button" @pointerdown.prevent @click="pick(t)">{{ t }}</button>
        </div>
      </Teleport>
      <div v-else-if="suggestions.length" class="hints" role="group" aria-label="Suggested names">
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
          <button v-if="custom" type="button" class="reset" @click="evenOut">
            <RotateCcw :size="12" aria-hidden="true" />Make even
          </button>
          <button v-else type="button" class="reset" @click="custom = true">
            <SlidersHorizontal :size="12" aria-hidden="true" />Change amounts
          </button>
        </div>
        <template v-if="custom">
          <div class="modes">
            <button
              v-for="m in modes" :key="m.id" type="button" :class="{ 'is-on': mode === m.id }"
              :aria-pressed="mode === m.id" @click="setMode(m.id)"
            >{{ m.label }}</button>
          </div>
          <p v-if="hint" class="muted note" role="status">{{ hint }}</p>
        </template>
        <SplitEditor :mode="custom ? mode : 'equal'" :people="chosen" :values="values" :total="satang" :even="!uneven" @set="setValue" @toggle="toggle" />
      </div>
      <div class="actions">
        <p v-if="left" class="left" role="status">
          <span><strong>{{ inUnit(Math.abs(left)) }}</strong> {{ left > 0 ? 'left to assign' : 'over' }}</span>
          <button type="button" class="btn" @click="spread">Spread in proportion</button>
        </p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="buttons">
          <button v-if="editing" type="button" class="btn danger" :aria-label="`Delete ${editing.title}`" @click="emit('remove', editing.id)"><Trash2 :size="14" aria-hidden="true" />Delete</button>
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
.big { display: flex !important; align-items: center; gap: 8px; margin: 0 !important; min-height: 60px; padding: 0 14px; cursor: text; }
.big:focus-within { outline: 2px solid var(--ink); outline-offset: 1px; }
.big i { font-style: normal; font-size: 22px; font-weight: 700; color: var(--muted); }
.big input { flex: 1; min-width: 0; align-self: stretch; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 28px !important; font-weight: 800; font-variant-numeric: tabular-nums; }
fieldset { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; border: 0; }
.choice { position: relative; }
.choice input { position: absolute; opacity: 0; pointer-events: none; }
.choice span { display: inline-flex; align-items: center; gap: 6px; margin: 0; min-height: 32px; padding: 0 11px; border: 1.3px solid var(--line-strong); border-radius: 8px; background: var(--field); cursor: pointer; font-weight: 500; }
.choice i { width: 9px; height: 9px; border-radius: 50%; }
.choice input:checked + span { border-color: var(--ink); background: var(--green); box-shadow: var(--pop-shadow); font-weight: 700; }
.choice input:focus-visible + span { outline: 2px solid var(--ink); outline-offset: 2px; }
.hints { display: flex; gap: 6px; margin-top: -4px; overflow-x: auto; scrollbar-width: none; }
.hints button { flex: none; min-height: 30px; max-width: 100%; padding: 0 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1.3px solid var(--line-strong); border-radius: 999px; background: var(--field); font-size: 12px; font-weight: 600; }
.hints.dock { position: fixed; left: 0; right: 0; z-index: 60; flex-wrap: nowrap; gap: 6px; margin: 0; padding: 4px 8px; scrollbar-width: none; overflow-x: auto; border-top: 1px solid var(--line-strong); background: var(--card); box-shadow: 0 -4px 14px rgb(0 0 0 / .18); }
.hints.dock button { flex: none; min-height: 34px; padding: 0 10px; font-size: 12.5px; }
.hints button:active { background: var(--green); }
.how-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.reset { flex: none; display: inline-flex; align-items: center; gap: 5px; min-height: 30px; padding: 0 10px; border: 1.3px solid var(--line-strong); border-radius: 999px; background: var(--field); font-size: 12px; font-weight: 700; }
.reset:active { background: var(--green); }
.modes { display: grid; grid-template-columns: repeat(2, 1fr); overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; }
.modes button { min-height: 34px; padding: 0 2px; border: 0; background: var(--field); font-size: 12px; }
.modes button + button { border-left: 1px solid var(--line-strong); }
.modes button:focus-visible { outline-offset: -4px; }
.modes button.is-on { background: var(--green); font-weight: 800; }
.note { padding-top: 8px; font-size: 12px; }
.actions { display: flex; flex-direction: column; gap: 6px; position: sticky; bottom: 0; padding: 8px 0; margin-bottom: -8px; background: var(--card); }
.choice span { min-height: 44px; }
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
