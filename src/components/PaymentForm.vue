<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import { amountProblem, formatBaht, parseAmount } from '../domain/money';
import type { Member, Payment } from '../domain/types';

const props = defineProps<{ members: Member[]; net: Map<string, number>; suggested?: Payment }>();
const emit = defineEmits<{ save: [payment: Payment]; cancel: [] }>();

const from = ref(props.suggested?.from ?? props.members[0]!.id);
const to = ref(props.suggested?.to ?? props.members[1]!.id);
const amount = ref(props.suggested ? String(props.suggested.amount / 100) : '');
const error = ref('');

const input = useTemplateRef<HTMLInputElement>('input');
onMounted(() => {
  input.value?.select();
  input.value?.closest('form')?.scrollIntoView({ block: 'nearest' });
});

const satang = computed(() => parseAmount(amount.value));
const nameOf = (id: string) => props.members.find((m) => m.id === id)?.name ?? '';

/** Where the payer stands once this is recorded. */
const after = computed(() => {
  if (!satang.value || from.value === to.value) return '';
  const left = (props.net.get(from.value) ?? 0) + satang.value;
  const name = nameOf(from.value);
  if (left < 0) return `${name} will still owe ${formatBaht(-left)}.`;
  return left > 0 ? `${name} will then be owed ${formatBaht(left)}.` : `${name} will be all square.`;
});

function submit() {
  if (from.value === to.value) error.value = 'Choose two different people.';
  else if (!satang.value) error.value = amountProblem(amount.value);
  else emit('save', { from: from.value, to: to.value, amount: satang.value });
}
</script>

<template>
  <form class="pay" novalidate @submit.prevent="submit" @keydown.esc="emit('cancel')">
    <div class="row">
      <select v-model="from" class="field" aria-label="Who paid">
        <option v-for="m in members" :key="m.id" :value="m.id">{{ m.name }}</option>
      </select>
      <span>paid</span>
      <select v-model="to" class="field" aria-label="Who received it">
        <option v-for="m in members" :key="m.id" :value="m.id">{{ m.name }}</option>
      </select>
      <input ref="input" v-model="amount" class="field amount" inputmode="decimal" aria-label="Amount in baht" placeholder="Baht" />
    </div>
    <div class="row">
      <p :class="error ? 'error' : 'muted'" aria-live="polite">{{ error || after }}</p>
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
      <button type="submit" class="btn btn--pop">Save payment</button>
    </div>
  </form>
</template>

<style scoped>
.pay { display: flex; flex-direction: column; gap: 8px; flex: none; padding: 9px 12px; border-top: 1px solid var(--line); background: var(--card); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.row .field { flex: 1 1 100px; width: auto; }
.row .amount { font-weight: 800; }
.row p { flex: 1; min-width: 180px; }
@media (max-width: 800px) {
  .row p { flex-basis: 100%; }
  .row .btn { flex: 1; }
}
</style>
