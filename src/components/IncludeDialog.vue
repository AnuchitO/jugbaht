<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatBaht } from '../domain/money';
import type { Expense } from '../domain/types';
import Modal from './Modal.vue';

/** Someone joined after money was spent: they are in none of it unless you say so. */
const props = defineProps<{ name: string; expenses: Expense[] }>();
const emit = defineEmits<{ add: [expenseIds: string[]]; close: [] }>();

const equal = computed(() => props.expenses.filter((e) => !e.split));
const picked = ref<string[]>([]);
</script>

<template>
  <Modal :title="`Was ${name} in any of these?`" @close="emit('close')">
    <p class="muted">{{ name }} is not part of any earlier expense.</p>
    <button v-if="equal.length > 1" type="button" class="all" @click="picked = equal.map((e) => e.id)">Tick all</button>
    <ul>
      <li v-for="e in expenses" :key="e.id">
        <label>
          <input v-model="picked" type="checkbox" :value="e.id" :disabled="!!e.split" />
          <span>{{ e.title }}<small v-if="e.split" class="muted">Uneven split: edit it to add {{ name }}</small></span>
          <strong>{{ formatBaht(e.amount) }}</strong>
        </label>
      </li>
    </ul>
    <div class="foot">
      <button type="button" class="btn" @click="emit('close')">None of them</button>
      <button type="button" class="btn btn--pop" :disabled="!picked.length" @click="emit('add', picked)">Add to {{ picked.length || 'ticked' }}</button>
    </div>
  </Modal>
</template>

<style scoped>
ul { margin: 0; padding: 2px; overflow: auto; }
label { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
li + li { border-top: 1px solid var(--line); }
input { width: 20px; height: 20px; flex: none; accent-color: var(--good); }
span { display: flex; flex: 1; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
small { font-size: 11.5px; }
.all { align-self: flex-start; border: 0; background: none; padding: 4px 0; font-weight: 700; text-decoration: underline; }
.foot { display: flex; gap: 8px; }
.foot .btn--pop { flex: 1; }
</style>
