<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import {
  ChevronLeft, ChevronRight, Ellipsis, HandCoins, Link, Menu, Moon, Pencil, Plus, Send, Sun, Trash2, UserRound, UserRoundCog, X, LogOut,
} from '@lucide/vue';
import { balances, settle } from './domain/settle';
import { colorAt } from './colors';
import { formatBaht } from './domain/money';
import type { Expense, Payment } from './domain/types';
import { isPlaceholder, type JoinReport } from './store/trips';
import { useRegisterSW } from 'virtual:pwa-register/vue';
import type { App } from './store/boot';
import AppStatus from './components/AppStatus.vue';
import SyncDot from './components/SyncDot.vue';
import TripSidebar from './components/TripSidebar.vue';
import SettleUp from './components/SettleUp.vue';
import { SAMPLE_ID } from './store/sample';
import ExpenseForm from './components/ExpenseForm.vue';
import ExpenseList from './components/ExpenseList.vue';
import NewTripForm from './components/NewTripForm.vue';
import PeopleSheet from './components/PeopleSheet.vue';
import TripPeople from './components/TripPeople.vue';
import ProfileDialog from './components/ProfileDialog.vue';
import ShareDialog from './components/ShareDialog.vue';
import WhoDialog from './components/WhoDialog.vue';
import HistorySheet from './components/HistorySheet.vue';
import IncludeDialog from './components/IncludeDialog.vue';
import Modal from './components/Modal.vue';
import { summaryText } from './domain/breakdown';
import { ApiError } from './store/api';
import { fromOps, inviteLink, inviteToken, isInvite, isTokenLink, readInvite, tokenLink, type Invite } from './store/invite';

const props = defineProps<{ app: App }>();
const { store } = props.app;

// A new version waits to be asked, so a reload never wipes a half-typed expense.
const { needRefresh, updateServiceWorker } = useRegisterSW();
const trip = computed(() => store.active());

/** The trip is its expenses; settling up opens over it and has a way back. */
const tab = ref<'expenses' | 'settle'>('expenses');

const net = computed(() => (trip.value ? balances(trip.value) : new Map<string, number>()));
const payments = computed(() => settle(net.value));
const total = computed(() => trip.value?.expenses.reduce((sum, e) => sum + e.amount, 0) ?? 0);
/** The trip as this device shows it: a nickname you gave someone replaces the name they chose. */
const shown = computed(() => {
  const t = trip.value;
  if (!t) return undefined;
  const sample = t.id === SAMPLE_ID && store.state.myName;
  return {
    ...t,
    members: t.members.map((m) => {
      // In the sample trip you are its first person, under your own name.
      if (sample && m.id === me.value) return { ...m, name: store.state.myName, username: store.state.myName, realName: undefined as string | undefined };
      const nick = store.nicknameOf(t.id, m.id);
      return nick ? { ...m, name: nick, realName: m.name } : { ...m, realName: undefined as string | undefined };
    }),
  };
});
/** What this trip's expenses were called and when, newest first, to suggest names. */
const pastTitles = computed(() => [...(trip.value?.expenses ?? [])]
  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  .map((e) => ({ title: e.title.trim(), at: e.createdAt }))
  .filter((e) => e.title && e.title !== 'Expense'));
const nameOf = (id: string) => shown.value?.members.find((m) => m.id === id)?.name ?? '?';

/*
 * On a phone there are two screens (your trips, one trip) and the expense form
 * opens over the trip. Each step is a history entry, so Back works.
 */
const query = window.matchMedia('(max-width: 800px)');
const phone = ref(query.matches);
const screen = ref<'home' | 'trip'>(history.state?.screen === 'trip' ? 'trip' : 'home');
const sheet = ref(!!history.state?.sheet);
const form = useTemplateRef<InstanceType<typeof ExpenseForm>>('form');
const blocked = computed(() => phone.value && sheet.value);

function showTrip() {
  drawer.value = false;
  if (phone.value && history.state?.screen !== 'trip') history.pushState({ screen: 'trip' }, '');
  screen.value = 'trip';
}
function goHome() {
  if (history.state?.screen === 'trip') history.back();
  else screen.value = 'home';
}
async function openSheet() {
  if (phone.value && !sheet.value) {
    history.pushState({ screen: 'trip', sheet: true }, '');
    sheet.value = true;
  }
  await nextTick();
  // Editing is usually a quick fix to one share, so keep the keyboard down.
  if (!editingId.value) form.value?.focus();
}
function closeSheet() {
  editingId.value = undefined;
  if (sheet.value && history.state?.sheet) history.back();
  sheet.value = false;
}
/** While a field has the keyboard, the way back steps aside: the keyboard needs the room more. */
const typing = ref(false);
const isField = (el: EventTarget | null) => el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
function openSettle() {
  if (phone.value && history.state?.screen === 'trip' && !history.state?.settle) history.pushState({ screen: 'trip', settle: true }, '');
  tab.value = 'settle';
}
function closeSettle() {
  if (history.state?.settle) history.back();
  tab.value = 'expenses';
}
function onPop() {
  // A dialog belongs to the screen it was opened on.
  sharing.value = undefined;
  people.value = undefined;
  profile.value = false;
  deleting.value = false;
  creating.value = false;
  more.value = false;
  screen.value = history.state?.screen === 'trip' ? 'trip' : 'home';
  tab.value = history.state?.settle ? 'settle' : 'expenses';
  sheet.value = !!history.state?.sheet;
  if (!sheet.value) editingId.value = undefined;
}
const onResize = () => { phone.value = query.matches; };
window.addEventListener('popstate', onPop);
query.addEventListener('change', onResize);
onBeforeUnmount(() => {
  window.removeEventListener('popstate', onPop);
  query.removeEventListener('change', onResize);
});

