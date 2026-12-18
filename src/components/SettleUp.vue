<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, ChevronRight, ListChecks, Network, Pencil, QrCode, Scale, Undo2 } from '@lucide/vue';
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

/** What you do next, in the order you do it: pay, then get paid, then everyone else's. */
const toPay = computed(() => props.payments.filter((p) => p.from === props.me));
const toReceive = computed(() => props.payments.filter((p) => p.to === props.me));
const others = computed(() => props.payments.filter((p) => p.from !== props.me && p.to !== props.me));
const sum = (list: Payment[]) => list.reduce((total, p) => total + p.amount, 0);
const standing = computed(() => {
  if (!props.payments.length) return '';
  if (!props.me) return `${props.payments.length} ${props.payments.length === 1 ? 'payment' : 'payments'} to settle`;
  const pay = sum(toPay.value);
  const get = sum(toReceive.value);
  if (pay && get) return 'You pay and get paid';
  if (pay) return 'You owe';
  if (get) return 'You are owed';
  return 'Nothing for you to do';
});
const standingTone = computed(() => (toPay.value.length ? (toReceive.value.length ? '' : 'owe') : toReceive.value.length ? 'get' : ''));
const standingAmount = computed(() => {
  const pay = sum(toPay.value);
  const get = sum(toReceive.value);
  if (pay && get) return '';
  return pay || get ? formatBaht(pay || get) : '';
});

/** Debts that are not yours stay folded until asked for. */
const unfolded = ref(false);
/** The two ways to look at the same debts, one tap away from the title. */
/** Past five people the picture needs more room than a phone has, so it stays closed until asked for. */
const big = computed(() => props.trip.members.length > 5);
const first = (): '' | 'picture' => (big.value ? '' : 'picture');
const view = ref<'' | 'stands' | 'picture'>(first());
watch(open, (who) => { if (who) view.value = 'stands'; });

/** The part-payment or free-form form, when open. */
const paying = ref<{ suggested?: Payment }>();
watch(() => props.trip.id, () => { paying.value = undefined; });
function record(payment: Payment) {
  paying.value = undefined;
  emit('record', payment);
}

