<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import { ChevronDown, Link, Plus, X } from '@lucide/vue';
import { colorAt } from '../colors';
import { formatBaht } from '../domain/money';
import { NAME_LIMITS } from '../domain/ops';
import { isPlaceholder, type Store } from '../store/trips';
import Modal from './Modal.vue';

/** Who is on the trip. Shown right after creating one, and from the people button. */
const props = defineProps<{ store: Store; fresh?: boolean; net?: Map<string, number>; focus?: string }>();
const emit = defineEmits<{ close: []; invite: []; added: [id: string] }>();

const trip = computed(() => props.store.active());
const mine = computed(() => props.store.me());
const person = ref('');
const error = ref('');
const list = useTemplateRef<HTMLElement>('list');
/** Which person is open for changes: one at a time. */
const editing = ref<string>();
function toggle(id: string) {
  editing.value = editing.value === id ? undefined : id;
  error.value = '';
  if (editing.value) nextTick(() => list.value?.querySelector<HTMLInputElement>(`[data-member="${CSS.escape(id)}"] input`)?.focus());
}
/** Opened from someone's chip: land on their field, so a name can be typed at once. */
onMounted(() => nextTick(() => {
  if (props.focus === '+add') document.querySelector<HTMLInputElement>('dialog form input')?.focus();
  else if (props.focus) toggle(props.focus);
}));