const editingId = ref<string>();
/** The step of the expense when the form opened: an edit says it began here, so a simultaneous edit by someone else can be merged. */
const editingBase = ref<string>();
/** What others did to it since this person last looked; said once inside the form. */
const editNews = ref<ReturnType<typeof store.news>>();
const showHistory = ref(false);
const editSteps = computed(() => { void store.state.trips; return editingId.value ? store.history(editingId.value) : []; });
function restoreVersion(opId: string) {
  const id = editingId.value;
  if (!id) return;
  const why = store.restoreVersion(id, opId);
  showHistory.value = false;
  closeSheet();
  notify(why || 'Went back to that version');
}
function takeBack(opId: string, field: Parameters<typeof store.restorePart>[2]) {
  const id = editingId.value;
  if (!id) return;
  const why = store.restorePart(id, opId, field);
  closeSheet();
  notify(why || 'Put your version back');
}
const marks = computed(() => { void store.state.trips; void store.state.seen; return store.marks(); });
watch(() => trip.value?.id, (id) => { if (id) store.catchUp(id); }, { immediate: true });
const editing = computed(() => trip.value?.expenses.find((e) => e.id === editingId.value));
function edit(id: string) {
  editingBase.value = store.revision(id);
  editNews.value = store.news(id);
  store.markSeen(id);
  editingId.value = id;
  openSheet();
}
function save(input: Omit<Expense, 'id' | 'createdAt'>, id?: string) {
  const old = id ? trip.value?.expenses.find((e) => e.id === id) : undefined;
  const before = old && (JSON.parse(JSON.stringify(old)) as Expense);
  const why = store.saveExpense(input, id, editingBase.value);
  closeSheet();
  if (why) return notify(why);
  if (!before) return notify('Expense added');
  const tripId = store.state.activeId;
  notify(`Saved changes to “${input.title.trim() || 'Expense'}”`, () => {
    store.select(tripId);
    const { id: was, createdAt: _, ...rest } = before;
    store.saveExpense(rest, was, store.revision(was));
  });
}

const toast = ref('');
/** Every action that can still be taken back, newest last. Other messages never remove one. */
const undos = ref<{ text: string; run: () => void; key?: string; trip?: string }[]>([]);
let timer: number | undefined;
let undoTimer: number | undefined;
const holdUndo = () => window.clearTimeout(undoTimer);
function expireUndo() {
  holdUndo();
  undoTimer = window.setTimeout(() => { undos.value = []; }, 20_000);
}
/** `key` names what the undo is about, so taking that thing back some other way retires it. */
function notify(text: string, undo?: () => void, key?: string, trip = store.state.activeId) {
  if (undo) {
    undos.value.push({ text, run: undo, key, trip });
    toast.value = '';
    expireUndo();
    return;
  }
  toast.value = text;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { toast.value = ''; }, Math.max(2500, text.length * 70));
}
function undo() {
  once(() => {
    const last = undos.value.pop();
    if (!last) return;
    if (last.trip && last.trip !== store.state.activeId && store.state.trips.some((t) => t.id === last.trip)) store.select(last.trip);
    last.run();
  });
}
const retire = (key: string) => { undos.value = undos.value.filter((u) => u.key !== key); };
window.addEventListener('keydown', (e) => {
  const typing = (e.target as HTMLElement | null)?.closest('input, textarea, select');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing && undos.value.length) {
    e.preventDefault();
    undo();
  }
});

/** A second tap lands on whatever slid into place, so ignore it. */
let acted = 0;
function once(action: () => void) {
  if (Date.now() - acted < 600) return;
  acted = Date.now();
  action();
}

