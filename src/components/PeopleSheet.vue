<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import { Link, Plus, X } from '@lucide/vue';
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
/** Opened from someone's chip: land on their field, so a name can be typed at once. */
onMounted(() => nextTick(() => {
  if (props.focus === '+add') document.querySelector<HTMLInputElement>('dialog form input')?.focus();
  else if (props.focus) list.value?.querySelector<HTMLInputElement>(`[data-member="${CSS.escape(props.focus)}"] input`)?.focus();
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
    <p class="muted hint">{{ fresh ? 'Type names now, or skip and do it later.' : 'People pick their own name when they join. You can add a nickname that only you see.' }}</p>
    <ul ref="list">
      <li v-for="(m, i) in trip.members" :key="m.id" :data-member="m.id">
        <i :style="{ background: colorAt(m.slot ?? i) }" />
        <template v-if="!fresh && named(m.name) && m.id !== mine">
          <span class="real">{{ m.name }}<em v-if="m.username">@{{ m.username }}</em><b v-if="standing(m.id)" class="bal" :class="standing(m.id)!.tone">{{ standing(m.id)!.text }}</b></span>
          <input
            class="field nick" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true"
            :value="store.nicknameOf(trip.id, m.id)" placeholder="Nickname" :aria-label="`Nickname for ${m.name}`"
            @change="nickname(m.id, $event)" @keydown.enter.prevent="next"
          />
        </template>
        <div v-else class="field-col">
        <input
          class="field" :maxlength="NAME_LIMITS.member" enterkeyhint="next" autocomplete="off" data-1p-ignore data-lpignore="true" :value="isPlaceholder(m.name) ? '' : m.name"
          :data-first="i === 0 && fresh ? '' : undefined" :placeholder="m.id === mine ? 'Your name' : m.name" :aria-label="m.id === mine ? 'Your name on this trip' : `Name of ${m.name}`"
          @change="rename(m.id, $event)" @keydown.enter.prevent="next"
        />
        <b v-if="standing(m.id)" class="bal" :class="standing(m.id)!.tone">{{ standing(m.id)!.text }}</b>
        <span v-if="m.id === mine && !fresh" class="handle">{{ m.username ? `@${m.username} is your username. ` : '' }}This is the name on this trip only.</span>
        </div>
        <small v-if="m.id === mine">you</small>
        <button v-else type="button" class="icon-btn" :aria-label="`Remove ${m.name}`" @click="error = store.removeMember(m.id)"><X :size="15" /></button>
      </li>
    </ul>
    <form @submit.prevent="add">
      <input v-model="person" class="field" :maxlength="NAME_LIMITS.member" aria-label="Name of person to add" placeholder="Add someone" />
      <button type="submit" class="btn" aria-label="Add person"><Plus :size="15" /></button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="foot">
      <button type="button" class="btn" @click="emit('invite')"><Link :size="14" aria-hidden="true" />Send trip link</button>
      <button type="button" class="btn btn--pop" @click="emit('close')">Done</button>
    </div>
  </Modal>
</template>

<style scoped>
ul { margin: 0; padding: 2px; overflow: auto; }
/* With the keyboard up every line counts: the names matter, the explanation can wait. */
:global([data-keyboard]) .hint { display: none; }
li { display: flex; align-items: center; gap: 9px; padding: 3px 0; }
li i { flex: none; width: 11px; height: 11px; border-radius: 50%; border: 1.3px solid var(--edge); }
.real { display: flex; flex: 1; flex-direction: column; min-width: 0; overflow-wrap: anywhere; font-weight: 700; line-height: 1.2; }
.real em, .handle { font-style: normal; font-size: 11px; font-weight: 500; color: var(--muted); }
.bal { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.bal.gets { color: var(--green-ink); }
.bal.owes { color: var(--bad); }
.bal.even { color: var(--muted); font-weight: 500; }
.field-col { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.nick { flex: 1; min-width: 0; }
li small { flex: none; width: 28px; text-align: center; font-weight: 700; }
form { display: flex; gap: 6px; }
form .btn { flex: none; }
.foot { display: flex; gap: 8px; }
.foot .btn--pop { flex: 1; }
</style>
