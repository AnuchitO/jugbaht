<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import {
  Check, HandCoins, Link, Menu, Moon, Pencil, ReceiptText, Scale, Send, Sun, Trash2, UserRound,
} from '@lucide/vue';
import { balances, settle } from './domain/settle';
import { formatBaht } from './domain/money';
import type { Expense, Payment } from './domain/types';
import { useRegisterSW } from 'virtual:pwa-register/vue';
import type { App } from './store/boot';
import AppStatus from './components/AppStatus.vue';
import TripSidebar from './components/TripSidebar.vue';
import SettleStage from './components/SettleStage.vue';
import PaymentTimeline from './components/PaymentTimeline.vue';
import ExpenseForm from './components/ExpenseForm.vue';
import ExpenseList from './components/ExpenseList.vue';
import BalanceBoard from './components/BalanceBoard.vue';
import PaymentForm from './components/PaymentForm.vue';
import PeopleCount from './components/PeopleCount.vue';
import ShareDialog from './components/ShareDialog.vue';
import WhoDialog from './components/WhoDialog.vue';
import { summaryText } from './domain/breakdown';
import { inviteLink, isInvite, readInvite, type Invite } from './store/invite';

const props = defineProps<{ app: App }>();
const { store } = props.app;

// A new version waits to be asked, so a reload never wipes a half-typed expense.
const { needRefresh, updateServiceWorker } = useRegisterSW();
const trip = computed(() => store.active());

const tabs = [
  { id: 'settle', label: 'Settle up', icon: HandCoins },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'balances', label: 'Balances', icon: Scale },
] as const;
const tab = ref<(typeof tabs)[number]['id']>('settle');

const net = computed(() => (trip.value ? balances(trip.value) : new Map<string, number>()));
const payments = computed(() => settle(net.value));
const total = computed(() => trip.value?.expenses.reduce((sum, e) => sum + e.amount, 0) ?? 0);
const outstanding = computed(() => payments.value.reduce((sum, p) => sum + p.amount, 0));
const progress = computed(() => ({
  done: trip.value?.repayments.length ?? 0,
  total: (trip.value?.repayments.length ?? 0) + payments.value.length,
}));
const nameOf = (id: string) => trip.value?.members.find((m) => m.id === id)?.name ?? '?';

const selected = ref(0);
const current = computed(() => payments.value[selected.value]);
watch(() => payments.value.length, (n) => { if (selected.value >= n) selected.value = 0; });

const editingId = ref<string>();
const editing = computed(() => trip.value?.expenses.find((e) => e.id === editingId.value));
const rail = useTemplateRef<HTMLElement>('rail');
function edit(id: string) {
  editingId.value = id;
  rail.value?.scrollIntoView({ block: 'nearest' });
}
function save(input: Omit<Expense, 'id' | 'createdAt'>, id?: string) {
  const why = store.saveExpense(input, id);
  editingId.value = undefined;
  notify(why || (id ? 'Changes saved' : 'Expense added'));
}

const toast = ref<{ text: string; undo?: () => void }>();
let timer: number | undefined;
function notify(text: string, undo?: () => void) {
  toast.value = { text, undo };
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { toast.value = undefined; }, undo ? 8000 : 2500);
}
function undo() {
  toast.value?.undo?.();
  toast.value = undefined;
}

const drawer = ref(false);
const renaming = ref(false);
const newName = ref('');
watch(() => store.state.activeId, () => {
  selected.value = 0;
  editingId.value = undefined;
  renaming.value = false;
});
function startRename() {
  newName.value = trip.value!.name;
  renaming.value = true;
}
function rename() {
  store.renameTrip(newName.value);
  renaming.value = false;
}
function removeTrip() {
  const { id, name } = trip.value!;
  notify(`Deleted ${name}`, store.deleteTrip(id));
}

const paying = ref(false);
watch(() => [store.state.activeId, tab.value].join(), () => { paying.value = false; });

function record(p: Payment) {
  const added = store.markPaid(p);
  paying.value = false;
  if (!added) return notify('That payment could not be recorded');
  notify(`${nameOf(p.from)} paid ${nameOf(p.to)} ${formatBaht(p.amount)}`, () => { store.undoRepayment(added); });
}
function unpay(id: string) {
  notify('Payment removed', store.undoRepayment(id));
}

