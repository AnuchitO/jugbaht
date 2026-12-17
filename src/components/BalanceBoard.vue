<script setup lang="ts">
import { computed } from 'vue';
import { ChevronDown, Send } from '@lucide/vue';
import { breakdown, standing } from '../domain/breakdown';
import { formatBaht } from '../domain/money';
import type { Trip } from '../domain/types';
import { colorAt } from '../colors';

const props = defineProps<{ trip: Trip; net: Map<string, number>; me?: string }>();
const open = defineModel<string>('open', { required: true });
defineEmits<{ share: [id: string] }>();

const rows = computed(() => {
  const widest = Math.max(1, ...[...props.net.values()].map(Math.abs));
  return props.trip.members.map((m, i) => {
    const net = props.net.get(m.id) ?? 0;
    return { ...m, color: colorAt(m.slot ?? i), net, width: (Math.abs(net) / widest) * 50 };
  });
});
const lines = computed(() => (open.value ? breakdown(props.trip, open.value, props.me) : []));
const signed = (v: number) => `${v > 0 ? '+' : ''}${formatBaht(v)}`;
</script>

<template>
  <p v-if="!rows.length" class="empty muted">No one on this trip yet.</p>
  <ul v-else>
    <li v-for="r in rows" :key="r.id">
      <button type="button" class="summary" :aria-expanded="open === r.id" @click="open = open === r.id ? '' : r.id">
        <span class="head">
          <span class="who"><i :style="{ background: r.color }" />{{ r.name }}<em v-if="r.id === me">you</em></span>
          <strong>{{ standing(r.net) }}</strong>
          <ChevronDown :size="15" class="chevron" aria-hidden="true" />
        </span>
        <span class="bar" aria-hidden="true">
          <span :class="r.net < 0 ? 'owes' : 'gets'" :style="{ width: `${r.width}%` }" />
        </span>
      </button>

      <div v-if="open === r.id" class="why">
        <p v-if="!lines.length" class="muted">Not part of any expense or payment yet.</p>
        <table v-else>
          <caption class="muted">Plus is money put in, minus is their share or money received.</caption>
          <tbody>
            <tr v-for="l in lines" :key="l.id">
              <th scope="row">{{ l.label }}<small v-if="l.detail" class="muted">{{ l.detail }}</small></th>
              <td>{{ signed(l.change) }}</td>
            </tr>
          </tbody>
          <tfoot><tr><th scope="row">Balance</th><td>{{ signed(r.net) }}</td></tr></tfoot>
        </table>
        <button type="button" class="btn" @click="$emit('share', r.id)"><Send :size="14" aria-hidden="true" />Share this</button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.empty { padding: 48px 24px; text-align: center; }
ul { padding: 4px 16px; }
li + li { border-top: 1px solid var(--line); }
.summary { display: block; width: 100%; padding: 12px 0 14px; border: 0; background: none; text-align: left; }
.head { display: flex; align-items: center; gap: 10px; }
.who { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; font-size: 13.5px; font-weight: 700; }
.who i { flex: none; width: 11px; height: 11px; border-radius: 50%; border: 1.3px solid var(--edge); }
em { padding: 0 6px; border: 1px solid var(--edge); border-radius: 999px; font-size: 10.5px; font-style: normal; }
.chevron { flex: none; transition: transform .2s; }
[aria-expanded='true'] .chevron { transform: rotate(180deg); }
.bar { display: block; position: relative; height: 12px; margin-top: 7px; border: 1.3px solid var(--line-strong); border-radius: 7px; background: var(--field); }
.bar::after { content: ''; position: absolute; left: 50%; top: -4px; bottom: -4px; border-left: 1.5px solid var(--edge); }
.bar span { position: absolute; top: 0; bottom: 0; }
.bar .gets { left: 50%; background: var(--good); border-radius: 0 6px 6px 0; }
.bar .owes { right: 50%; background: var(--warn); border-radius: 6px 0 0 6px; }
.why { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding-bottom: 14px; }
table { width: 100%; border-collapse: collapse; }
caption { padding-bottom: 4px; font-size: 11px; text-align: left; }
th, td { padding: 6px 0; border-top: 1px dashed var(--line-strong); vertical-align: top; text-align: left; }
th { font-weight: 600; overflow-wrap: anywhere; }
th small { display: block; font-size: 11px; font-weight: 400; }
td { padding-left: 12px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
tfoot th, tfoot td { border-top: 1.5px solid var(--edge); font-weight: 800; }
</style>
