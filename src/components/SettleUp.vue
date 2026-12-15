<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, Undo2 } from '@lucide/vue';
import { formatBaht } from '../domain/money';
import type { Payment, Trip } from '../domain/types';
import BalanceBoard from './BalanceBoard.vue';
import PaymentForm from './PaymentForm.vue';
import SettleStage from './SettleStage.vue';

const props = defineProps<{ trip: Trip; net: Map<string, number>; payments: Payment[]; me?: string }>();
const open = defineModel<string>('open', { required: true });
const emit = defineEmits<{
  record: [payment: Payment]; unpay: [id: string]; share: [id: string]; rename: [id: string, name: string]; people: [];
}>();

const nameOf = (id: string) => props.trip.members.find((m) => m.id === id)?.name ?? '?';
const who = (id: string) => (id === props.me ? 'you' : nameOf(id));
const Who = (id: string) => (id === props.me ? 'You' : nameOf(id));

/** Your own payments come first; the rest of the group's follow. */
const groups = computed(() => {
  const mine = props.payments.filter((p) => p.from === props.me || p.to === props.me);
  const others = props.payments.filter((p) => !mine.includes(p));
  return [
    { title: 'Yours', list: mine },
    { title: props.me ? 'Between others' : 'To pay', list: others },
  ].filter((g) => g.list.length);
});

/** The part-payment or free-form form, when open. */
const paying = ref<{ suggested?: Payment }>();
watch(() => props.trip.id, () => { paying.value = undefined; });
function record(payment: Payment) {
  paying.value = undefined;
  emit('record', payment);
}

const BOARD = 'jugbaht:board';
const board = ref(false);
try { board.value = localStorage.getItem(BOARD) === '1'; } catch { /* stays hidden */ }
const selected = ref(0);
watch(() => props.payments.length, (n) => { if (selected.value >= n) selected.value = 0; });
function toggleBoard() {
  board.value = !board.value;
  try { localStorage.setItem(BOARD, board.value ? '1' : '0'); } catch { /* not remembered */ }
}
</script>

<template>
  <div v-if="trip.members.length < 2" class="blank">
    <p>Add the people on this trip to see who pays whom.</p>
    <button type="button" class="btn btn--pop" @click="emit('people')">Add people</button>
  </div>
  <div v-else class="settle">
    <p v-if="!payments.length" class="muted">{{ trip.expenses.length ? 'Everyone is square.' : 'Add an expense to see who pays whom.' }}</p>

    <section v-for="g in groups" :key="g.title">
      <h3>{{ g.title }}</h3>
      <ul>
        <li v-for="p in g.list" :key="p.from + p.to" class="pay-row">
          <span class="what"><strong>{{ Who(p.from) }}</strong> → <strong>{{ who(p.to) }}</strong></span>
          <strong class="sum">{{ formatBaht(p.amount) }}</strong>
          <span class="acts">
            <button type="button" class="btn" :aria-label="`Other amount for ${Who(p.from)} to ${who(p.to)}`" @click="paying = { suggested: p }">Other amount</button>
            <button type="button" class="btn btn--pop" :aria-label="`Mark paid: ${Who(p.from)} to ${who(p.to)}, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark paid</button>
          </span>
          <PaymentForm
            v-if="paying?.suggested?.from === p.from && paying.suggested.to === p.to" class="inline"
            :members="trip.members" :net="net" :suggested="paying.suggested" @save="record" @cancel="paying = undefined"
          />
        </li>
      </ul>
    </section>

    <PaymentForm v-if="paying && !paying.suggested" :members="trip.members" :net="net" @save="record" @cancel="paying = undefined" />
    <button v-else type="button" class="link" @click="paying = {}">Record a different payment</button>

    <section v-if="trip.repayments.length">
      <h3>Paid</h3>
      <ul>
        <li v-for="r in trip.repayments" :key="r.id" class="done">
          <Check :size="14" :stroke-width="3" aria-hidden="true" />
          <span class="what">{{ Who(r.from) }} paid {{ who(r.to) }} {{ formatBaht(r.amount) }}</span>
          <button type="button" class="btn" :aria-label="`Undo ${Who(r.from)} paid ${who(r.to)} ${formatBaht(r.amount)}`" @click="emit('unpay', r.id)"><Undo2 :size="14" aria-hidden="true" />Undo</button>
        </li>
      </ul>
    </section>

    <section>
      <h3>Everyone</h3>
      <p class="muted">Tap a person to see how their number adds up.</p>
      <BalanceBoard v-model:open="open" :trip="trip" :net="net" :me="me" @share="emit('share', $event)" />
    </section>

    <button type="button" class="link" :aria-expanded="board" @click="toggleBoard">{{ board ? 'Hide the picture' : 'Show it as a picture' }}</button>
    <div v-if="board" class="picture">
      <SettleStage
        :members="trip.members" :net="net" :payments="payments" :selected="selected"
        @select="selected = $event" @rename="(id, name) => emit('rename', id, name)" @why="open = $event"
      />
    </div>
  </div>
</template>

<style scoped>
.blank { margin: auto; padding: 32px; text-align: center; display: flex; flex-direction: column; gap: 14px; align-items: center; }
.settle { display: flex; flex-direction: column; gap: 14px; padding: 14px; }
h3 { margin-bottom: 4px; font-size: 13px; font-weight: 800; }
.pay-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 0; }
.pay-row + .pay-row, .done + .done { border-top: 1px solid var(--line); }
.what { flex: 1; min-width: 140px; overflow-wrap: anywhere; font-size: 13.5px; }
.sum { font-size: 16px; font-variant-numeric: tabular-nums; }
.acts { display: flex; gap: 6px; margin-left: auto; }
.acts .btn, .done .btn { min-height: 34px; font-size: 12px; }
@media (pointer: coarse), (max-width: 800px) { .acts .btn, .done .btn, .link { min-height: 44px; } }
.done { display: flex; align-items: center; gap: 8px; padding: 7px 0; color: var(--muted); }
.settle .pay { border: 1px solid var(--line-strong); border-radius: 10px; }
.inline { flex-basis: 100%; }
section :deep(> ul) { padding-inline: 0; }
.link { align-self: flex-start; padding: 6px 0; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.picture {
  flex: none; height: 440px; border: 1px solid var(--line); border-radius: 10px; background-color: var(--paper-2);
  background-image:
    linear-gradient(30deg, transparent 49%, var(--grid) 50%, transparent 51%),
    linear-gradient(-30deg, transparent 49%, var(--grid) 50%, transparent 51%);
  background-size: 48px 28px;
}
</style>
