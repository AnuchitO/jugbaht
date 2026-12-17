<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Check, Lock, LockOpen, Minus, Plus } from '@lucide/vue';
import { formatBaht, plainNumber } from '../domain/money';
import { MAX_SHARES } from '../domain/ops';
import { expenseShares, splitShares } from '../domain/settle';
import type { SplitMode } from '../domain/types';

/**
 * One row per person: tick to include them, then adjust in place. Moving someone shares the
 * change among the people who are not locked; a locked person never moves on their own.
 * `values` are whole hundredths: satang or shares, by mode.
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
  /** Whose figure is held where it is. */
  locked?: string[];
  /** How much one person's even share is worth in `values`, so steps and the slider scale with it. */
  unit?: number;
}>();
const emit = defineEmits<{ set: [id: string, value: number, typed: boolean]; toggle: [id: string]; lock: [id: string]; amount: [id: string, satang: number] }>();

const max = computed(() => (props.mode === 'shares' ? MAX_SHARES : props.total ?? 0));
const disabled = computed(() => props.mode === 'exact' && !props.total);
const sliding = computed(() => props.mode === 'exact');

/** Bigger bills take bigger steps, so a finger lands on round numbers. */
const step = computed(() => {
  if (props.mode === 'shares') return Math.max(1, Math.round(unit.value / 2));
  const total = props.total ?? 0;
  return total <= 20_000 ? 100 : total <= 200_000 ? 500 : total <= 1_000_000 ? 1000 : 5000;
});
/** Sliders cover up to 4 portions, and further if someone was given more with +. */
const unit = computed(() => props.unit ?? 100);
const portionReach = computed(() => Math.max(4 * unit.value, Math.ceil(Math.max(0, ...props.people.map((p) => props.values[p.id] ?? 0)) / unit.value) * unit.value));
const reach = computed(() => Math.ceil(max.value / step.value) * step.value);

const owed = computed(() => {
  const mode = props.mode;
  const ids = props.people.filter((p) => p.included && (mode === 'equal' || props.even || (props.values[p.id] ?? 0) > 0)).map((p) => p.id);
  if (!props.total || !ids.length) return new Map<string, number>();
  return mode === 'equal' || props.even
    ? splitShares(props.total, ids)
    : expenseShares({ amount: props.total, splitBetween: ids, split: { mode, values: props.values } });
});

const value = (id: string) => props.values[id] ?? 0;
const percent = (id: string) => {
  const p = props.total ? (value(id) / props.total) * 100 : 0;
  return String(Math.round(p * 10) / 10);
};
const change = (id: string, next: number, typed = false) => emit('set', id, Math.min(max.value, Math.max(0, next)), typed);
const show = (v: number) => (v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2));
const isLocked = (id: string) => !!props.locked?.includes(id);

/** Which slider is being held, so the people who will take up the slack can light up. */
const holding = ref<string>();
const takingUp = (id: string) => holding.value !== undefined && holding.value !== id && !isLocked(id)
  && !!props.people.find((p) => p.id === id)?.included;

/** The small line under a name. */
function sub(id: string): string {
  if (props.mode === 'shares') return '';
  if (props.mode === 'exact') return props.total ? `${percent(id)}%${props.auto?.includes(id) ? ' · automatic' : ''}` : '';
  return '';
}

/**
 * A quick tap on a slider opens the percentages; holding and dragging moves it as usual.
 * Until the finger has travelled a little, the slider's own jump to the tapped spot is ignored.
 */
