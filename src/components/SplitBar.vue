<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import { inkOn } from '../colors';
import { formatBaht } from '../domain/money';

/**
 * The whole bill as one bar, a slice for each person. A divider moves money between the two people
 * on either side of it and touches nobody else, so what changes is always what you are looking at.
 */
const props = defineProps<{ items: { id: string; name: string; color: string; value: number }[]; total: number }>();
const emit = defineEmits<{ shift: [left: string, right: string, left_value: number] }>();

const bar = useTemplateRef<HTMLElement>('bar');
/** Whole baht on small bills, tens of baht on bigger ones, so a finger can land on round numbers. */
const step = computed(() => (props.total <= 20_000 ? 100 : props.total <= 200_000 ? 500 : props.total <= 1_000_000 ? 1000 : 5000));
const pct = (v: number) => (props.total ? (v / props.total) * 100 : 0);
const active = ref<number>();

let drag: { i: number; x: number; left: number; sum: number; width: number } | undefined;
function down(i: number, event: PointerEvent) {
  const a = props.items[i]!, b = props.items[i + 1]!;
  drag = { i, x: event.clientX, left: a.value, sum: a.value + b.value, width: bar.value?.getBoundingClientRect().width || 1 };
  active.value = i;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  if (!drag) return;
  const moved = ((event.clientX - drag.x) / drag.width) * props.total;
  const snapped = Math.round((drag.left + moved) / step.value) * step.value;
  go(drag.i, snapped, drag.sum);
}
function up() { drag = undefined; active.value = undefined; }
function go(i: number, left: number, sum: number) {
  const next = Math.min(sum, Math.max(0, left));
  if (next !== props.items[i]!.value) emit('shift', props.items[i]!.id, props.items[i + 1]!.id, next);
}
function key(i: number, event: KeyboardEvent) {
  const way = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
  if (!way) return;
  event.preventDefault();
  const a = props.items[i]!, b = props.items[i + 1]!;
  go(i, a.value + way * step.value, a.value + b.value);
}
const caption = (i: number) => {
  const a = props.items[i]!, b = props.items[i + 1]!;
  return `${a.name} ${formatBaht(a.value)}, ${b.name} ${formatBaht(b.value)}`;
};
</script>

<template>
  <div ref="bar" class="bar" :class="{ moving: active !== undefined }">
    <template v-for="(p, i) in items" :key="p.id">
      <div class="slice" :class="{ thin: pct(p.value) < 14 }" :style="{ flexGrow: Math.max(p.value, 1), background: p.color, color: inkOn(p.color) }" :title="`${p.name} ${formatBaht(p.value)}`">
        <span v-if="pct(p.value) >= 9">{{ [...p.name][0] }}</span>
      </div>
      <button
        v-if="i < items.length - 1" type="button" class="grip" role="slider" :aria-label="`Move money between ${p.name} and ${items[i + 1]!.name}`"
        :aria-valuemin="0" :aria-valuemax="p.value + items[i + 1]!.value" :aria-valuenow="p.value" :aria-valuetext="caption(i)"
        :class="{ on: active === i }" @pointerdown.prevent="down(i, $event)" @pointermove="move" @pointerup="up" @pointercancel="up" @keydown="key(i, $event)"
      ><i aria-hidden="true" /></button>
    </template>
  </div>
</template>

<style scoped>
.bar { display: flex; align-items: stretch; height: 46px; border-radius: 12px; touch-action: pan-y; user-select: none; }
.slice { display: grid; place-items: center; min-width: 4px; font-weight: 800; font-size: 14px; transition: flex-grow .12s ease; }
.bar.moving .slice { transition: none; }
.slice:first-child { border-radius: 12px 0 0 12px; }
.slice:last-child { border-radius: 0 12px 12px 0; }
.slice:only-child { border-radius: 12px; }
/* A wide invisible target, a slim visible handle. */
.grip { position: relative; flex: none; width: 26px; margin: 0 -10px; z-index: 1; padding: 0; border: 0; background: none; touch-action: none; cursor: ew-resize; }
.grip i { position: absolute; inset: -4px 8px; border: 2px solid var(--paper); border-radius: 8px; background: var(--ink); box-shadow: 0 1px 4px rgb(0 0 0 / .4); }
.grip i::after { content: ''; position: absolute; inset: 8px 2px; border-inline: 1.5px solid var(--paper); opacity: .6; }
.grip.on i, .grip:focus-visible i { outline: 3px solid var(--edge-pop); outline-offset: 1px; }
</style>