const me = computed(() => store.me());
const meName = computed(() => (me.value ? nameOf(me.value) : ''));

/** Whose breakdown is open on the Balances view. */
const openPerson = ref('');
watch(() => store.state.activeId, () => { openPerson.value = ''; });
watch(tab, (now) => { if (now === 'balances' && !openPerson.value) openPerson.value = me.value ?? ''; });
function why(id: string) {
  openPerson.value = id;
  tab.value = 'balances';
}

const sharing = ref<{ title: string; text: string; note?: string }>();
function shareSummary(memberId?: string) {
  sharing.value = {
    title: memberId ? `Share ${nameOf(memberId)}'s breakdown` : 'Share the summary',
    text: summaryText(trip.value!, memberId),
  };
}
async function invite() {
  const { id, name } = trip.value!;
  const ops = store.invitable(id);
  if (!ops) return notify('The sample trip cannot be shared. Create your own trip first.');
  try {
    const link = await inviteLink(ops, `${location.origin}${location.pathname}`);
    sharing.value = {
      title: `Invite people to ${name}`,
      text: link,
      note: 'Anyone with this link can read the trip. It is a copy as of now: to pass on later changes, send a new link.'
        + (link.length > 9000 ? ' This one is long, so some chat apps may cut it off.' : ''),
    };
  } catch {
    notify('This browser cannot make invite links');
  }
}
function shared(message: string) {
  sharing.value = undefined;
  notify(message);
}

/** "Who are you?", for the open trip or for one arriving by link. */
const choosing = ref(false);
const invitation = ref<Invite>();
const whoError = ref('');

async function openLink() {
  if (!isInvite(location.hash)) return;
  const found = await readInvite(location.hash);
  // Drop the link from the address bar so a reload does not ask again.
  history.replaceState(null, '', location.pathname + location.search);
  if (!found) return notify('That invite link is damaged or incomplete');
  sharing.value = undefined;
  choosing.value = false;
  const mine = store.state.me[found.trip.id];
  if (!mine) {
    invitation.value = found;
    return;
  }
  await accept(found);
  notify(`${found.trip.name} is up to date`);
}
async function accept(found: Invite) {
  try {
    await store.join(found.trip.id, found.ops);
    return true;
  } catch {
    notify('Could not save the trip on this device');
    return false;
  }
}
openLink();
window.addEventListener('hashchange', openLink);
onBeforeUnmount(() => window.removeEventListener('hashchange', openLink));

function closeWho() {
  choosing.value = false;
  invitation.value = undefined;
  whoError.value = '';
}
/** Joining only happens once someone says who they are, so closing adds nothing. */
async function pickMe(memberId: string) {
  if (invitation.value && !(await accept(invitation.value))) return;
  store.setMe(store.state.activeId, memberId);
  closeWho();
  notify(`You are ${nameOf(memberId)}`);
}
async function addMe(name: string) {
  if (invitation.value) {
    if (!(await accept(invitation.value))) return;
    invitation.value = undefined;
    choosing.value = true;
  }
  whoError.value = store.addMember(name);
  if (!whoError.value) await pickMe(trip.value!.members.at(-1)!.id);
}

const theme = ref(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
watch(theme, (value) => {
  document.documentElement.dataset.theme = value;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value === 'dark' ? '#111929' : '#f4ebe0');
}, { immediate: true });
function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('jugbaht:theme', theme.value); } catch { /* not saved */ }
}

const firstTrip = ref('');
const firstPeople = ref(2);
function startTrip() {
  if (!store.addTrip(firstTrip.value, firstPeople.value)) firstTrip.value = '';
}
function renameMember(id: string, name: string) {
  const why = store.renameMember(id, name);
  if (why) notify(why);
}
</script>