let press: { id: string; x: number; y: number; at: number; moved: boolean } | undefined;
const DRAG = 8;
function touchDown(id: string, event: PointerEvent) {
  holding.value = id;
  press = { id, x: event.clientX, y: event.clientY, at: Date.now(), moved: false };
}
function touchMove(event: PointerEvent) {
  if (press && !press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG) press.moved = true;
}
function touchUp(id: string, event: PointerEvent) {
  holding.value = undefined;
  const tap = press && !press.moved && Date.now() - press.at < 500;
  press = undefined;
  if (!tap) return;
  // Put the thumb back where it was: the browser moved it to the tapped spot.
  (event.target as HTMLInputElement).value = String(value(id));
  picking.value = picking.value === id ? undefined : id;
}
function touchCancel() { holding.value = undefined; press = undefined; }
function slid(id: string, event: Event) {
  if (press && !press.moved) return;
  change(id, Number((event.target as HTMLInputElement).value));
}
/** Tapping the amount turns it into a box to type the exact baht. */
const typing = ref<string>();
/** The keyboard arrives after focus and shrinks the page, so centre the box now and again once it has settled. */
function reveal(el: HTMLElement) {
  const centre = () => { if (el.isConnected) el.scrollIntoView({ block: 'center' }); };
  centre();
  const v = window.visualViewport;
  const again = () => requestAnimationFrame(centre);
  v?.addEventListener('resize', again);
  window.addEventListener('resize', again);
  for (const ms of [120, 300, 600]) setTimeout(centre, ms);
  setTimeout(() => { v?.removeEventListener('resize', again); window.removeEventListener('resize', again); }, 1000);
}
const amountText = (id: string) => show(owed.value.get(id) ?? 0);
function commitAmount(id: string, event: Event) {
  if (typing.value !== id) return;
  const input = event.target as HTMLInputElement;
  typing.value = undefined;
  const number = Number(plainNumber(input.value));
  const was = owed.value.get(id) ?? 0;
  if (input.value.trim() && Number.isFinite(number) && Math.round(number * 100) !== was) emit('amount', id, Math.round(number * 100));
}
/** Common shares to jump straight to. */
const PERCENTS = [5, 10, 15, 20, 25, 50];
const picking = ref<string>();
/** What everyone else has between them, in portions. */
const others = (id: string) => props.people.filter((p) => p.included && p.id !== id).reduce((sum, p) => sum + (props.values[p.id] ?? 0), 0);
const includedIds = computed(() => props.people.filter((p) => p.included).map((p) => p.id));
/** Give them that percentage of the bill, to the satang. */
function pickPercent(id: string, percent: number) {
  if (others(id) && props.total) emit('amount', id, Math.round((props.total * percent) / 100));
  picking.value = undefined;
}
onMounted(() => document.addEventListener('click', closePicker));
onBeforeUnmount(() => document.removeEventListener('click', closePicker));
function closePicker() { picking.value = undefined; }
/** Their part of the bill, as a percentage. */
function share(id: string) {
  if (!props.total) return '';
  const raw = ((owed.value.get(id) ?? 0) / props.total) * 100;
  // Whole percents read cleaner; keep a decimal only for small shares, where it matters.
  const p = raw < 10 ? Math.round(raw * 10) / 10 : Math.round(raw);
  return `${p}%`;
}
/** Holding + or − keeps going, faster the longer it is held. */
let repeat: ReturnType<typeof setTimeout> | undefined;
function release() { clearTimeout(repeat); repeat = undefined; window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release); }
function hold(id: string, way: 1 | -1, event: PointerEvent) {
  if (event.button > 0) return;
  release();
  nudge(id, way);
  // A steady pace, so how long you hold tells you how far it goes: about 4 portions a second.
  repeat = setTimeout(function again() {
    nudge(id, way);
    repeat = setTimeout(again, 125);
  }, 400);
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}
/** A tap is handled on press; only a keyboard press (no pointer) arrives here. */
function keyboardTap(id: string, way: 1 | -1, event: MouseEvent) {
  if (event.detail === 0) nudge(id, way);
}
const nudge = (id: string, way: 1 | -1) => {
  const at = value(id) / step.value;
  change(id, (way > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * step.value);
};
/** A typed amount in a figure box. */
function typedAmount(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  const number = Number(plainNumber(input.value));
  const was = props.mode === 'exact' ? value(id) : owed.value.get(id) ?? 0;
  if (input.value.trim() && Number.isFinite(number) && Math.round(number * 100) !== was) change(id, Math.round(number * 100), true);
  else input.value = show(was);
}
</script>

<template>
  <ul :class="{ plain: mode === 'equal', shares: mode === 'shares' }">
    <li v-for="p in people" :key="p.id" :class="{ out: !p.included, taking: p.included && takingUp(p.id) }" :style="{ '--who': p.color }">
      <label class="who">
        <input type="checkbox" :checked="p.included" @change="emit('toggle', p.id)" />
        <span class="box" aria-hidden="true"><Check v-if="p.included" :size="13" :stroke-width="3.5" /></span>
        <span class="text">
          <span class="name">{{ p.name }}</span>
          <small v-if="!p.included">Not included</small>
          <small v-else-if="sub(p.id)">{{ sub(p.id) }}</small>
        </span>
      </label>

      <template v-if="p.included">
        <button
          v-if="mode === 'exact' && total" type="button" class="lock" :class="{ on: isLocked(p.id) }" :aria-pressed="isLocked(p.id)"
          :aria-label="isLocked(p.id) ? `Unlock ${p.name}` : `Lock ${p.name}'s amount`" @click="emit('lock', p.id)"
        >
          <Lock v-if="isLocked(p.id)" :size="15" aria-hidden="true" /><LockOpen v-else :size="15" aria-hidden="true" />
        </button>

        <label v-if="mode === 'equal' || mode === 'exact'" class="amt">
          <span aria-hidden="true">฿</span>
          <input
            inputmode="decimal" :value="total ? show(mode === 'exact' ? value(p.id) : owed.get(p.id) ?? 0) : ''" :disabled="!total" placeholder="0"
            :aria-label="`${p.name}, baht`" @focus="($event.target as HTMLInputElement).select()" @change="typedAmount(p.id, $event)"
          />
        </label>
        <span v-else class="owes">
          <input
            v-if="typing === p.id" class="baht baht-edit" inputmode="decimal" enterkeyhint="done" :value="amountText(p.id)" :aria-label="`${p.name}, baht`"
            @vue:mounted="({ el }: { el: HTMLInputElement }) => { el.focus(); el.select(); reveal(el); }"
            @keydown.enter.prevent="commitAmount(p.id, $event)" @keydown.esc.prevent="typing = undefined" @blur="commitAmount(p.id, $event)"
          />
          <button v-else type="button" class="baht money" :disabled="!total" :aria-label="`${p.name}, ${formatBaht(owed.get(p.id) ?? 0)}. Tap to type an amount`" @click.stop="typing = p.id">{{ total ? formatBaht(owed.get(p.id) ?? 0) : '' }}</button>
          <button
            type="button" class="tag" :class="{ skip: !value(p.id), open: picking === p.id }" :disabled="!total || !others(p.id)"
            :aria-expanded="picking === p.id" :aria-label="`${p.name}'s share, ${share(p.id)}. Choose a percentage`" @click.stop="picking = picking === p.id ? undefined : p.id"
          >{{ share(p.id) }}</button>
        </span>
        <div v-if="picking === p.id" class="picker" role="group" :aria-label="`Set ${p.name}'s share`" @click.stop>
          <button v-for="n in PERCENTS" :key="n" type="button" :class="{ on: share(p.id) === `${n}%` }" @click="pickPercent(p.id, n)">{{ n }}%</button>
        </div>

        <template v-if="mode === 'shares'">
          <input
            class="slide" type="range" min="0" :max="portionReach" :step="step" :value="value(p.id)" :aria-label="`Portions for ${p.name}`"
            :style="{ '--at': `${Math.min(100, (value(p.id) / portionReach) * 100)}%` }"
            @pointerdown="touchDown(p.id, $event)" @pointermove="touchMove($event)" @pointerup="touchUp(p.id, $event)"
            @pointercancel="touchCancel" @blur="holding = undefined"
            @input="slid(p.id, $event)"
          />
          <div class="stepper">
            <button type="button" :disabled="!value(p.id)" :aria-label="`Less for ${p.name}`" @pointerdown="hold(p.id, -1, $event)" @click="keyboardTap(p.id, -1, $event)" @contextmenu.prevent>
              <Minus :size="16" :stroke-width="3" aria-hidden="true" />
            </button>
            <button type="button" :disabled="value(p.id) >= max" :aria-label="`More for ${p.name}`" @pointerdown="hold(p.id, 1, $event)" @click="keyboardTap(p.id, 1, $event)" @contextmenu.prevent>
              <Plus :size="16" :stroke-width="3" aria-hidden="true" />
            </button>
          </div>
        </template>

      </template>
    </li>
  </ul>
</template>

<style scoped>
ul { margin: 0; padding: 0; list-style: none; }
/* One person: who, a lock, their figure, and under it the slider. */
li { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: 'who lock amt' 'slide slide slide';
}
.shares li { grid-template-columns: minmax(0, 1fr) auto 104px; grid-template-areas: 'who amt stepper' 'slide slide stepper'; row-gap: 0; align-items: center; column-gap: 8px; padding: 2px 8px 0; margin: 0 -8px; border-radius: 12px; transition: background-color .12s ease; }
li.taking { background: color-mix(in srgb, var(--who) 16%, transparent); }
.plain li { grid-template-areas: 'who amt'; grid-template-columns: minmax(0, 1fr) auto; }
.who { grid-area: who; position: relative; display: flex; align-items: center; gap: 11px; min-width: 0; min-height: 44px; cursor: pointer; }
.who input { position: absolute; opacity: 0; pointer-events: none; }
.box { display: grid; place-items: center; flex: none; width: 22px; height: 22px; border: 1.5px solid var(--edge); border-radius: 7px; background: var(--who); color: #fff; }
.who input:focus-visible + .box { outline: 2px solid var(--ink); outline-offset: 2px; }
.out .box { background: var(--field); border-color: var(--line-strong); }
.text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
.name { overflow-wrap: anywhere; font-weight: 700; }
.text small { font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--muted); }
.out .name { color: var(--muted); font-weight: 500; }

.lock { grid-area: lock; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 1.3px solid transparent; border-radius: 10px; background: none; color: var(--muted); }
.lock.on { border-color: var(--edge-pop); background: var(--green); color: var(--green-ink); }
.lock:not(.on):active { background: var(--field); }

.owes { grid-area: amt; justify-self: end; display: flex; align-items: center; gap: 10px; font-size: 17px; font-variant-numeric: tabular-nums; }
.baht { min-width: 5.6em; text-align: right; }
.money { padding: 4px 2px; border: 0; background: none; color: inherit; font: inherit; font-weight: 800; cursor: text; border-radius: 6px; }
.money:active { background: var(--line); }
.baht-edit { box-sizing: border-box; width: 6.2em; min-height: 38px; padding: 0 8px; border: 1.5px solid var(--ink); border-radius: 10px; background: var(--field); color: inherit; font: inherit; font-weight: 800; outline: 0; }
.tag { border: 1px solid transparent; color: inherit; font-family: inherit; cursor: pointer; min-width: 4.4em; padding: 2px 8px; text-align: center; border-radius: 999px; background: color-mix(in srgb, var(--who) 24%, transparent); font-size: 12px; font-weight: 700; white-space: nowrap; }
.tag:disabled { cursor: default; }
.tag:not(:disabled):active, .tag.open { border-color: var(--who); }
.picker { position: absolute; z-index: 5; left: 8px; right: 8px; top: 48px; display: flex; gap: 6px; padding: 8px; border: 1.3px solid var(--line-strong); border-radius: 14px; background: var(--paper); box-shadow: 0 8px 24px rgba(0,0,0,.45); }
.picker button { flex: 1; min-height: 44px; padding: 0; border: 1.3px solid var(--line-strong); border-radius: 10px; background: var(--field); font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
.picker button.on { border-color: var(--edge-pop); background: var(--green); }
.picker button:active { background: var(--green); }
.tag.skip { background: var(--field); color: var(--muted); }
.shares .stepper { grid-area: stepper; }
.shares li { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.shares .owes { grid-area: amt; gap: 8px; }
.shares .baht { min-width: 0; font-size: 16px; }
.shares .baht-edit { min-width: 0; }
.shares .tag { min-width: 3.6em; padding: 2px 6px; }
.shares .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shares .stepper { width: 104px; height: auto; align-self: stretch; margin: 4px 0; }
.shares .stepper button { flex: 1; width: auto; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.amt, .stepper { grid-area: amt; display: inline-flex; align-items: center; height: 42px; border: 1.3px solid var(--line-strong); border-radius: 12px; background: var(--field); font-variant-numeric: tabular-nums; }
.amt { gap: 4px; padding: 0 12px; font-weight: 700; }
.amt:focus-within, .stepper:focus-within { outline: 2px solid var(--ink); outline-offset: 1px; }
.amt span { color: var(--muted); font-size: 13px; }
.amt input, .stepper input { min-width: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-weight: 800; font-variant-numeric: tabular-nums; }
.amt input { width: 78px; text-align: right; }
.stepper { overflow: hidden; }
.stepper button { display: grid; place-items: center; align-self: stretch; width: 36px; padding: 0; border: 0; background: none; color: var(--ink); }
.stepper button:disabled { opacity: .35; }
.stepper button:not(:disabled):active { background: var(--green); }
.stepper label { display: flex; align-items: center; justify-content: center; width: 70px; padding: 0 4px; border-inline: 1px solid var(--line); }
.stepper input { width: 100%; text-align: center; }

.slide { grid-area: slide; appearance: none; min-width: 0; height: 26px; margin: -2px 0 2px; padding: 0; background: none; cursor: grab; touch-action: pan-y; }
.slide:disabled { opacity: .45; cursor: default; }
.slide::-webkit-slider-runnable-track { height: 8px; border-radius: 4px; background: linear-gradient(90deg, var(--who) var(--at), var(--line-strong) var(--at)); }
.slide::-webkit-slider-thumb { appearance: none; width: 24px; height: 24px; margin-top: -8px; border: 2px solid var(--edge); border-radius: 50%; background: var(--coin); box-shadow: 0 2px 0 var(--drop); }
.slide::-moz-range-track { height: 8px; border-radius: 4px; background: var(--line-strong); }
.slide::-moz-range-progress { height: 8px; border-radius: 4px; background: var(--who); }
.slide::-moz-range-thumb { width: 20px; height: 20px; border: 2px solid var(--edge); border-radius: 50%; background: var(--coin); box-shadow: 0 2px 0 var(--drop); }
</style>
