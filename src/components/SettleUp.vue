<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, ChevronRight, QrCode, Undo2 } from '@lucide/vue';
import { formatBaht } from '../domain/money';
import type { Payment, Trip } from '../domain/types';
import type { Store } from '../store/trips';
import BalanceBoard from './BalanceBoard.vue';
import PayDialog from './PayDialog.vue';
import PaymentForm from './PaymentForm.vue';
import SettleStage from './SettleStage.vue';

const props = defineProps<{ trip: Trip; net: Map<string, number>; payments: Payment[]; me?: string; store: Store }>();
const open = defineModel<string>('open', { required: true });
const emit = defineEmits<{
  done: [message: string]; record: [payment: Payment]; unpay: [id: string]; share: [id: string]; rename: [id: string, name: string]; people: [];
}>();

const nameOf = (id: string) => props.trip.members.find((m) => m.id === id)?.name ?? '?';
const who = (id: string) => (id === props.me ? 'you' : nameOf(id));
const Who = (id: string) => (id === props.me ? 'You' : nameOf(id));
/** Who owes you, for asking them to pay. */
const owedToMe = computed(() => (props.me ? props.payments.filter((p) => p.to === props.me).map((p) => ({ id: p.from, name: nameOf(p.from), amount: p.amount })) : []));
const asking = ref<{ only?: string }>();
const owes = (p: Payment) => (p.from === props.me ? 'owe' : 'owes');

/** Your own payments come first; the rest of the group's follow. */
const groups = computed(() => {
  const mine = props.payments.filter((p) => p.from === props.me || p.to === props.me);
  const others = props.payments.filter((p) => !mine.includes(p));
  return [
    { title: 'Yours', list: mine, fold: false },
    { title: props.me ? 'Between others' : 'To pay', list: others, fold: !!props.me },
  ].filter((g) => g.list.length);
});

/** Debts that are not yours stay folded until asked for. */
const unfolded = ref(false);
/** How everyone stands, for when the answer to "why" is wanted. */
const everyone = ref(false);
watch(open, (who) => { if (who) everyone.value = true; });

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

    <button v-if="owedToMe.length > 1" type="button" class="btn btn--pop ask" @click="asking = {}"><QrCode :size="16" aria-hidden="true" />Ask everyone to pay you</button>

    <section v-for="g in groups" :key="g.title">
      <button v-if="g.fold" type="button" class="fold" :aria-expanded="unfolded" @click="unfolded = !unfolded">
        <ChevronRight :size="16" aria-hidden="true" />{{ g.title }} <small>{{ g.list.length }}</small>
      </button>
      <ul v-if="!g.fold || unfolded">
        <li v-for="p in g.list" :key="p.from + p.to" class="pay-row" :class="{ mine: !g.fold }">
          <span class="what"><strong>{{ Who(p.from) }}</strong> {{ owes(p) }} <strong>{{ who(p.to) }}</strong></span>
          <strong class="sum">{{ formatBaht(p.amount) }}</strong>
          <span class="acts">
            <button type="button" class="link small" :aria-label="`Other amount for ${Who(p.from)} to ${who(p.to)}`" @click="paying = { suggested: p }">Other amount</button>
            <button v-if="p.to === me" type="button" class="btn" :aria-label="`Show QR for ${Who(p.from)} to pay ${formatBaht(p.amount)}`" @click="asking = { only: p.from }"><QrCode :size="15" aria-hidden="true" />Show QR</button>
            <button type="button" class="btn" :class="{ 'btn--pop': !g.fold }" :aria-label="`Mark paid: ${Who(p.from)} to ${who(p.to)}, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark paid</button>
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
      <button type="button" class="fold" :aria-expanded="everyone" @click="everyone = !everyone">
        <ChevronRight :size="16" aria-hidden="true" />Everyone
      </button>
      <template v-if="everyone">
        <p class="muted">Tap a person to see how their number adds up.</p>
        <BalanceBoard v-model:open="open" :trip="trip" :net="net" :me="me" @share="emit('share', $event)" />
      </template>
    </section>

    <button type="button" class="link" :aria-expanded="board" @click="toggleBoard">{{ board ? 'Hide the picture' : 'Show it as a picture' }}</button>
    <div v-if="board" class="picture">
      <SettleStage
        :members="trip.members" :net="net" :payments="payments" :selected="selected"
        @select="selected = $event" @rename="(id, name) => emit('rename', id, name)" @why="open = $event"
      />
    </div>
    <PayDialog
      v-if="asking && me" :store="store" :trip="trip.name" :me="nameOf(me)" :debts="owedToMe" :only="asking.only"
      @close="asking = undefined" @done="(m) => emit('done', m)"
    />
  </div>
</template>

<style scoped>
.blank { margin: auto; padding: 32px; text-align: center; display: flex; flex-direction: column; gap: 14px; align-items: center; }
.ask { align-self: flex-start; min-height: 44px; }
.settle { display: flex; flex-direction: column; gap: 14px; padding: 14px; }
h3 { margin-bottom: 4px; font-size: 13px; font-weight: 800; }
.pay-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 0; }
.pay-row + .pay-row { margin-top: 6px; }
.what { flex: 1; min-width: 140px; overflow-wrap: anywhere; font-size: 13.5px; }
.sum { font-size: 16px; font-variant-numeric: tabular-nums; }
.acts { display: flex; align-items: center; gap: 12px; margin-left: auto; }
.acts .btn, .done .btn { min-height: 34px; font-size: 12px; }
@media (pointer: coarse), (max-width: 800px) { .acts .btn, .done .btn, .link { min-height: 44px; } }
.done { display: flex; align-items: center; gap: 8px; padding: 7px 0; color: var(--muted); }
.settle .pay { border: 1px solid var(--line-strong); border-radius: 10px; }
.inline { flex-basis: 100%; }
section :deep(> ul) { padding-inline: 0; }
.fold { display: flex; align-items: center; gap: 4px; min-height: 40px; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 800; }
.fold small { padding: 1px 7px; border-radius: 999px; background: var(--field); color: var(--muted); font-weight: 700; }
.fold svg { transition: transform .15s; }
.fold[aria-expanded='true'] svg { transform: rotate(90deg); }
.pay-row.mine .sum { font-size: 20px; }
.link.small { font-size: 12px; color: var(--muted); }
.link { align-self: flex-start; padding: 6px 0; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.picture {
  flex: none; height: 440px; border: 1px solid var(--line); border-radius: 10px; background-color: var(--paper-2);
  background-image:
    linear-gradient(30deg, transparent 49%, var(--grid) 50%, transparent 51%),
    linear-gradient(-30deg, transparent 49%, var(--grid) 50%, transparent 51%);
  background-size: 48px 28px;
}
</style>
