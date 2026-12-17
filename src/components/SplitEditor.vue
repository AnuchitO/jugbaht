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
}>();
const emit = defineEmits<{ set: [id: string, value: number, typed: boolean]; toggle: [id: string] }>();

/** The most one person can have. */
const max = computed(() => (props.mode === 'percent' ? 10_000 : props.mode === 'shares' ? MAX_SHARES : props.total ?? 0));
const disabled = computed(() => props.mode === 'exact' && !props.total);
const sliding = computed(() => props.mode === 'exact' || props.mode === 'percent');

/** How far one tap moves: bigger bills take bigger steps. */
const step = computed(() => {
  if (props.mode === 'shares') return 100;
  if (props.mode === 'percent') return 500;
  const total = props.total ?? 0;
  return total <= 20_000 ? 100 : total <= 200_000 ? 1000 : total <= 1_000_000 ? 5000 : 10_000;
});
const dragStep = computed(() => (props.mode === 'percent' ? 100 : step.value));
const reach = computed(() => Math.ceil(max.value / dragStep.value) * dragStep.value);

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
        <span class="name">{{ p.name }}</span>
      </label>

      <span v-if="!p.included" class="note">Not included</span>
      <template v-else>
        <!-- Pre-calculated, and still theirs to change: typing here is all it takes. -->
        <label v-if="mode === 'equal'" class="owed edit">
          <span aria-hidden="true">฿</span>
          <input
            inputmode="decimal" :value="total ? show(owed.get(p.id) ?? 0) : ''" :disabled="!total" placeholder="0"
            :aria-label="`${p.name}, baht`" @focus="($event.target as HTMLInputElement).select()" @change="typedEven(p.id, $event)"
          />
        </label>
        <strong v-else-if="mode !== 'exact'" class="owed">{{ total ? formatBaht(owed.get(p.id) ?? 0) : '' }}</strong>
        <span v-else-if="total" class="pct" :aria-label="`${percent(p.id)} percent`">{{ percent(p.id) }}%</span>

        <div v-if="mode !== 'equal'" class="stepper">
          <button type="button" :disabled="disabled || !value(p.id)" :aria-label="`Less for ${p.name}`" @click="nudge(p.id, -1)">
            <Minus :size="14" :stroke-width="3" aria-hidden="true" />
          </button>
          <label>
            <input
              inputmode="decimal" :value="show(value(p.id))" :disabled="disabled"
              :aria-label="`${p.name}, ${mode === 'exact' ? 'baht' : mode === 'percent' ? 'percent' : 'shares'}`"
              @focus="($event.target as HTMLInputElement).select()" @change="typedIn(p.id, $event)"
            />
            <span v-if="sliding" aria-hidden="true">{{ mode === 'exact' ? '฿' : '%' }}</span>
          </label>
          <button type="button" :disabled="disabled || value(p.id) >= max" :aria-label="`More for ${p.name}`" @click="nudge(p.id, 1)">
            <Plus :size="14" :stroke-width="3" aria-hidden="true" />
          </button>
        </div>

        <input
          v-if="sliding" class="slide" type="range" min="0" :max="reach" :step="dragStep" :value="value(p.id)"
          :disabled="disabled" :aria-label="`Drag to set ${p.name}`"
          :style="{ '--at': `${reach ? Math.min(100, (value(p.id) / reach) * 100) : 0}%` }"
          @input="change(p.id, Number(($event.target as HTMLInputElement).value))"
        />
      </template>
    </li>
  </ul>
</template>

<style scoped>
ul { margin: 0; padding: 0; list-style: none; }
/* A fixed grid: name | share | stepper, so nothing shifts as numbers change length. */
li { display: grid; grid-template-columns: minmax(0, 1fr) 52px auto; grid-template-areas: 'who pct step' 'slide slide slide'; align-items: center; column-gap: 8px; min-height: 46px; padding: 6px 0; }
.stepper { grid-area: step; }
.slide { grid-area: slide; }
.note { grid-area: pct / pct / pct / step-end; justify-self: end; }

