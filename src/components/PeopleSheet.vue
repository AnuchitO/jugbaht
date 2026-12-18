<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { ChevronLeft, ChevronRight, Link, Plus, X } from '@lucide/vue';
import { colorAt } from '../colors';
import { formatBaht } from '../domain/money';
import { NAME_LIMITS } from '../domain/ops';
import { isPlaceholder, type Store } from '../store/trips';
import Modal from './Modal.vue';

/**
 * Who is on the trip, in three plain screens that never share a page: the list, one person, adding someone.
 * Whichever one is showing has a single job.
 */
const props = defineProps<{ store: Store; net?: Map<string, number>; focus?: string }>();
const emit = defineEmits<{ close: []; invite: []; added: [id: string] }>();

const trip = computed(() => props.store.active());
const mine = computed(() => props.store.me());
const error = ref('');
const person = ref('');
const justAdded = ref<string[]>([]);
/** 'list', 'add', or a member id. */
const view = ref<string>('list');
const who = computed(() => trip.value?.members.find((m) => m.id === view.value));
function go(to: string) {
  view.value = to;
  error.value = '';
  nextTick(() => document.querySelector<HTMLInputElement>('dialog input')?.focus());
}
onMounted(() => {
  if (props.focus === '+add') go('add');
  else if (props.focus) go(props.focus);
});

/** How each person stands, once there is something to stand on. */
function standing(id: string): { text: string; tone: 'gets' | 'owes' | 'even' } | undefined {
  if (!trip.value?.expenses.length) return undefined;
  const n = props.net?.get(id) ?? 0;
  if (n > 0) return { text: `gets ${formatBaht(n)}`, tone: 'gets' };
  if (n < 0) return { text: `owes ${formatBaht(-n)}`, tone: 'owes' };
  return { text: 'all settled', tone: 'even' };
}

