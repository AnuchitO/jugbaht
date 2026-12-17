<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';
import { Plus, X } from '@lucide/vue';
import { NAME_LIMITS } from '../domain/ops';
import type { Store } from '../store/trips';

/** One step: what the trip is called and who is on it. Names can stay empty and be filled in later. */
const props = defineProps<{ store: Store }>();
const emit = defineEmits<{ created: [] }>();

const MAX = 30;
const tripName = ref('');
const names = ref<string[]>([props.store.state.myName, '']);
const error = ref('');
const list = useTemplateRef<HTMLElement>('list');

function addRow() {
  if (names.value.length >= MAX) return;
  names.value.push('');
  nextTick(() => {
    const inputs = list.value?.querySelectorAll('input');
    inputs?.[inputs.length - 1]?.focus();
  });
}
function create() {
  if (!tripName.value.trim()) {
    error.value = 'Give the trip a name.';
    return;
  }
  error.value = props.store.addTrip(tripName.value, names.value.length);
  if (error.value) return;
  const members = props.store.active()?.members ?? [];
  names.value.forEach((name, i) => {
    if (name.trim() && members[i]) props.store.renameMember(members[i]!.id, name);
  });
  tripName.value = '';
  names.value = [props.store.state.myName, ''];
  emit('created');
}
</script>

<template>
  <form class="new-trip" @submit.prevent="create">
    <input v-model="tripName" class="field" maxlength="40" autofocus aria-label="Name of new trip" placeholder="Trip name" />
    <fieldset>
      <div class="who">
        <legend>Who is coming</legend>
        <button type="button" class="more" @click="addRow"><Plus :size="14" aria-hidden="true" />Add person</button>
      </div>
      <ul ref="list">
        <li v-for="(_, i) in names" :key="i">
          <input
            v-model="names[i]" class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" enterkeyhint="next"
            :placeholder="i === 0 ? 'Your name' : `Person ${i + 1}`" :aria-label="i === 0 ? 'Your name' : `Name of person ${i + 1}`"
          />
          <small v-if="i === 0">you</small>
          <button v-else type="button" class="icon-btn" :aria-label="`Remove person ${i + 1}`" @click="names.splice(i, 1)"><X :size="15" aria-hidden="true" /></button>
        </li>
      </ul>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button type="submit" class="btn btn--pop create">Create trip</button>
  </form>
</template>

<style scoped>
.new-trip { display: flex; flex-direction: column; gap: 10px; }
fieldset { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; padding: 0; border: 0; }
legend { float: left; padding: 0; font-weight: 700; font-size: 13px; }
.who { display: flex; align-items: center; justify-content: space-between; }
ul { display: flex; flex-direction: column; gap: 6px; max-height: max(96px, calc(100dvh - 330px)); margin: 0; padding: 2px; overflow: auto; list-style: none; }
li { display: flex; align-items: center; gap: 8px; }
li .field { flex: 1; min-width: 0; }
li small { flex: none; width: 32px; text-align: center; font-weight: 700; color: var(--muted); }
.more { display: inline-flex; align-items: center; gap: 5px; padding: 2px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.more:hover { color: var(--ink); }
</style>