<template>
  <div class="app" @keydown.esc="drawer = false">
    <header class="top">
      <button type="button" class="icon-btn menu" aria-label="Show trips" :aria-expanded="drawer" @click="drawer = !drawer"><Menu :size="20" /></button>
      <p class="brand"><img src="/favicon.svg" alt="" width="28" height="28" />Jug<mark>Baht</mark></p>
      <nav class="tabs" aria-label="Views">
        <button
          v-for="t in tabs" :key="t.id" type="button" :class="{ 'is-on': tab === t.id }"
          :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id"
        ><component :is="t.icon" :size="16" aria-hidden="true" />{{ t.label }}</button>
      </nav>
      <AppStatus :app="app" />
      <button type="button" class="btn theme" :aria-label="theme === 'dark' ? 'Use light theme' : 'Use dark theme'" @click="toggleTheme">
        <component :is="theme === 'dark' ? Sun : Moon" :size="16" />
      </button>
    </header>

    <div class="body">
      <div v-if="drawer" class="backdrop" @click="drawer = false" />
      <aside class="sidebar" :class="{ 'is-open': drawer }">
        <TripSidebar :store="store" :progress="progress" @picked="drawer = false" />
      </aside>

      <main v-if="trip" class="main">
        <section class="card sheet">
          <div class="title">
            <form v-if="renaming" class="rename" @submit.prevent="rename">
              <input v-model="newName" class="field" maxlength="40" aria-label="Trip name" autofocus @keydown.esc="renaming = false" />
              <button type="submit" class="btn btn--pop">Save name</button>
            </form>
            <template v-else>
              <h1>{{ trip.name }}</h1>
              <button type="button" class="icon-btn" aria-label="Rename trip" @click="startRename"><Pencil :size="15" /></button>
              <button type="button" class="icon-btn" aria-label="Delete trip" @click="removeTrip"><Trash2 :size="15" /></button>
            </template>
          </div>
          <div class="pills">
            <span class="pill pill--orange">{{ trip.members.length }} {{ trip.members.length === 1 ? 'person' : 'people' }}</span>
            <span class="pill pill--mint">{{ trip.expenses.length }} {{ trip.expenses.length === 1 ? 'expense' : 'expenses' }}</span>
            <button v-if="trip.members.length" type="button" class="pill pill--violet" @click="choosing = true">
              <UserRound :size="13" aria-hidden="true" />{{ meName ? `You are ${meName}` : 'Who are you?' }}
            </button>
          </div>

          <div class="send">
            <button type="button" class="btn" :disabled="!trip.expenses.length" @click="shareSummary()"><Send :size="14" aria-hidden="true" />Share summary</button>
            <button type="button" class="btn" @click="invite"><Link :size="14" aria-hidden="true" />Invite</button>
          </div>

          <dl class="chips">
            <div><dt>Total spent</dt><dd>{{ formatBaht(total) }}</dd></div>
            <div><dt>Average each</dt><dd>{{ formatBaht(trip.members.length ? Math.round(total / trip.members.length) : 0) }}</dd></div>
            <div :class="outstanding ? 'warn' : 'good'"><dt>Left to settle</dt><dd>{{ formatBaht(outstanding) }}</dd></div>
          </dl>

          <div class="stage" :class="`stage--${tab}`">
            <template v-if="tab === 'settle'">
              <div v-if="trip.members.length < 2" class="blank">
                <p>Add the people on this trip to set up the board.</p>
                <button type="button" class="btn btn--pop open-trips" @click="drawer = true">Add people</button>
              </div>
              <template v-else>
                <SettleStage class="board" :members="trip.members" :net="net" :payments="payments" :selected="selected" @select="selected = $event" @rename="renameMember" @why="why" />
                <PaymentForm
                  v-if="paying" :key="`${trip.id}:${selected}`" :members="trip.members" :net="net" :suggested="current"
                  @save="record" @cancel="paying = false"
                />
                <div v-else class="now">
                  <template v-if="current">
                    <p aria-live="polite"><strong>{{ nameOf(current.from) }}</strong> pays <strong>{{ nameOf(current.to) }}</strong> {{ formatBaht(current.amount) }}</p>
                    <button type="button" class="btn" @click="paying = true">Other amount</button>
                    <button type="button" class="btn btn--pop" @click="record(current)"><Check :size="16" aria-hidden="true" />Mark as paid</button>
                  </template>
                  <template v-else>
                    <p>{{ trip.expenses.length ? 'Everyone is square.' : 'Add an expense to see who pays whom.' }}</p>
                    <button type="button" class="btn" @click="paying = true">Record a payment</button>
                  </template>
                </div>
              </template>
            </template>
            <ExpenseList
              v-else-if="tab === 'expenses'" :expenses="trip.expenses" :name-of="nameOf" :member-count="trip.members.length"
              @edit="edit" @remove="notify('Expense deleted', store.deleteExpense($event))"
            />
            <BalanceBoard v-else v-model:open="openPerson" :trip="trip" :net="net" :me="me" @share="shareSummary" />
          </div>
        </section>

        <PaymentTimeline
          v-if="tab === 'settle' && progress.total" :paid="trip.repayments" :pending="payments" :selected="selected" :name-of="nameOf"
          @select="selected = $event" @undo="unpay"
        />
      </main>

      <main v-else class="main">
        <form class="card sheet start" @submit.prevent="startTrip">
          <h1>Start a trip</h1>
          <p class="muted">Name it and say how many came. You can rename everyone later.</p>
          <input v-model="firstTrip" class="field" maxlength="40" aria-label="Trip name" placeholder="Trip name" />
          <PeopleCount v-model="firstPeople" />
          <button type="submit" class="btn btn--pop">Create trip</button>
        </form>
      </main>

      <aside v-if="trip" ref="rail" class="rail">
        <ExpenseForm :key="trip.id" :trip-id="trip.id" :me="me" :members="trip.members" :editing="editing" @save="save" @cancel="editingId = undefined" />
      </aside>
    </div>

    <ShareDialog v-if="sharing" v-bind="sharing" @close="sharing = undefined" @done="shared" />
    <WhoDialog
      v-if="invitation" :title="`Join ${invitation.trip.name}`" :members="invitation.trip.members" :error="whoError"
      @pick="pickMe" @add="addMe" @close="closeWho"
    />
    <WhoDialog
      v-else-if="choosing && trip" :title="`Who are you on ${trip.name}?`" :members="trip.members" :me="me" :error="whoError"
      @pick="pickMe" @add="addMe" @close="closeWho"
    />

    <div v-if="needRefresh" class="update card" role="alert">
      <span>A new version is ready.</span>
      <button type="button" class="btn btn--pop" @click="updateServiceWorker()">Reload</button>
    </div>

    <div class="toast-slot" role="status">
      <div v-if="toast" class="toast">
        <span>{{ toast.text }}</span>
        <button v-if="toast.undo" type="button" class="btn" @click="undo">Undo</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app { display: flex; flex-direction: column; height: 100dvh; }

