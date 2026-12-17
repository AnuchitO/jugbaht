<script setup lang="ts">
import { computed } from 'vue';
import { Check, Minus, Plus } from '@lucide/vue';
import { formatBaht, plainNumber } from '../domain/money';
import { MAX_SHARES } from '../domain/ops';
import { expenseShares, splitShares } from '../domain/settle';
import type { SplitMode } from '../domain/types';

/**
 * One row per person: tick to include them, then adjust in place.
 * `values` are whole hundredths: satang, percent or shares, by mode.
 */
const props = defineProps<{
  mode: SplitMode | 'equal';
  people: { id: string; name: string; color: string; included: boolean }[];
  values: Record<string, number>;
  total: number | null;
  /** Nobody was set by hand: share evenly, to the satang. */
  even?: boolean;
  /** Whose figure is worked out from the rest rather than set by hand. */
  auto?: string[];
}>();
const emit = defineEmits<{ set: [id: string, value: number, typed: boolean]; toggle: [id: string] }>();

/** The most one person can have. */
const max = computed(() => (props.mode === 'percent' ? 10_000 : props.mode === 'shares' ? MAX_SHARES : props.total ?? 0));
const disabled = computed(() => props.mode === 'exact' && !props.total);

/** How far one tap moves: bigger bills take bigger steps. */
const step = computed(() => {
  if (props.mode === 'shares') return 100;
  if (props.mode === 'percent') return 500;
  const total = props.total ?? 0;
  return total <= 20_000 ? 100 : total <= 200_000 ? 1000 : total <= 1_000_000 ? 5000 : 10_000;
});

const owed = computed(() => {
  const mode = props.mode;
  const ids = props.people.filter((p) => p.included && (mode === 'equal' || props.even || (props.values[p.id] ?? 0) > 0)).map((p) => p.id);
  if (!props.total || !ids.length) return new Map<string, number>();
  return mode === 'equal' || props.even
    ? splitShares(props.total, ids)
    : expenseShares({ amount: props.total, splitBetween: ids, split: { mode, values: props.values } });
});