/** Back to the first view (the picture): return to the top. */
function goHome() {
  view.value = first();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
/** Just the list of who pays whom, no picture. */
function listOnly() {
  view.value = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

const selected = ref(0);
watch(() => props.payments.length, (n) => { if (selected.value >= n) selected.value = 0; });
</script>

<template>
  <div v-if="trip.members.length < 2" class="blank">
    <p>Add the people on this trip to see who pays whom.</p>
    <button type="button" class="btn btn--pop" @click="emit('people')">Add people</button>
  </div>
  <div v-else class="settle">
    <header class="titlebar">
      <h2><button type="button" class="home" aria-label="Settle up, back to the first view" @click="goHome">Settle up</button></h2>
      <span class="tools">
        <button type="button" class="icon-btn tool" aria-label="See the debts as a picture" title="See the debts as a picture" @click="view = view === 'picture' ? '' : 'picture'" :aria-pressed="view === 'picture'" :class="{ on: view === 'picture' }"><Network :size="20" aria-hidden="true" /></button>
        <button type="button" class="icon-btn tool" :class="{ on: !view }" :aria-pressed="!view" aria-label="Who pays whom" title="Who pays whom" @click="listOnly"><ListChecks :size="20" aria-hidden="true" /></button>
        <button type="button" class="icon-btn tool" aria-label="How each person stands" title="How each person stands" :aria-pressed="view === 'stands'" :class="{ on: view === 'stands' }" @click="view = view === 'stands' ? '' : 'stands'"><Scale :size="20" aria-hidden="true" /></button>
      </span>
    </header>

    <p v-if="!payments.length" class="muted">{{ trip.expenses.length ? 'Everyone is square.' : 'Add an expense to see who pays whom.' }}</p>

    <section v-if="view === 'stands'" class="panel" aria-labelledby="p-stands">
      <h3 id="p-stands">How each person stands</h3>
      <p class="muted">Tap a person to see how their number adds up.</p>
      <BalanceBoard v-model:open="open" :trip="trip" :net="net" :me="me" @share="emit('share', $event)" />
    </section>
    <section v-else-if="view === 'picture'" class="panel" aria-labelledby="p-picture">
      <h3 id="p-picture">The debts, as a picture</h3>
      <div class="picture">
        <SettleStage
          :members="trip.members" :net="net" :payments="payments" :selected="selected" :me="me"
          @select="selected = $event" @rename="(id, name) => emit('rename', id, name)" @why="open = $event"
        />
      </div>
    </section>

    <header v-if="standing && (toPay.length + toReceive.length > 1 || (me && !toPay.length && !toReceive.length))" class="status mine" :class="standingTone">
      <span>{{ standing }}</span>
      <strong v-if="standingAmount">{{ standingAmount }}</strong>
    </header>

    <section v-if="toPay.length" class="mine" aria-labelledby="s-pay">
      <h3 id="s-pay">You pay</h3>
      <ul>
        <li v-for="p in toPay" :key="p.from + p.to" class="pay-row">
          <div class="top">
            <span class="what">{{ nameOf(p.to) }}</span>
            <button type="button" class="amt" :aria-label="`${formatBaht(p.amount)}. Change the amount, you to ${nameOf(p.to)}`" @click="paying = { suggested: p }">{{ formatBaht(p.amount) }}<Pencil :size="13" aria-hidden="true" /></button>
          </div>
          <div class="acts">
            <button type="button" class="btn btn--pop" :aria-label="`Mark paid: you to ${nameOf(p.to)}, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark paid</button>
          </div>
          <PaymentForm
            v-if="paying?.suggested?.from === p.from && paying.suggested.to === p.to" class="inline"
            :members="trip.members" :net="net" :suggested="paying.suggested" @save="record" @cancel="paying = undefined"
          />
        </li>
      </ul>
    </section>

    <section v-if="toReceive.length" class="mine" aria-labelledby="s-get">
      <div class="head">
        <h3 id="s-get">You get paid</h3>
        <button v-if="toReceive.length > 1" type="button" class="btn" @click="asking = {}"><QrCode :size="15" aria-hidden="true" />Ask everyone</button>
      </div>
      <ul>
        <li v-for="p in toReceive" :key="p.from + p.to" class="pay-row">
          <div class="top">
            <span class="what">{{ nameOf(p.from) }}</span>
            <button type="button" class="amt" :aria-label="`${formatBaht(p.amount)}. Change the amount, ${nameOf(p.from)} to you`" @click="paying = { suggested: p }">{{ formatBaht(p.amount) }}<Pencil :size="13" aria-hidden="true" /></button>
          </div>
          <div class="acts">
            <button type="button" class="btn" :aria-label="`Mark received: ${nameOf(p.from)} to you, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark received</button>
            <button type="button" class="btn btn--pop" :aria-label="`Show QR for ${nameOf(p.from)} to pay ${formatBaht(p.amount)}`" @click="asking = { only: p.from }"><QrCode :size="15" aria-hidden="true" />Show QR</button>
          </div>
          <PaymentForm
            v-if="paying?.suggested?.from === p.from && paying.suggested.to === p.to" class="inline"
            :members="trip.members" :net="net" :suggested="paying.suggested" @save="record" @cancel="paying = undefined"
          />
        </li>
      </ul>
    </section>

    <section v-if="!me && payments.length" class="mine" aria-labelledby="s-all">
      <h3 id="s-all">To pay</h3>
      <ul>
        <li v-for="p in payments" :key="p.from + p.to" class="pay-row">
          <div class="top"><span class="what"><strong>{{ nameOf(p.from) }}</strong> pays <strong>{{ nameOf(p.to) }}</strong></span><strong class="sum">{{ formatBaht(p.amount) }}</strong></div>
          <div class="acts">
            <button type="button" class="btn" :aria-label="`Mark paid: ${nameOf(p.from)} to ${nameOf(p.to)}, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark paid</button>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="me && others.length">
      <button type="button" class="fold" :aria-expanded="unfolded" @click="unfolded = !unfolded">
        <ChevronRight :size="16" aria-hidden="true" />Between others <small>{{ others.length }}</small>
      </button>
      <ul v-if="unfolded">
        <li v-for="p in others" :key="p.from + p.to" class="pay-row quiet">
          <div class="top"><span class="what"><strong>{{ nameOf(p.from) }}</strong> pays <strong>{{ nameOf(p.to) }}</strong></span><strong class="sum">{{ formatBaht(p.amount) }}</strong></div>
          <div class="acts">
            <button type="button" class="btn" :aria-label="`Mark paid: ${nameOf(p.from)} to ${nameOf(p.to)}, ${formatBaht(p.amount)}`" @click="record(p)"><Check :size="15" aria-hidden="true" />Mark paid</button>
          </div>
        </li>
      </ul>
    </section>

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

    <PaymentForm v-if="paying && !paying.suggested" :members="trip.members" :net="net" @save="record" @cancel="paying = undefined" />
    <button v-else type="button" class="link" @click="paying = {}">Record a different payment</button>

    <PayDialog
      v-if="asking && me" :store="store" :trip="trip.name" :me="nameOf(me)" :debts="owedToMe" :only="asking.only"
      @close="asking = undefined" @done="(m) => emit('done', m)"
    />
  </div>
</template>

<style scoped>
.blank { margin: auto; padding: 32px; text-align: center; display: flex; flex-direction: column; gap: 14px; align-items: center; }
/* What you have to do comes first, the overview (picture, balances) after it. */
.titlebar { order: -3; }
.mine { order: -2; }
.settle { display: flex; flex-direction: column; gap: 14px; padding: 14px; }
h3 { margin: 0; font-size: 13px; font-weight: 800; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.status { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 4px 2px 8px; font-size: 14px; font-weight: 700; }
.status strong { font-size: 30px; font-weight: 800; font-variant-numeric: tabular-nums; }
.status.get strong { color: var(--good); }
.status.owe strong { color: var(--bad); }
.pay-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.pay-row:last-child { border-bottom: 0; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.what { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 16px; font-weight: 700; }
.quiet .what { font-size: 13.5px; font-weight: 400; }
.sum { font-size: 20px; font-variant-numeric: tabular-nums; }
.quiet .sum { font-size: 15px; }
.quiet .acts { justify-content: flex-end; }
.quiet .acts .btn { flex: 0 0 auto; }
.acts { display: flex; gap: 8px; }
.acts .btn { flex: 1; justify-content: center; white-space: nowrap; }
.amt { display: inline-flex; align-items: baseline; gap: 6px; min-height: 36px; padding: 0 2px; border: 0; background: none; color: inherit; font: inherit; font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; cursor: pointer; }
.amt svg { align-self: center; color: var(--muted); }
.acts .btn, .done .btn { min-height: 44px; font-size: 13px; }
.titlebar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.titlebar h2 { font-size: 20px; font-weight: 800; }
.home { all: unset; cursor: pointer; border-radius: 6px; }
.home:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
.tools { display: flex; gap: 6px; }
.tool { width: 44px; height: 44px; }
.tool.on { background: var(--ink); color: var(--paper); }
.panel { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
.done { display: flex; align-items: center; gap: 8px; padding: 7px 0; color: var(--muted); }
.settle .pay { border: 1px solid var(--line-strong); border-radius: 10px; }
.inline { flex-basis: 100%; }
section :deep(> ul) { padding-inline: 0; }
.fold { display: flex; align-items: center; gap: 4px; min-height: 40px; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 800; }
.fold small { padding: 1px 7px; border-radius: 999px; background: var(--field); color: var(--muted); font-weight: 700; }
.fold svg { transition: transform .15s; }
.fold[aria-expanded='true'] svg { transform: rotate(90deg); }
.link.small { font-size: 12px; color: var(--muted); }
.link { align-self: flex-start; padding: 6px 0; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.picture {
  flex: none; height: 440px; border: 1px solid var(--line); border-radius: 10px; background-color: var(--paper-2);
  background-image:
    linear-gradient(30deg, transparent 49%, var(--grid) 50%, transparent 51%),
    linear-gradient(-30deg, transparent 49%, var(--grid) 50%, transparent 51%);
  background-size: 48px 28px;
}
@media (max-width: 800px) { .settle { padding-bottom: 96px; } }
</style>