.top { display: flex; align-items: center; gap: 14px; flex: none; height: 62px; padding: 0 18px; border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 9px; margin: 0; width: 248px; font-size: 17px; font-weight: 800; }
mark { margin-left: -9px; padding: 0 2px; color: inherit; background: linear-gradient(transparent 58%, var(--green-2) 58%); }
.tabs { display: flex; gap: 12px; }
.tabs button { display: inline-flex; align-items: center; gap: 9px; height: 34px; padding: 0 18px; border: 1.5px solid transparent; border-radius: 8px; background: none; color: var(--ink-2); font-size: 14px; font-weight: 600; white-space: nowrap; }
.tabs button.is-on { border-color: var(--ink); background: var(--green); box-shadow: var(--pop-shadow); color: var(--ink); }
.theme { width: 38px; padding: 0; flex: none; }
.menu, .open-trips { display: none; }

.body { display: grid; grid-template-columns: 280px minmax(0, 1fr) 360px; grid-template-rows: minmax(0, 1fr); gap: 12px; flex: 1; min-height: 0; }
.sidebar { min-height: 0; }
.main { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; padding: 12px 0; }
.rail { min-height: 0; overflow: auto; padding: 12px 14px 12px 0; }
.backdrop { display: none; }

.sheet { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto auto minmax(0, 1fr); gap: 10px 12px; flex: 1; min-height: 0; padding: 12px; background: var(--sheet); }
.title { display: flex; align-items: center; gap: 4px; min-width: 0; padding-left: 4px; }
h1 { margin-right: 6px; min-width: 0; font-size: 25px; font-weight: 800; line-height: 1.2; overflow-wrap: anywhere; }
.rename { display: flex; gap: 8px; flex: 1; }
.pills { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; }