const drawer = ref(false);
const renaming = ref(false);
const newName = ref('');
watch(() => store.state.activeId, () => {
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
const deleting = ref(false);
function removeTrip() {
  deleting.value = false;
  const { id, name } = trip.value!;
  notify(`Deleted ${name}`, store.deleteTrip(id), undefined, id);
  if (phone.value) goHome();
}

/** Take the trip off this phone. Everyone else keeps it, and an invite link brings it back. */
function leave() {
  const { id, name } = trip.value!;
  const result = store.leaveTrip(id);
  if (typeof result === 'string') return notify(result);
  // The server is told once the undo window has passed, so Undo still works.
  let undone = false;
  notify(`You left ${name}`, () => { undone = true; result(); }, undefined, id);
  window.setTimeout(() => { if (!undone) props.app.api?.leave(id).catch(() => { /* still hidden here; the server keeps the trip for you */ }); }, 20_500);
  if (phone.value) goHome();
}

const who = (id: string) => (id === me.value ? 'you' : nameOf(id));
function record(p: Payment) {
  const added = store.markPaid(p);
  if (!added) return notify('That payment could not be recorded');
  const payer = p.from === me.value ? 'You' : nameOf(p.from);
  notify(`${payer} paid ${who(p.to)} ${formatBaht(p.amount)}`, () => { store.undoRepayment(added); }, `pay:${added}`);
}
function unpay(id: string) {
  retire(`pay:${id}`);
  const r = trip.value?.repayments.find((x) => x.id === id);
  notify(r ? `Removed payment ${nameOf(r.from)} to ${nameOf(r.to)} ${formatBaht(r.amount)}` : 'Payment removed', store.undoRepayment(id));
}
function removeExpense(id: string) {
  const title = trip.value?.expenses.find((e) => e.id === id)?.title ?? 'expense';
  notify(`Deleted “${title}”`, store.deleteExpense(id));
}

const me = computed(() => store.me());
const meName = computed(() => (me.value ? nameOf(me.value) : ''));

/** Whose breakdown is open under Settle up. */
const openPerson = ref('');
watch(() => store.state.activeId, () => { openPerson.value = ''; tab.value = 'expenses'; });

/** Where you stand, with names: the first thing anyone opens a trip to find out. */
const standing = computed(() => {
  if (!me.value || !trip.value?.expenses.length) return undefined;
  const names = (ids: string[]) => ids.map(nameOf).join(', ');
  const sum = (list: Payment[]) => list.reduce((n, p) => n + p.amount, 0);
  const incoming = payments.value.filter((p) => p.to === me.value);
  const outgoing = payments.value.filter((p) => p.from === me.value);
  if (incoming.length) return {
    tone: 'good', amount: formatBaht(sum(incoming)),
    text: incoming.length === 1 ? `${nameOf(incoming[0]!.from)} owes you` : `${incoming.length} people owe you`,
    detail: incoming.length > 1 ? names(incoming.map((p) => p.from)) : '',
  };
  if (outgoing.length) return {
    tone: 'warn', amount: formatBaht(sum(outgoing)),
    text: outgoing.length === 1 ? `You owe ${nameOf(outgoing[0]!.to)}` : `You owe ${outgoing.length} people`,
    detail: outgoing.length > 1 ? names(outgoing.map((p) => p.to)) : '',
  };
  return { tone: 'good', amount: '', text: 'You’re all settled', detail: '' };
});

/** Everything you do to a trip now and then, out of the way of what you do all the time. */
const more = ref(false);
function pickMore(action: () => void) {
  more.value = false;
  action();
}

const creating = ref(false);
/** The people sheet: 'new' straight after creating a trip. */
const people = ref<'open'>();
/** The person to land on when the list opens from their chip. */
const focusPerson = ref<string>();
function nameThem(id: string) { focusPerson.value = id; people.value = 'open'; }
/** Straight to the "Add someone" box. */
function addPerson() { focusPerson.value = '+add'; people.value = 'open'; }
const profile = ref(false);
function created() {
  creating.value = false;
  tab.value = 'expenses';
  showTrip();
}

const sharing = ref<{ title: string; text: string; detail?: string; note?: string; linkFor?: string; revokable?: boolean }>();
function shareSummary(memberId?: string) {
  sharing.value = {
    title: memberId ? `Share ${nameOf(memberId)}'s breakdown` : 'Share the summary',
    text: summaryText(trip.value!, memberId, false),
    detail: memberId ? undefined : summaryText(trip.value!, undefined, true),
  };
}
/** With a server: a short link that the owner can turn off, and that gives access to the trip itself. */
async function serverInvite() {
  const { id, name } = trip.value!;
  if (store.invitable(id) === null) return notify('The sample trip cannot be shared. Create your own trip first.');
  try {
    // The server has to know the trip before it can invite anyone to it.
    await props.app.sync.flush();
    const { token } = await props.app.api!.invite(id);
    sharing.value = {
      title: `Send ${name} to friends`,
      text: tokenLink(token, `${location.origin}${location.pathname}`),
      linkFor: id,
      revokable: true,
      note: 'Friends open this in their browser, tap their name, and they are in. Nothing to install. Anyone with this link can join, so only send it to people on the trip. You can turn it off any time.',
    };
  } catch (e) {
    notify(e instanceof ApiError && e.status === 403 ? 'Only the trip’s owner can make invite links.' : 'Could not make a link. Check your connection and try again.');
  }
}
async function turnOffLink() {
  const id = sharing.value?.linkFor;
  if (!id) return;
  try {
    await props.app.api!.revoke(id);
    sharing.value = undefined;
    notify('That link is off. Make a new one to invite more people.');
  } catch {
    notify('Could not turn the link off. Check your connection and try again.');
  }
}
async function invite() {
  people.value = undefined;
  if (props.app.api) return serverInvite();
  const { id, name } = trip.value!;
  const changes = store.unsent(id);
  const ops = store.invitable(id);
  if (!ops) return notify('The sample trip cannot be shared. Create your own trip first.');
  try {
    const link = await inviteLink(ops, `${location.origin}${location.pathname}`);
    sharing.value = {
      title: changes ? `Send your changes to ${name}` : `Send ${name} to friends`,
      text: link,
      linkFor: id,
      note: 'Friends get their own copy. What they add stays on their phone until they send you a link back. Anyone with this link can read the trip.'
        + (link.length > 9000 ? ' This one is long, so some chat apps may cut it off.' : ''),
    };
  } catch {
    notify('This browser cannot make invite links');
  }
}
function linkSent() {
  if (sharing.value?.linkFor) store.markSent(sharing.value.linkFor);
}

const broken = ref(false);
const brokenWhy = ref('');
function changes(r: JoinReport) {
  const n = (count: number, one: string, many = `${one}s`) => (count ? `${count} ${count === 1 ? one : many}` : '');
  const parts = [
    n(r.added, 'new expense'), n(r.changed, 'changed expense'), n(r.removed, 'removed expense'),
    n(r.payments, 'payment'), n(r.people, 'new person', 'new people'), n(r.renamed, 'name change'),
  ].filter(Boolean);
  return parts.length ? `From the link: ${parts.join(', ')}` : 'Nothing new in this link';
}

/** The person just added, while asking which earlier expenses they were in. */
const including = ref('');
function offerInclude(memberId: string) {
  if (trip.value?.expenses.length) including.value = memberId;
}
function include(expenseIds: string[]) {
  store.include(including.value, expenseIds);
  including.value = '';
}

function shared(message: string) {
  sharing.value = undefined;
  notify(message === 'Copied' ? 'Copied. Paste it in the chat.' : message);
}

/** "Who are you?", for the open trip or for one arriving by link. */
const choosing = ref(false);
const invitation = ref<Invite>();
const whoError = ref('');

/** A link from the server: trade the token for the trip. Null, with the reason shown, when it fails. */
async function readTokenLink(token: string): Promise<Invite | null> {
  const api = props.app.api;
  brokenWhy.value = 'It is damaged or cut short. Ask for it again; some chat apps cut long links.';
  if (!api) {
    brokenWhy.value = 'This copy of the app is not connected to a server, so it cannot open this link.';
    return null;
  }
  try {
    const joined = await api.join(token);
    return fromOps(joined.ops, true);
  } catch (e) {
    brokenWhy.value = e instanceof ApiError && e.status === 404
      ? 'It was turned off or has run out. Ask the trip’s owner for a new one.'
      : 'We could not reach the server. Check your connection and open the link again.';
    return null;
  }
}

async function openLink() {
  if (!isInvite(location.hash) && !isTokenLink(location.hash)) return;
  const hash = location.hash;
  // Drop the link from the address bar so a reload does not ask again.
  history.replaceState(history.state, '', location.pathname + location.search);
  brokenWhy.value = 'It is damaged or cut short. Ask for it again; some chat apps cut long links.';
  const found = isTokenLink(hash) ? await readTokenLink(inviteToken(hash)) : await readInvite(hash);
  if (!found) {
    broken.value = true;
    return;
  }
  sharing.value = undefined;
  choosing.value = false;
  const mine = store.state.me[found.trip.id];
  if (!mine) {
    invitation.value = found;
    return;
  }
  const report = await accept(found);
  if (!report) return;
  showTrip();
  notify(changes(report));
}
async function accept(found: Invite) {
  try {
    const report = await store.join(found.trip.id, found.ops);
    return report;
  } catch {
    notify('Could not save the trip on this device');
    return undefined;
  }
}

/** An unnamed place a newcomer can take, so the trip does not gain an extra person. */
function spareIn(members: { id: string; name: string; slot?: number }[]) {
  return [...members].reverse().find((m) => isPlaceholder(m.name) && (m.slot ?? 0) > 0);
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
  if (invitation.value) {
    if (!(await accept(invitation.value))) return;
    showTrip();
  }
  // The place is tied to this device; if someone else already took it, say so and stay here.
  const why = store.setMe(store.state.activeId, memberId);
  if (why) { whoError.value = why; return; }
  // Taking an unnamed place puts your name on it.
  const picked = trip.value?.members.find((m) => m.id === memberId);
  if (picked && isPlaceholder(picked.name) && store.state.myName) store.renameMember(memberId, store.state.myName);
  closeWho();
  notify(`You are ${nameOf(memberId)}`);
  // Nobody has a name for you yet, so ask once rather than leave you as "Person 3".
  if (isPlaceholder(nameOf(memberId)) && !store.state.myName) profile.value = true;
}
async function addMe(name: string) {
  if (invitation.value) {
    if (!(await accept(invitation.value))) return;
    invitation.value = undefined;
    choosing.value = true;
    showTrip();
  }
  const spare = spareIn(trip.value!.members);
  if (spare) {
    whoError.value = store.renameMember(spare.id, name);
    if (!whoError.value) await pickMe(spare.id);
    return;
  }
  whoError.value = store.addMember(name);
  if (whoError.value) return;
  const added = trip.value!.members.at(-1)!.id;
  await pickMe(added);
  offerInclude(added);
}

const theme = ref(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
watch(theme, (value) => {
  document.documentElement.dataset.theme = value;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value === 'dark' ? '#121110' : '#f4ebe0');
}, { immediate: true });
function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('jugbaht:theme', theme.value); } catch { /* not saved */ }
}