const value = (id: string) => props.values[id] ?? 0;
/** A person's part of the total, so amounts can be read as percentages too. */
const percent = (id: string) => {
  const p = props.total ? (value(id) / props.total) * 100 : 0;
  return String(Math.round(p * 10) / 10);
};
const change = (id: string, next: number, typed = false) => emit('set', id, Math.min(max.value, Math.max(0, next)), typed);
const show = (v: number) => (v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2));
/** Taps land on round numbers, even when starting from something like 333.34. */
const nudge = (id: string, way: 1 | -1) => {
  const at = value(id) / step.value;
  change(id, (way > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * step.value);
};
/** The small line under a name: what that figure means for them. */
function sub(id: string): string {
  if (props.mode === 'shares') return props.total ? formatBaht(owed.value.get(id) ?? 0) : '';
  if (props.mode === 'exact') return props.total ? `${percent(id)}%${props.auto?.includes(id) ? ' · worked out' : ''}` : '';
  return '';
}
/** How much of the bill is theirs, as a bar. */
const bar = (id: string) => (props.total ? Math.min(100, ((owed.value.get(id) ?? 0) / props.total) * 100) : 0);

/** Typing a different amount in an even split is what makes it uneven. */
function typedEven(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  const number = Number(plainNumber(input.value));
  const was = owed.value.get(id) ?? 0;
  if (input.value.trim() && Number.isFinite(number) && Math.round(number * 100) !== was) change(id, Math.round(number * 100), true);
  else input.value = show(was);
}
function typedIn(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  const text = plainNumber(input.value);
  const number = Number(text);
  if (text && Number.isFinite(number)) change(id, Math.round(number * 100), true);
  input.value = show(value(id));
}
</script>

<template>
  <ul :class="{ plain: mode === 'equal' }">
    <li v-for="p in people" :key="p.id" :class="{ out: !p.included }" :style="{ '--who': p.color }">
      <label class="who">
        <input type="checkbox" :checked="p.included" @change="emit('toggle', p.id)" />
        <span class="box" aria-hidden="true"><Check v-if="p.included" :size="13" :stroke-width="3.5" /></span>
        <span class="text">
          <span class="name">{{ p.name }}</span>
          <small v-if="!p.included">Not included</small>
          <small v-else-if="sub(p.id)" :class="{ calc: auto?.includes(p.id) && mode === 'exact' }">{{ sub(p.id) }}</small>
        </span>
      </label>

      <template v-if="p.included">
        <!-- Pre-calculated, and still theirs to change: typing here is all it takes. -->
        <label v-if="mode === 'equal'" class="amt">
          <span aria-hidden="true">฿</span>
          <input
            inputmode="decimal" :value="total ? show(owed.get(p.id) ?? 0) : ''" :disabled="!total" placeholder="0"
            :aria-label="`${p.name}, baht`" @focus="($event.target as HTMLInputElement).select()" @change="typedEven(p.id, $event)"
          />
        </label>
        <div v-else class="stepper">
          <button type="button" :disabled="disabled || !value(p.id)" :aria-label="`Less for ${p.name}`" @click="nudge(p.id, -1)">
            <Minus :size="15" :stroke-width="3" aria-hidden="true" />
          </button>
          <label>
            <span v-if="mode === 'exact'" aria-hidden="true">฿</span>
            <input
              inputmode="decimal" :value="show(value(p.id))" :disabled="disabled"
              :aria-label="`${p.name}, ${mode === 'exact' ? 'baht' : 'shares'}`"
              @focus="($event.target as HTMLInputElement).select()" @change="typedIn(p.id, $event)"
            />
          </label>
          <button type="button" :disabled="disabled || value(p.id) >= max" :aria-label="`More for ${p.name}`" @click="nudge(p.id, 1)">
            <Plus :size="15" :stroke-width="3" aria-hidden="true" />
          </button>
        </div>
        <i v-if="mode !== 'equal' && total" class="bar" aria-hidden="true"><b :style="{ width: `${bar(p.id)}%` }" /></i>
      </template>
    </li>
  </ul>
</template>

<style scoped>
ul { margin: 0; padding: 0; list-style: none; }
/* One line per person: who on the left, their figure on the right, and a thin bar for their share of the bill. */
li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 10px; row-gap: 2px; padding: 6px 0 8px; }
.plain li { padding: 3px 0; }
.bar { grid-column: 1 / -1; display: block; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.bar b { display: block; height: 100%; border-radius: 2px; background: var(--who); transition: width .15s ease; }

.who { position: relative; display: flex; align-items: center; gap: 11px; min-width: 0; min-height: 44px; cursor: pointer; }
.who input { position: absolute; opacity: 0; pointer-events: none; }
.box { display: grid; place-items: center; flex: none; width: 22px; height: 22px; border: 1.5px solid var(--edge); border-radius: 7px; background: var(--who); color: #fff; }
.who input:focus-visible + .box { outline: 2px solid var(--ink); outline-offset: 2px; }
.out .box { background: var(--field); border-color: var(--line-strong); }
.text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
.name { overflow-wrap: anywhere; font-weight: 700; }
.text small { font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--muted); }
.text small.calc { font-weight: 500; }
.out .name { color: var(--muted); font-weight: 500; }

/* The figure is one tidy control: tap it to type, or nudge with the buttons. */
.amt, .stepper { display: inline-flex; align-items: center; height: 42px; border: 1.3px solid var(--line-strong); border-radius: 12px; background: var(--field); font-variant-numeric: tabular-nums; }
.amt { gap: 4px; padding: 0 12px; font-weight: 700; }
.amt:focus-within, .stepper:focus-within { outline: 2px solid var(--ink); outline-offset: 1px; }
.amt span, .stepper label span { color: var(--muted); font-size: 13px; }
.amt input, .stepper input { min-width: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-weight: 800; font-variant-numeric: tabular-nums; }
.amt input { width: 78px; text-align: right; }
.stepper { overflow: hidden; }
.stepper button { display: grid; place-items: center; align-self: stretch; width: 36px; padding: 0; border: 0; background: none; color: var(--ink); }
.stepper button:disabled { opacity: .35; }
.stepper button:not(:disabled):active { background: var(--green); }
.stepper label { display: flex; align-items: center; justify-content: center; gap: 3px; width: 84px; padding: 0 4px; border-inline: 1px solid var(--line); }
.stepper input { width: 100%; text-align: center; }
.stepper button:focus-visible { outline-offset: -3px; }
</style>