.who { grid-area: who; position: relative; display: flex; align-items: center; gap: 9px; min-width: 0; min-height: 44px; cursor: pointer; }
.who input { position: absolute; opacity: 0; pointer-events: none; }
.box { display: grid; place-items: center; flex: none; width: 20px; height: 20px; border: 1.5px solid var(--edge); border-radius: 6px; background: var(--who); color: #fff; }
.who input:focus-visible + .box { outline: 2px solid var(--ink); outline-offset: 2px; }
.out .box { background: var(--field); border-color: var(--line-strong); }
.name { min-width: 0; overflow-wrap: anywhere; line-height: 1.2; font-weight: 700; }
@media (max-width: 420px) {
  li { grid-template-columns: minmax(0, 1fr) 52px; grid-template-areas: 'who pct' 'step step' 'slide slide'; }
  .stepper { justify-self: stretch; justify-content: space-between; }
  .stepper label { flex: 1; justify-content: center; }
  .note { grid-area: pct; }
  .name { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
}
.out .name, .note { color: var(--muted); font-weight: 500; }
.note { font-size: 11.5px; }
.owed, .pct { font-variant-numeric: tabular-nums; }
.owed, .pct { grid-area: pct; justify-self: end; }
.owed { white-space: nowrap; }
.owed.edit { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 10px; border: 1.3px solid var(--line-strong); border-radius: 10px; background: var(--field); font-weight: 700; }
.owed.edit:focus-within { outline: 2px solid var(--ink); outline-offset: 1px; }
.owed.edit span { color: var(--muted); }
.owed.edit input { width: 76px; min-width: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; text-align: right; font-variant-numeric: tabular-nums; }
.pct { box-sizing: border-box; width: 52px; padding: 2px 0; border-radius: 999px; background: var(--violet); text-align: center; font-size: 11.5px; font-weight: 700; color: var(--ink); }

/* One joined control instead of three boxes. */
.stepper { display: flex; align-items: stretch; height: 40px; overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; background: var(--field); }
.stepper button { display: grid; place-items: center; width: 34px; padding: 0; border: 0; background: none; }
.stepper button:not(:disabled):active { background: var(--green); }
.stepper label { display: flex; align-items: center; gap: 2px; padding: 0 5px; border-inline: 1px solid var(--line); }
.stepper input { width: 8ch; padding: 0; border: 0; background: none; text-align: right; font-weight: 800; }
.stepper label:not(:has(span)) input { width: 5ch; text-align: center; }
.stepper button:focus-visible, .stepper input:focus-visible { outline-offset: -3px; }
.stepper label span { font-size: 11px; color: var(--muted); }

.slide { appearance: none; min-width: 0; height: 30px; margin: 0; padding: 0; background: none; cursor: grab; touch-action: pan-y; }
.slide:active { cursor: grabbing; }
.slide:disabled { opacity: .45; cursor: default; }
.slide::-webkit-slider-runnable-track { height: 8px; border-radius: 4px; background: linear-gradient(90deg, var(--who) var(--at), var(--line-strong) var(--at)); }
.slide::-webkit-slider-thumb { appearance: none; width: 22px; height: 22px; margin-top: -7px; border: 2px solid var(--edge); border-radius: 50%; background: var(--coin); box-shadow: 0 2px 0 var(--drop); }
.slide::-moz-range-track { height: 8px; border-radius: 4px; background: var(--line-strong); }
.slide::-moz-range-progress { height: 8px; border-radius: 4px; background: var(--who); }
.slide::-moz-range-thumb { width: 18px; height: 18px; border: 2px solid var(--edge); border-radius: 50%; background: var(--coin); box-shadow: 0 2px 0 var(--drop); }
/* Evenly: nothing to adjust, so a person is one line. */
.plain li { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'who pct'; padding: 0; }
.plain .who { flex-basis: auto; }
.plain .note { grid-area: pct; }
</style>