function renameMember(id: string, name: string) {
  if (store.nicknameOf(store.state.activeId, id)) return store.setNickname(store.state.activeId, id, name);
  const why = store.renameMember(id, name);
  if (why) notify(why);
}
</script>

<template>
  <div class="app" :class="`on-${screen}`" @keydown.esc="drawer = false; more = false; (sheet || editingId) && closeSheet()">
    <header class="top" :inert="blocked || undefined">
      <button type="button" class="icon-btn menu" aria-label="Show trips" :aria-expanded="drawer" @click="drawer = !drawer"><Menu :size="20" /></button>
      <p class="brand"><img src="/favicon.svg" alt="" width="28" height="28" />Jug<mark>Baht</mark></p>
      <span class="gap" />
      <AppStatus :app="app" @explain="notify" />
      <button type="button" class="btn you" :aria-label="store.state.myName ? `You: ${store.state.myName}` : 'Set your name'" @click="profile = true">
        <UserRound :size="16" aria-hidden="true" /><span>{{ store.state.myName || 'Your name' }}</span>
      </button>
      <button type="button" class="btn theme" :aria-label="theme === 'dark' ? 'Use light theme' : 'Use dark theme'" @click="toggleTheme">
        <component :is="theme === 'dark' ? Sun : Moon" :size="16" />
      </button>
    </header>

    <div class="body">
      <div v-if="drawer" class="backdrop" @click="drawer = false" />
      <aside class="sidebar" :class="{ 'is-open': drawer }">
        <TripSidebar :store="store" @picked="showTrip" @create="drawer = false; creating = true" />
      </aside>

      <main v-if="trip" class="main" :inert="blocked || undefined">
        <section class="card sheet">
          <div class="title">
            <button type="button" class="icon-btn back" aria-label="Back to your trips" @click="goHome"><ChevronLeft :size="22" /></button>
            <form v-if="renaming" class="rename" @submit.prevent="rename">
              <input v-model="newName" class="field" maxlength="40" aria-label="Trip name" autofocus @keydown.esc="renaming = false" />
              <button type="submit" class="btn btn--pop">Save name</button>
            </form>
            <template v-else>
              <h1>{{ trip.name }}</h1>
              <SyncDot v-if="trip.id !== SAMPLE_ID" :app="app" />
              <div class="more">
                <button type="button" class="icon-btn" aria-label="Trip options" aria-haspopup="true" :aria-expanded="more" @click="more = !more"><Ellipsis :size="22" /></button>
                <template v-if="more">
                  <div class="more-shade" @click="more = false" />
                  <div class="more-list card">
                    <button type="button" :disabled="!trip.expenses.length" @click="pickMore(() => shareSummary())"><Send :size="16" aria-hidden="true" /><span>Share the totals<small>A summary to paste in your chat</small></span></button>
                    <button type="button" @click="pickMore(invite)"><Link :size="16" aria-hidden="true" /><span>Invite friends<small>A link so they can add expenses too</small></span></button>
                    <button type="button" @click="pickMore(startRename)"><Pencil :size="16" aria-hidden="true" /><span>Rename trip</span></button>
                    <button v-if="me" type="button" @click="pickMore(() => { choosing = true; })"><UserRoundCog :size="16" aria-hidden="true" /><span>I’m someone else</span></button>
                    <button v-if="store.role().canLeave" type="button" @click="pickMore(leave)"><LogOut :size="16" aria-hidden="true" /><span>Leave trip<small>Removes it from this phone only</small></span></button>
                    <button v-if="store.role().canDelete" type="button" class="bad" @click="pickMore(() => { deleting = true; })"><Trash2 :size="16" aria-hidden="true" /><span>Delete trip<small v-if="trip.owner">For everyone, as the owner</small></span></button>
                  </div>
                </template>
              </div>
            </template>
          </div>

          <TripPeople :key="trip.id" :members="shown!.members" :me="me" :spent="total" @person="nameThem" @add="addPerson" @open="people = 'open'" />

          <div class="standing">
            <template v-if="standing && tab !== 'settle'">
              <div class="said" :class="standing.tone">
                <span>{{ standing.text }}</span>
                <strong v-if="standing.amount">{{ standing.amount }}</strong>
                <small v-if="standing.detail" class="muted">{{ standing.detail }}</small>
              </div>
            </template>
            <button v-else-if="!me && trip.members.length" type="button" class="btn" @click="choosing = true"><UserRound :size="15" aria-hidden="true" />Who are you?</button>
            <button v-if="tab !== 'settle' && (payments.length || trip.repayments.length)" type="button" class="btn btn--pop settle-go" @click="openSettle"><HandCoins :size="16" aria-hidden="true" />Settle up</button>
          </div>


          <div v-if="tab === 'settle'" class="subhead">
            <button type="button" class="btn" @click="closeSettle"><ChevronLeft :size="16" aria-hidden="true" />Expenses</button>
          </div>

          <div class="stage" @focusin="typing = isField($event.target)" @focusout="typing = false">
            <div v-if="tab === 'expenses' && trip.members.length < 2" class="blank">
              <p>Add another person first.</p>
              <button type="button" class="btn btn--pop" @click="people = 'open'">Add people</button>
            </div>
            <ExpenseList
              v-else-if="tab === 'expenses'" :expenses="trip.expenses" :members="shown!.members" :me="me" :marks="marks"
              @edit="edit"
            />
            <SettleUp
              v-else v-model:open="openPerson" :trip="shown!" :net="net" :payments="payments" :me="me" :store="store"
              @record="(p) => once(() => record(p))" @unpay="(id) => once(() => unpay(id))"
              @share="shareSummary" @rename="renameMember" @people="people = 'open'" @done="notify"
            />
          </div>
        </section>
      </main>

      <main v-else class="main">
        <div class="card sheet start">
          <h1>Start a trip</h1>
          <p class="muted">Name it and say how many came.</p>
          <NewTripForm :store="store" @created="created" />
        </div>
      </main>

      <aside v-if="trip" class="rail" :class="{ 'is-open': sheet }" :role="blocked ? 'dialog' : undefined" :aria-modal="blocked || undefined" aria-label="Expense form">
        <button type="button" class="btn close" @click="closeSheet"><X :size="15" aria-hidden="true" />Close</button>
        <ExpenseForm ref="form" :key="trip.id" :trip-id="trip.id" :me="me" :members="shown!.members" :editing="editing" :past="pastTitles" :steps="editSteps" :news="editNews" @history="showHistory = true" @take="takeBack" @save="save" @cancel="closeSheet" @remove="(id) => once(() => { removeExpense(id); closeSheet(); })" />
      </aside>

      <div v-if="trip && !sheet && tab === 'settle' && !typing" class="fab">
        <button type="button" class="btn" @click="closeSettle"><ChevronLeft :size="18" aria-hidden="true" />Back to expenses</button>
      </div>
      <div v-if="trip && trip.members.length > 1 && !sheet && tab === 'expenses'" class="fab">
        <button type="button" class="btn btn--pop" @click="openSheet">
          <Plus :size="18" :stroke-width="3" aria-hidden="true" />Add expense
        </button>
      </div>
    </div>

    <Modal v-if="creating" title="New trip" @close="creating = false">
      <NewTripForm :store="store" @created="created" />
    </Modal>
    <PeopleSheet v-if="people" :store="store" :net="net" :focus="focusPerson" @close="people = undefined; focusPerson = undefined" @invite="invite" @added="offerInclude" />
    <ProfileDialog v-if="profile" :store="store" @close="profile = false" @saved="(name) => { profile = false; notify(`You are ${name}`); }" />
    <ShareDialog
      v-if="sharing" :title="sharing.title" :text="sharing.text" :detail="sharing.detail" :note="sharing.note"
      :revokable="sharing.revokable" @revoke="turnOffLink" @close="sharing = undefined" @done="shared" @sent="linkSent"
    />
    <IncludeDialog v-if="including && trip" :name="nameOf(including)" :expenses="trip.expenses" @add="include" @close="including = ''" />
    <HistorySheet
      v-if="showHistory && editing" :title="editing.title" :steps="editSteps" :name-of="nameOf" :mine="store.isMine"
      @restore="restoreVersion" @close="showHistory = false"
    />
    <Modal v-if="deleting && trip" :title="`Delete ${trip.name}?`" @close="deleting = false">
      <p class="muted">Its expenses and payments go with it.</p>
      <button type="button" class="btn" data-first @click="deleting = false">Keep it</button>
      <button type="button" class="btn btn--pop" @click="removeTrip">Delete trip</button>
    </Modal>
    <Modal v-if="broken" title="That link does not work" @close="broken = false">
      <p>{{ brokenWhy }}</p>
      <button type="button" class="btn btn--pop" @click="broken = false">OK</button>
    </Modal>
    <WhoDialog
      v-if="invitation" :title="`Join ${invitation.trip.name}`" :members="invitation.trip.members" :my-name="store.state.myName" :device="store.deviceId" :spare="spareIn(invitation.trip.members)?.name" :error="whoError"
      @pick="pickMe" @add="addMe" @close="closeWho"
    />
    <WhoDialog
      v-else-if="choosing && trip" :title="`Who are you on ${trip.name}?`" :members="shown!.members" :me="me" :my-name="store.state.myName" :device="store.deviceId" :spare="spareIn(trip.members)?.name" :error="whoError"
      @pick="pickMe" @add="addMe" @close="closeWho"
    />

    <div v-if="needRefresh" class="update card" role="alert">
      <span>A new version is ready.</span>
      <button type="button" class="btn btn--pop" @click="updateServiceWorker()">Reload</button>
    </div>

    <div class="toast-slot" role="status">
      <div v-if="toast" class="toast"><span>{{ toast }}</span></div>
      <div v-if="undos.length && !blocked" class="toast undo" @pointerenter="holdUndo" @pointerleave="expireUndo" @focusin="holdUndo" @focusout="expireUndo">
        <span>{{ undos.at(-1)!.text }}<small v-if="undos.length > 1" class="muted"> ({{ undos.length }})</small></span>
        <button type="button" class="btn" @click="undo">Undo</button>
        <button type="button" class="icon-btn" aria-label="Dismiss" @click="undos = []"><X :size="15" /></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app { display: flex; flex-direction: column; height: 100dvh; }