.send { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
.send .btn { min-height: 32px; font-size: 12px; }
button.pill { cursor: pointer; }
.chips { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
.chips div { position: relative; min-width: 122px; padding: 5px 12px 6px; border: 1px solid var(--line-strong); border-radius: 9px; background: var(--field); }
.chips .warn::before, .chips .good::before { content: ''; position: absolute; left: -1px; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--warn); }
.chips .good::before { background: var(--good); }
dt { color: var(--muted); font-size: 11px; font-weight: 700; }
dd { margin: 0; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }

.stage { grid-column: 1 / -1; display: flex; flex-direction: column; min-height: 0; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background-color: var(--paper-2); }
.stage--settle {
  background-image:
    linear-gradient(30deg, transparent 49%, var(--grid) 50%, transparent 51%),
    linear-gradient(-30deg, transparent 49%, var(--grid) 50%, transparent 51%);
  background-size: 48px 28px;
}
.board { flex: 1; min-height: 0; }
.now { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; flex: none; padding: 9px 12px; border-top: 1px solid var(--line); background: var(--card); }
.now p { flex: 1; min-width: 180px; font-size: 13.5px; }
.blank { margin: auto; padding: 32px; text-align: center; display: flex; flex-direction: column; gap: 14px; align-items: center; }

.start { display: flex; flex: none; flex-direction: column; gap: 12px; width: min(420px, 100%); margin: 40px auto; padding: 24px; }

.update { position: fixed; right: 14px; bottom: 14px; z-index: 55; display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 14px; border: 1.5px solid var(--ink); font-weight: 700; }
.toast-slot { position: fixed; left: 0; right: 0; top: 70px; display: flex; justify-content: center; pointer-events: none; z-index: 60; }
.toast { display: flex; align-items: center; gap: 14px; margin: 0 12px; padding: 9px 9px 9px 16px; min-height: 52px; border: 1.5px solid var(--ink); border-radius: 10px; background: var(--field); box-shadow: var(--pop-shadow), 0 12px 30px -12px #0006; font-weight: 700; pointer-events: auto; }
.toast span { padding-right: 6px; }

@media (max-width: 1140px) {
  .body { grid-template-columns: minmax(0, 1fr) 320px; padding-left: 12px; }
  .menu { display: inline-grid; }
  .open-trips { display: inline-flex; }
  .brand { width: auto; }
  .sidebar { position: fixed; inset: 0 auto 0 0; z-index: 50; width: min(320px, 88vw); background: var(--paper); border-right: 1.5px solid var(--ink); visibility: hidden; transform: translateX(-105%); transition: transform .34s cubic-bezier(.2, .7, .2, 1), visibility 0s .34s; }
  .sidebar.is-open { visibility: visible; transform: none; transition: transform .34s cubic-bezier(.2, .7, .2, 1); }
  .backdrop { display: block; position: fixed; inset: 0; z-index: 45; background: #3a2c1c55; }
  .tabs button { padding: 0 12px; }
}

@media (max-width: 800px) {
  .app { height: auto; min-height: 100dvh; }
  .top { flex-wrap: wrap; height: auto; padding: 10px 12px; gap: 10px; }
  .tabs { order: 3; width: 100%; gap: 6px; }
  .tabs button { flex: 1; justify-content: center; padding: 0 4px; gap: 6px; font-size: 12.5px; }
  .body { display: flex; flex-direction: column; padding: 0 12px 90px; }
  .main { flex: none; padding-bottom: 0; }
  .rail { padding: 0; overflow: visible; }
  .sheet { flex: none; }
  .title, .pills { grid-column: 1 / -1; }
  .pills { justify-content: flex-start; }
  .send .btn { flex: 1; }
  .stage { overflow: hidden; }
  .stage--settle .board { flex: none; height: 440px; }
}
</style>