/** A name someone has chosen is theirs; you can give them a nickname that only you see. */
const named = (name: string) => !isPlaceholder(name);
function nickname(id: string, event: Event) {
  props.store.setNickname(trip.value!.id, id, (event.target as HTMLInputElement).value);
}
function rename(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  error.value = props.store.renameMember(id, input.value);
  const now = trip.value?.members.find((m) => m.id === id)?.name ?? '';
  input.value = isPlaceholder(now) ? '' : now;
}
function add() {
  const name = person.value.trim();
  error.value = props.store.addMember(person.value);
  if (error.value) return;
  person.value = '';
  justAdded.value.push(name);
  emit('added', trip.value!.members.at(-1)!.id);
}
const isOwner = computed(() => props.store.role().owner);
const ownerId = computed(() => trip.value?.owner);
function handOver(id: string) {
  error.value = props.store.makeOwner(id);
  if (!error.value) view.value = 'list';
}
function free(id: string) {
  error.value = props.store.freeName(id);
}
const joined = (at?: string) => (at ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
function remove(id: string) {
  error.value = props.store.removeMember(id);
  if (!error.value) view.value = 'list';
}
</script>

<template>
  <Modal v-if="trip" :title="view === 'list' ? `People on ${trip.name}` : view === 'add' ? 'Add someone' : (store.nicknameOf(trip.id, who?.id ?? '') || who?.name || '')" @close="emit('close')">
    <!-- 1. The list: read it, pick someone, or choose what to do next. -->
    <template v-if="view === 'list'">
      <ul class="roster">
        <li v-for="(m, i) in trip.members" :key="m.id">
          <button type="button" class="row" @click="go(m.id)">
            <i :style="{ background: colorAt(m.slot ?? i) }" />
            <span class="who">
              <b :class="{ blank: isPlaceholder(m.name) }">{{ store.nicknameOf(trip.id, m.id) || m.name }}<em v-if="m.id === mine">you</em></b>
              <small v-if="isPlaceholder(m.name) && m.id !== mine" class="todo">No name yet</small>
              <small v-else-if="standing(m.id)" :class="standing(m.id)!.tone">{{ standing(m.id)!.text }}</small>
              <small v-else-if="m.username">@{{ m.username }}</small>
              <small v-if="m.id === ownerId" class="owner">Owner</small>
            </span>
            <ChevronRight :size="16" class="go" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <div class="foot">
        <button type="button" class="btn" @click="go('add')"><Plus :size="14" aria-hidden="true" />Add person</button>
        <button type="button" class="btn" @click="emit('invite')"><Link :size="14" aria-hidden="true" />Invite link</button>
      </div>
      <button type="button" class="btn btn--pop" data-first @click="emit('close')">Done</button>
    </template>

    <!-- 2. One person: one field, one way back. -->
    <template v-else-if="who">
      <button type="button" class="back" @click="go('list')"><ChevronLeft :size="15" aria-hidden="true" />People</button>
      <form class="one" @submit.prevent="go('list')">
        <label v-if="named(who.name) && who.id !== mine">
          <span>Nickname <em>Only you see it. Everyone else still sees {{ who.name }}{{ who.username ? ` (@${who.username})` : '' }}.</em></span>
          <input class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" :value="store.nicknameOf(trip.id, who.id)" placeholder="e.g. Dee" @change="nickname(who.id, $event)" />
        </label>
        <label v-else>
          <span>{{ who.id === mine ? 'Your name on this trip' : 'Their name' }} <em v-if="who.id === mine">{{ who.username ? `@${who.username} is your username.` : 'Only on this trip.' }}</em><em v-else>Once they join they pick their own.</em></span>
          <input class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" :value="isPlaceholder(who.name) ? '' : who.name" :placeholder="who.id === mine ? 'Your name' : who.name" @change="rename(who.id, $event)" />
        </label>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button type="submit" class="btn btn--pop">Save</button>
      </form>
      <p v-if="who.joinedAt" class="muted joined">{{ who.claimedBy ? 'Joined' : 'First joined' }} {{ joined(who.joinedAt) }}{{ who.id === ownerId ? ' · Owner' : '' }}</p>
      <button v-if="isOwner && who.id !== mine && who.id !== ownerId" type="button" class="remove neutral" @click="handOver(who.id)">Make {{ who.name }} the owner</button>
      <button v-if="isOwner && who.id !== mine && who.claimedBy" type="button" class="remove neutral" @click="free(who.id)">Free this name (their phone was lost or changed)</button>
      <button v-if="who.id !== mine" type="button" class="remove" @click="remove(who.id)"><X :size="13" aria-hidden="true" />Remove {{ who.name }} from this trip</button>
    </template>

    <!-- 3. Adding: a name and nothing else. -->
    <template v-if="view === 'add'">
      <button type="button" class="back" @click="go('list')"><ChevronLeft :size="15" aria-hidden="true" />People</button>
      <form class="one" @submit.prevent="add">
        <label>
          <span>Name <em>They can pick their own when they join.</em></span>
          <input v-model="person" class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" placeholder="e.g. Kim" />
        </label>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-else-if="justAdded.length" class="muted">Added {{ justAdded.join(', ') }}. Add another, or go back.</p>
        <button type="submit" class="btn btn--pop">Add</button>
      </form>
    </template>
  </Modal>
</template>

<style scoped>
.roster { margin: 0; padding: 2px; overflow: auto; list-style: none; }
i { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1.3px solid var(--edge); }
.row { display: flex; align-items: center; gap: 11px; width: 100%; min-height: 54px; padding: 6px 10px; border: 0; background: none; color: inherit; text-align: left; cursor: pointer; border-radius: 12px; }
.row:hover { background: var(--field); }
.who { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.25; }
.who b { overflow-wrap: anywhere; font-size: 15px; }
.who b.blank { color: var(--muted); font-weight: 600; }
.who b em { margin-left: 7px; padding: 1px 6px; border-radius: 99px; background: var(--green); color: var(--green-ink); font-style: normal; font-size: 10.5px; font-weight: 700; }
.who small { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--muted); }
.who small.gets { color: var(--green-ink); }
.who small.owes { color: var(--bad); }
.who small.todo { color: var(--ink); }
.go { flex: none; opacity: .55; }
.foot { display: flex; gap: 8px; }
.foot .btn { flex: 1; }

.back { display: inline-flex; align-self: flex-start; align-items: center; gap: 2px; padding: 4px 6px 4px 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.back:hover { color: var(--ink); }
.one { display: flex; flex-direction: column; gap: 12px; }
.one label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 700; }
.one label em { display: block; font-style: normal; font-weight: 500; color: var(--muted); font-size: 12px; }
.who small.owner { color: var(--ink); }
.joined { margin: 0; font-size: 12px; }
.remove.neutral { color: var(--ink); }
.remove { display: inline-flex; align-self: flex-start; align-items: center; gap: 5px; padding: 6px 0; border: 0; background: none; color: var(--bad); font: inherit; font-size: 13px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
</style>