.top { display: flex; align-items: center; gap: 14px; flex: none; height: 62px; padding: 0 18px; }
.brand { display: flex; align-items: center; gap: 9px; margin: 0; width: 248px; font-size: 17px; font-weight: 800; }
mark { margin-left: -9px; padding: 0 2px; color: inherit; background: linear-gradient(transparent 58%, var(--green-2) 58%); }
.gap { flex: 1; }
.subhead { display: flex; align-items: center; gap: 12px; padding: 4px 4px 8px; }
.subhead .btn { min-height: 44px; }
.subhead h2 { font-size: 20px; font-weight: 800; }
.settle-go { min-height: 44px; justify-self: end; grid-column: 2; }
.theme { width: 38px; padding: 0; flex: none; }
.you { flex: none; max-width: 180px; }
.you span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.menu, .close, .fab, .title .back { display: none; }

.body { display: grid; grid-template-columns: 280px minmax(0, 1fr) 360px; grid-template-rows: minmax(0, 1fr); gap: 12px; flex: 1; min-height: 0; }
.sidebar { min-height: 0; }
.main { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; padding: 12px 0; }
.rail { min-height: 0; overflow: auto; padding: 12px 14px 12px 0; }
.backdrop { display: none; }

.sheet { display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; padding: 12px; background: var(--sheet); }
.title { position: relative; display: flex; align-items: center; gap: 4px; min-width: 0; padding-left: 4px; }
.title h1 { flex: 0 1 auto; }
.more { position: relative; flex: none; margin-left: auto; }
.more > .icon-btn { display: grid; place-items: center; width: 44px; height: 44px; }
.more-shade { position: fixed; inset: 0; z-index: 34; }
.more-list { position: absolute; top: calc(100% + 4px); right: 0; z-index: 35; display: flex; flex-direction: column; width: min(270px, calc(100vw - 48px)); padding: 6px; border: 1.5px solid var(--edge); background: var(--field); box-shadow: var(--pop-shadow), 0 12px 30px -12px #0006; }
.more-list button { display: flex; align-items: center; gap: 11px; min-height: 46px; padding: 6px 10px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; font-weight: 700; text-align: left; cursor: pointer; }
.more-list button:hover:not(:disabled), .more-list button:focus-visible { background: var(--paper-2); }
.more-list button:disabled { opacity: .4; cursor: default; }
.more-list button svg { flex: none; }
.more-list span { display: flex; flex-direction: column; }
.more-list small { font-size: 11px; font-weight: 500; color: var(--muted); }
.more-list .bad { color: var(--bad); }
h1 { margin-right: 6px; min-width: 0; font-size: 25px; font-weight: 800; line-height: 1.2; overflow-wrap: anywhere; }
.rename { display: flex; gap: 8px; flex: 1; }
.standing { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 2px 12px; padding: 0 4px; }
.standing > .btn { min-height: 44px; justify-self: start; }
.said { display: flex; flex-direction: column; min-width: 0; }
.said span { font-size: 13.5px; font-weight: 700; overflow-wrap: anywhere; }
.said strong { font-size: 30px; font-weight: 800; line-height: 1.15; font-variant-numeric: tabular-nums; }
.said.good strong { color: var(--green-ink); }
.said.warn strong { color: var(--bad); }
.said small { font-size: 11.5px; }
.stage { display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--paper-2); }
.stage > * { flex: none; }

