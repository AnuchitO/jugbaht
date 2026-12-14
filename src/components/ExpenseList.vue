<script setup lang="ts">
import { Pencil, Trash2 } from '@lucide/vue';
import { formatBaht } from '../domain/money';
import { expenseShares } from '../domain/settle';
import type { Expense } from '../domain/types';

defineProps<{ expenses: Expense[]; nameOf: (id: string) => string; memberCount: number }>();
defineEmits<{ edit: [id: string]; remove: [id: string] }>();
</script>

<template>
  <p v-if="!expenses.length" class="empty muted">No expenses yet. Add the first one and the board fills in.</p>
  <ul v-else>
    <li v-for="e in [...expenses].reverse()" :key="e.id">
      <div class="what">
        <h3>{{ e.title }}</h3>
        <p v-if="e.split" class="muted">
          {{ nameOf(e.paidBy) }} paid. Shares:
          {{ [...expenseShares(e)].map(([id, share]) => `${nameOf(id)} ${formatBaht(share)}`).join(', ') }}
        </p>
        <p v-else class="muted">
          {{ nameOf(e.paidBy) }} paid, split
          {{ e.splitBetween.length === memberCount ? 'by everyone' : `by ${e.splitBetween.map(nameOf).join(', ')}` }}
        </p>
      </div>
      <strong>{{ formatBaht(e.amount) }}</strong>
      <span class="tools">
        <button type="button" class="icon-btn" :aria-label="`Edit ${e.title}`" @click="$emit('edit', e.id)"><Pencil :size="15" /></button>
        <button type="button" class="icon-btn" :aria-label="`Delete ${e.title}`" @click="$emit('remove', e.id)"><Trash2 :size="15" /></button>
      </span>
    </li>
  </ul>
</template>

<style scoped>
.empty { padding: 48px 24px; text-align: center; }
ul { padding: 4px 16px; }
li { display: flex; align-items: center; gap: 12px; padding: 11px 0; }
li + li { border-top: 1px solid var(--line); }
.what { flex: 1; min-width: 0; }
h3 { font-size: 13.5px; overflow-wrap: anywhere; }
.what p { font-size: 11.5px; }
strong { font-size: 15px; font-variant-numeric: tabular-nums; }
.tools { display: flex; gap: 2px; }
</style>
