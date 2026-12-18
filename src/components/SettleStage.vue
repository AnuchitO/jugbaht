<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { formatBaht } from '../domain/money';
import { standing } from '../domain/breakdown';
import type { Member, Payment } from '../domain/types';
import { colorAt } from '../colors';
import PersonFigure from './PersonFigure.vue';
import NameTag from './NameTag.vue';

const props = defineProps<{
  members: Member[];
  net: Map<string, number>;
  payments: Payment[];
  selected: number;
  /** Who is looking: shown as "You", set apart from everyone else. */
  me?: string;
}>();
const emit = defineEmits<{ select: [index: number]; rename: [id: string, name: string]; why: [id: string] }>();
const renaming = ref('');
function rename(id: string, name: string) {
  if (renaming.value === id) renaming.value = '';
  emit('rename', id, name);
}

const board = useTemplateRef<HTMLElement>('board');
const width = ref(640);
const height = ref(400);
let observer: ResizeObserver | undefined;

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    width.value = entry!.contentRect.width;
    height.value = entry!.contentRect.height;
  });
  observer.observe(board.value!);
});
onBeforeUnmount(() => observer?.disconnect());

const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Who pays stands on the left, who gets paid on the right, everyone square in front. */
const layout = computed(() => {
  const people = props.members.map((m, i) => ({ ...m, index: m.slot ?? i, net: props.net.get(m.id) ?? 0 }));
  const owe = people.filter((p) => p.net < 0);
  const get = people.filter((p) => p.net > 0);
  const square = people.filter((p) => p.net === 0);

  const sideRows = Math.max(owe.length, get.length);
  const perRow = Math.max(1, Math.floor(width.value / 96));
  const squareRows = Math.ceil(square.length / perRow);
  // Rows tighten to fit the board; wide, roomy boards get bigger figures.
  const fit = (height.value - 24) / Math.max(1, sideRows + squareRows);
  const large = width.value >= 620 && fit >= 150;
  const rowHeight = Math.min(large ? 164 : 136, Math.max(128, fit));
  const needed = (sideRows + squareRows) * rowHeight + 24;
  const total = Math.max(height.value, needed);
  const top = (total - (sideRows + squareRows) * rowHeight) / 2;

  const inset = Math.max(52, width.value * 0.17);
  const column = (list: typeof people, x: number) => list.map((p, i) => ({
    ...p, x, y: top + (i + (sideRows - list.length) / 2) * rowHeight + rowHeight / 2,
  }));
  const front = square.map((p, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, square.length - row * perRow);
    return {
      ...p,
      x: (width.value * ((i % perRow) + 1)) / (inRow + 1),
      y: top + (sideRows + row) * rowHeight + rowHeight / 2,
    };
  });

  return { people: [...column(owe, inset), ...column(get, width.value - inset), ...front], total, large };
});

const call = (p: { id: string; name: string }) => (p.id === props.me ? 'you' : p.name);

const paths = computed(() => props.payments.map((payment, index) => {
  const from = layout.value.people.find((p) => p.id === payment.from)!;
  const to = layout.value.people.find((p) => p.id === payment.to)!;
  const reach = layout.value.large ? 40 : 30;
  const a = { x: from.x + reach, y: from.y };
  const b = { x: to.x - reach, y: to.y };
  const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 36 };
  // One payer's labels are staggered along their paths so they never stack.
  const earlier = props.payments.slice(0, index).filter((p) => p.from === payment.from).length;
  const t = 0.34 + 0.22 * (earlier % 3);
  const at = (p: number, q: number, r: number) => (1 - t) ** 2 * p + 2 * (1 - t) * t * q + t ** 2 * r;
  return {
    index,
    payment,
    d: `M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}`,
    label: { x: at(a.x, c.x, b.x), y: at(a.y, c.y, b.y) },
    name: `${call(from)} pays ${call(to)} ${formatBaht(payment.amount)}`,
  };
}));

const current = computed(() => paths.value[props.selected]);

// The selected path is painted last so it sits on top.
const ordered = computed(() => [...paths.value].sort((a, b) => Number(a.index === props.selected) - Number(b.index === props.selected)));
</script>

<template>
  <div ref="board" class="board">
    <div class="board__inner" :class="{ 'is-large': layout.large }" :style="{ height: `${layout.total}px` }">
      <svg class="board__paths" :width="width" :height="layout.total" aria-hidden="true">
        <defs>
          <marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="context-stroke" />
          </marker>
        </defs>
        <path
          v-for="p in ordered" :key="p.payment.from + p.payment.to"
          :d="p.d" class="path" :class="{ 'is-on': p.index === selected }" marker-end="url(#tip)"
        />
        <g v-if="current && !still" :key="current.d">
          <circle r="8" class="coin">
            <animateMotion :path="current.d" dur="1.8s" repeatCount="indefinite" />
          </circle>
        </g>
      </svg>

      <button
        v-for="p in paths" :key="p.index" type="button" class="pill amount"
        :class="{ 'is-on': p.index === selected }"
        :style="{ left: `${p.label.x}px`, top: `${p.label.y}px` }"
        :aria-label="p.name" :aria-pressed="p.index === selected"
        @click="$emit('select', p.index)"
      >{{ formatBaht(p.payment.amount) }}</button>

      <figure v-for="p in layout.people" :key="p.id" class="person" :style="{ left: `${p.x}px`, top: `${p.y}px` }">
        <span class="pill tag" :class="p.net > 0 ? 'pill--green' : p.net < 0 ? 'pill--orange' : ''">
          {{ standing(p.net) }}
        </span>
        <button type="button" class="figure-btn" :class="{ me: p.id === me }" :aria-label="`Why ${call(p)} ${standing(p.net)}`" :title="`See why`" @click="emit('why', p.id)">
          <PersonFigure :color="colorAt(p.index)" :variant="p.index" />
        </button>
        <figcaption v-if="p.id === me" class="pill you">You</figcaption>
        <figcaption v-else class="pill">
          <NameTag :name="p.name" :editing="renaming === p.id" @edit="renaming = p.id" @cancel="renaming = ''" @save="(name) => rename(p.id, name)" />
        </figcaption>
      </figure>
    </div>
  </div>
</template>

<style scoped>
.board { position: relative; overflow: auto; height: 100%; }
.board__inner { position: relative; }
.board__paths { position: absolute; inset: 0; }
.path { fill: none; stroke: var(--muted); stroke-width: 1.6; stroke-dasharray: 5 6; opacity: .6; }
.path.is-on { stroke: var(--ink); stroke-width: 2.6; stroke-dasharray: none; opacity: 1; }
.coin { fill: var(--coin); stroke: #1d1b18; stroke-width: 1.8; }
.person {
  position: absolute;
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.person :deep(.figure) { width: 52px; height: 74px; margin: 3px 0; }
.person figcaption { max-width: 130px; pointer-events: auto; }
.person figcaption :deep(.field) { width: 100px; height: 22px; text-align: center; }
.is-large .person :deep(.figure) { width: 70px; height: 100px; }
.figure-btn { padding: 0; border: 0; border-radius: 10px; background: none; pointer-events: auto; }
.tag { font-size: 10.5px; }
.figure-btn.me { background: color-mix(in srgb, var(--ink) 12%, transparent); box-shadow: 0 0 0 2px var(--ink); }
.you { background: var(--ink); color: var(--paper); font-weight: 800; }
.amount { position: absolute; transform: translate(-50%, -50%); z-index: 1; }
.amount.is-on { background: var(--ink); color: var(--paper); }
</style>
