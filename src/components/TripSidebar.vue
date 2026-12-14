<script setup lang="ts">
import { computed, ref } from 'vue';
import NameTag from './NameTag.vue';
import PeopleCount from './PeopleCount.vue';
import { ChevronDown, ChevronRight, Folder, FolderOpen, Plus, X } from '@lucide/vue';
import { colorAt } from '../colors';
import { isPlaceholder, type Store } from '../store/trips';

const props = defineProps<{ store: Store; progress: { done: number; total: number } }>();
const emit = defineEmits<{ picked: [] }>();

const person = ref('');
const tripName = ref('');
const error = ref('');
const people = ref(2);
const renaming = ref('');
const unnamed = computed(() => props.store.active()?.members.some((m) => isPlaceholder(m.name)));

function rename(id: string, name: string, viaEnter: boolean) {
  // Enter moves on to the next person still waiting for a name.
  const members = props.store.active()?.members ?? [];
  const after = members.slice(members.findIndex((m) => m.id === id) + 1);
  error.value = props.store.renameMember(id, name);
  if (renaming.value === id) renaming.value = !error.value && viaEnter ? after.find((m) => isPlaceholder(m.name))?.id ?? '' : '';
}

function addPerson() {
  error.value = props.store.addMember(person.value);
  if (!error.value) person.value = '';
}
function addTrip() {
  if (!tripName.value.trim()) return;
  props.store.addTrip(tripName.value, people.value);
  tripName.value = '';
  error.value = '';
}
function pick(id: string) {
  props.store.select(id);
  error.value = '';
  emit('picked');
}
</script>

<template>
  <nav class="side" aria-label="Trips">
    <h2><Folder :size="17" fill="currentColor" aria-hidden="true" />Trips<span class="muted">{{ store.state.trips.length }}</span></h2>

    <ul class="tree">
      <li v-for="(trip, t) in store.state.trips" :key="trip.id">
        <button type="button" class="trip" :aria-expanded="trip.id === store.state.activeId" @click="pick(trip.id)">
          <component :is="trip.id === store.state.activeId ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
          <component :is="trip.id === store.state.activeId ? FolderOpen : Folder" :size="17" :color="colorAt(t + 1)" :fill="colorAt(t + 1)" aria-hidden="true" />
          <span>{{ trip.name }}</span>
        </button>

        <div v-if="trip.id === store.state.activeId" class="branch">
          <ul>
            <li v-for="(m, i) in trip.members" :key="m.id" class="member">
              <i :style="{ background: colorAt(m.slot ?? i) }" />
              <span>
                <NameTag
                  :name="m.name" :editing="renaming === m.id" @edit="renaming = m.id" @cancel="renaming = ''"
                  @save="(name, viaEnter) => rename(m.id, name, viaEnter)"
                />
                <small v-if="m.id === store.state.me[trip.id]" class="muted"> (you)</small>
              </span>
              <button type="button" class="icon-btn" :aria-label="`Remove ${m.name}`" @click="error = store.removeMember(m.id)"><X :size="14" /></button>
            </li>
          </ul>
          <form class="add" @submit.prevent="addPerson">
            <input v-model="person" class="field" maxlength="24" aria-label="Name of person to add" placeholder="Name (optional)" />
            <button type="submit" class="btn" aria-label="Add person"><Plus :size="15" /></button>
          </form>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <p v-else-if="unnamed" class="hint muted">Tap a name to change it.</p>
        </div>
      </li>
    </ul>

    <form class="new-trip" @submit.prevent="addTrip">
      <div class="add">
        <input v-model="tripName" class="field" maxlength="40" aria-label="Name of new trip" placeholder="New trip name" />
        <button type="submit" class="btn">Create</button>
      </div>
      <PeopleCount v-model="people" />
    </form>

    <div v-if="progress.total" class="card progress">
      <p><strong>Settled</strong><span>{{ progress.done }} / {{ progress.total }}</span></p>
      <div class="track"><span :style="{ width: `${(progress.done / progress.total) * 100}%` }" /></div>
    </div>
      </nav>
</template>

<style scoped>
.side { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; overflow: auto; padding: 16px 12px 12px 18px; }
h2 { display: flex; align-items: center; gap: 9px; font-size: 15px; }
h2 span { margin-left: auto; font-size: 11px; }
.tree { flex: 1; }
.trip { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 4px; border: 0; border-radius: 8px; background: none; text-align: left; font-weight: 600; }
.trip span { min-width: 0; overflow-wrap: anywhere; }
.trip svg { flex: none; }
.branch { display: flex; flex-direction: column; gap: 6px; margin: 2px 0 10px 10px; padding-left: 14px; border-left: 1.5px solid var(--line-strong); }
.member { display: flex; align-items: center; gap: 9px; min-height: 30px; }
.member i { width: 10px; height: 10px; border-radius: 50%; border: 1.3px solid var(--ink); }
.member span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.add { display: flex; gap: 6px; }
.new-trip { display: flex; flex-direction: column; gap: 6px; }
.hint { font-size: 11px; }
.add .field, .add .btn { height: 34px; min-height: 34px; }
.add .btn { padding: 0 10px; }
.progress { flex: none; padding: 10px 14px 12px; }
.progress p { display: flex; justify-content: space-between; }
.track { height: 7px; margin-top: 6px; border-radius: 4px; background: var(--line); overflow: hidden; }
.track span { display: block; height: 100%; background: var(--good); transition: width .34s; }
</style>