/** How each person stands, once there is something to stand on. */
function standing(id: string): { text: string; tone: 'gets' | 'owes' | 'even' } | undefined {
  if (props.fresh || !trip.value?.expenses.length) return undefined;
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
/** Enter moves to the next name. */
function next(event: KeyboardEvent) {
  if (event.isComposing) return;
  const inputs = [...list.value!.querySelectorAll('input')];
  const at = inputs.indexOf(event.target as HTMLInputElement);
  if (inputs[at + 1]) inputs[at + 1]!.focus();
  else (event.target as HTMLInputElement).blur();
}
function add() {
  error.value = props.store.addMember(person.value);
  if (error.value) return;
  person.value = '';
  emit('added', trip.value!.members.at(-1)!.id);
}
</script>

<template>
  <Modal v-if="trip" :title="fresh ? `Who is coming to ${trip.name}?` : `People on ${trip.name}`" @close="emit('close')">
    <p v-show="!editing" class="muted hint">{{ fresh ? 'Type names now, or skip and do it later.' : 'People pick their own name when they join. You can add a nickname that only you see.' }}</p>
    <!-- Setting up a new trip: just names to fill in, one after another. -->
    <ul v-if="fresh" ref="list" class="fill">
      <li v-for="(m, i) in trip.members" :key="m.id" :data-member="m.id">
        <i :style="{ background: colorAt(m.slot ?? i) }" />
        <input
          class="field" :maxlength="NAME_LIMITS.member" enterkeyhint="next" autocomplete="off" data-1p-ignore data-lpignore="true" :value="isPlaceholder(m.name) ? '' : m.name"
          :data-first="i === 0 ? '' : undefined" :placeholder="m.id === mine ? 'Your name' : m.name" :aria-label="m.id === mine ? 'Your name on this trip' : `Name of ${m.name}`"
          @change="rename(m.id, $event)" @keydown.enter.prevent="next"
        />
        <small v-if="m.id === mine">you</small>
        <button v-else type="button" class="icon-btn" :aria-label="`Remove ${m.name}`" @click="error = store.removeMember(m.id)"><X :size="15" /></button>
      </li>
    </ul>
    <!-- Afterwards: a person reads as a person. Tap one to change only that one. -->
    <ul v-else ref="list" class="roster">
      <li v-for="(m, i) in trip.members" :key="m.id" :data-member="m.id" :class="{ open: editing === m.id }">
        <button type="button" class="row" :aria-expanded="editing === m.id" @click="toggle(m.id)">
          <i :style="{ background: colorAt(m.slot ?? i) }" />
          <span class="who">
            <b :class="{ blank: isPlaceholder(m.name) }">{{ store.nicknameOf(trip.id, m.id) || m.name }}<em v-if="m.id === mine">you</em></b>
            <small v-if="isPlaceholder(m.name) && m.id !== mine" class="todo">No name yet</small>
            <small v-else-if="standing(m.id)" :class="standing(m.id)!.tone">{{ standing(m.id)!.text }}</small>
            <small v-else-if="m.username">@{{ m.username }}</small>
          </span>
          <span class="act">{{ isPlaceholder(m.name) && m.id !== mine ? 'Add name' : named(m.name) && m.id !== mine ? 'Nickname' : 'Rename' }}<ChevronDown :size="14" aria-hidden="true" /></span>
        </button>
        <div v-if="editing === m.id" class="edit">
          <label v-if="named(m.name) && m.id !== mine">
            <span>Nickname <em>Only you see it. Everyone else still sees {{ m.name }}.</em></span>
            <input class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" :value="store.nicknameOf(trip.id, m.id)" placeholder="e.g. Dee" @change="nickname(m.id, $event)" @keydown.enter.prevent="editing = undefined" />
          </label>
          <label v-else>
            <span>{{ m.id === mine ? 'Your name on this trip' : 'Their name' }} <em v-if="m.id === mine">{{ m.username ? `@${m.username} is your username.` : 'Only on this trip.' }}</em><em v-else>Once they join they pick their own.</em></span>
            <input class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" :value="isPlaceholder(m.name) ? '' : m.name" :placeholder="m.id === mine ? 'Your name' : m.name" @change="rename(m.id, $event)" @keydown.enter.prevent="editing = undefined" />
          </label>
          <button v-if="m.id !== mine" type="button" class="remove" @click="error = store.removeMember(m.id)"><X :size="13" aria-hidden="true" />Remove {{ m.name }} from this trip</button>
        </div>
      </li>
    </ul>
    <form @submit.prevent="add">
      <input v-model="person" class="field" :maxlength="NAME_LIMITS.member" aria-label="Name of person to add" placeholder="Add someone" />
      <button type="submit" class="btn"><Plus :size="15" aria-hidden="true" />Add</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="foot">
      <button type="button" class="btn" @click="emit('invite')"><Link :size="14" aria-hidden="true" />Send trip link</button>
      <button type="button" class="btn btn--pop" @click="emit('close')">Done</button>
    </div>
  </Modal>
</template>

<style scoped>
ul { margin: 0; padding: 2px; overflow: auto; list-style: none; }
/* With the keyboard up every line counts: the names matter, the explanation can wait. */
:global([data-keyboard]) .hint { display: none; }
i { flex: none; width: 11px; height: 11px; border-radius: 50%; border: 1.3px solid var(--edge); }

/* New trip: plain fields. */
.fill li { display: flex; align-items: center; gap: 9px; padding: 3px 0; }
.fill .field { flex: 1; min-width: 0; }
.fill small { flex: none; width: 28px; text-align: center; font-weight: 700; }

/* After that: people, not form fields. Only the open person shows a field. */
.roster li { border-radius: 12px; }
.roster li.open { background: var(--field); }
.row { display: flex; align-items: center; gap: 11px; width: 100%; min-height: 52px; padding: 6px 10px; border: 0; background: none; color: inherit; text-align: left; cursor: pointer; border-radius: 12px; }
.row:hover { background: color-mix(in srgb, var(--field) 70%, transparent); }
.row i { width: 14px; height: 14px; }
.who { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.25; }
.who b { overflow-wrap: anywhere; font-size: 15px; }
.who b.blank { color: var(--muted); font-weight: 600; }
.who b em { margin-left: 7px; padding: 1px 6px; border-radius: 99px; background: var(--green); color: var(--green-ink); font-style: normal; font-size: 10.5px; font-weight: 700; }
.who small { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--muted); }
.who small.gets { color: var(--green-ink); }
.who small.owes { color: var(--bad); }
.who small.todo { color: var(--ink); }
.act { display: inline-flex; flex: none; align-items: center; gap: 3px; font-size: 12px; font-weight: 700; color: var(--muted); }
.row[aria-expanded='true'] .act svg { transform: rotate(180deg); }
.edit { display: flex; flex-direction: column; gap: 10px; padding: 2px 10px 12px 35px; }
.edit label { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 700; }
.edit label em { display: block; font-style: normal; font-weight: 500; color: var(--muted); font-size: 11.5px; }
.remove { display: inline-flex; align-self: flex-start; align-items: center; gap: 5px; padding: 6px 0; border: 0; background: none; color: var(--bad); font: inherit; font-size: 12.5px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }

form { display: flex; gap: 6px; }
form .btn { flex: none; }
.foot { display: flex; gap: 8px; }
.foot .btn--pop { flex: 1; }
</style>
