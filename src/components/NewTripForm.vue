<script setup lang="ts">
import { ref } from 'vue';
import PeopleCount from './PeopleCount.vue';
import type { Store } from '../store/trips';

const props = defineProps<{ store: Store }>();
const emit = defineEmits<{ created: [] }>();

const tripName = ref('');
const people = ref(2);
const error = ref('');

function create() {
  if (!tripName.value.trim()) {
    error.value = 'Give the trip a name.';
    return;
  }
  error.value = props.store.addTrip(tripName.value, people.value);
  if (error.value) return;
  tripName.value = '';
  emit('created');
}
</script>

<template>
  <form class="new-trip" @submit.prevent="create">
    <input v-model="tripName" class="field" maxlength="40" autofocus aria-label="Name of new trip" placeholder="Trip name" />
    <PeopleCount v-model="people" />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button type="submit" class="btn btn--pop">Create trip</button>
  </form>
</template>

<style scoped>
.new-trip { display: flex; flex-direction: column; gap: 10px; }
</style>