.start { display: flex; flex: none; flex-direction: column; gap: 12px; width: min(420px, 100%); margin: 40px auto; padding: 24px; }

.update { position: fixed; right: 14px; bottom: 14px; z-index: 55; display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 14px; border: 1.5px solid var(--edge); font-weight: 700; }
.toast-slot { position: fixed; left: 0; right: 0; bottom: calc(88px + env(safe-area-inset-bottom)); display: flex; flex-direction: column-reverse; align-items: center; gap: 6px; pointer-events: none; z-index: 60; }
.toast.undo { width: min(420px, calc(100vw - 24px)); min-height: 48px; padding: 0 4px 0 14px; }
.toast.undo .btn { min-height: 38px; }
.toast.undo span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (min-width: 801px) { .toast-slot { flex-direction: column; align-items: flex-end; bottom: auto; top: 68px; right: 14px; left: auto; } .toast.undo { width: min(340px, calc(100vw - 28px)); } }
.blank { margin: auto; padding: 32px; text-align: center; display: flex; flex-direction: column; gap: 14px; align-items: center; }
.toast { display: flex; align-items: center; gap: 14px; margin: 0 12px; padding: 9px 9px 9px 16px; min-height: 52px; border: 1.5px solid var(--edge); border-radius: 10px; background: var(--field); box-shadow: var(--pop-shadow), 0 12px 30px -12px #0006; font-weight: 700; pointer-events: auto; }
.toast span { padding-right: 6px; }

@media (max-width: 1140px) {
  .body { grid-template-columns: minmax(0, 1fr) 320px; padding-left: 12px; }
  .menu { display: inline-grid; }
  .brand { width: auto; }
  .sidebar { position: fixed; inset: 0 auto 0 0; z-index: 50; width: min(320px, 88vw); background: var(--paper); border-right: 1.5px solid var(--edge); visibility: hidden; transform: translateX(-105%); transition: transform .34s cubic-bezier(.2, .7, .2, 1), visibility 0s .34s; }
  .sidebar.is-open { visibility: visible; transform: none; transition: transform .34s cubic-bezier(.2, .7, .2, 1); }
  .backdrop { display: block; position: fixed; inset: 0; z-index: 45; background: #3a2c1c55; }
}

@media (max-width: 800px) {
  .app { height: auto; min-height: 100dvh; }
  .top { flex-wrap: nowrap; height: auto; gap: 8px; padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 10px max(12px, env(safe-area-inset-left)); }
  .menu, .backdrop { display: none; }
  .on-trip .top { display: none; }
  .on-trip .title .back { display: inline-grid; place-items: center; flex: none; width: 40px; height: 44px; margin-left: -8px; }
  .on-trip .body { padding-top: max(10px, env(safe-area-inset-top)); }
  .title h1 { font-size: 21px; }
  .you { width: 38px; padding: 0; }
  .you span { display: none; }
  .on-home .you { width: auto; padding: 0 10px; }
  .on-home .you span { display: inline; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .brand { min-width: 0; white-space: nowrap; }
  .on-home .you svg { display: none; }
  .you, .theme { min-height: 44px; }
  .subhead { display: none; }
  .you, .theme { min-width: 44px; }
  .body { display: flex; flex-direction: column; padding: 0 max(12px, env(safe-area-inset-right)) calc(90px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }

  /* Two screens: your trips, or one trip. */
  .on-home .main, .on-home .fab, .on-trip .sidebar { display: none; }
  .sidebar, .sidebar.is-open { position: static; width: auto; visibility: visible; transform: none; transition: none; border: 0; background: none; }
  .sidebar :deep(.side) { height: auto; padding: 14px 0; }

  .main { flex: none; padding-bottom: 0; }
  /* One trip fills the screen: no card around it, and no box around the list's box. */
  .sheet { flex: none; padding: 0; border: 0; background: none; box-shadow: none; }
  .stage { overflow: visible; border: 0; background: none; }

  /* The expense form opens over the trip. */
  .rail { display: none; }
  .rail.is-open { display: flex; flex-direction: column; gap: 10px; position: fixed; inset: 0; z-index: 40; overflow: auto; overscroll-behavior: contain; padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) calc(max(12px, env(safe-area-inset-bottom)) + var(--kb, 0px)) max(12px, env(safe-area-inset-left)); background: var(--paper); }
  .close { display: inline-flex; align-self: flex-end; flex: none; }
  .rail :deep(.form) { flex: none; }
  .on-trip .fab { display: block; position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; padding: 10px max(12px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); background: var(--paper); box-shadow: 0 -10px 14px -10px rgb(0 0 0 / .28); }
  .fab .btn { width: 100%; justify-content: center; min-height: 50px; font-size: 15px; }
  .update { bottom: 84px; }
}
</style>
