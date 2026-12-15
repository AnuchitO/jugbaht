<script setup lang="ts">
import { formatBaht } from '../domain/money';
import { expenseShares } from '../domain/settle';
import type { Expense } from '../domain/types';
import type { Conflict } from '../store/trips';
import Modal from './Modal.vue';

/** Both sides changed the same expense. Nothing is decided for you. */
const props = defineProps<{ conflicts: Conflict[]; nameOf: (id: string) => string }>();
const emit = defineEmits<{ keep: [expenseId: string, version: Expense | null]; close: [] }>();

const describe = (e: Expense) =>
  `${props.nameOf(e.paidBy)} paid. ${[...expenseShares(e)].map(([id, share]) => `${props.nameOf(id)} ${formatBaht(share)}`).join(', ')}`;
</script>

<template>
  <Modal title="Which one is right?" @close="emit('close')">
    <p class="muted">You and the sender both changed this. Choose one, then send them your link. Closing keeps this question for later.</p>
    <ul>
      <li v-for="(c, i) in conflicts" :key="c.expenseId">
        <h3>{{ (c.mine ?? c.theirs)?.title }}</h3>
        <button type="button" class="btn" :data-first="i === 0 ? '' : undefined" @click="emit('keep', c.expenseId, c.mine)">
          <strong>Yours</strong>
          <b v-if="c.mine" class="big">{{ formatBaht(c.mine.amount) }}</b>
          <span>{{ c.mine ? describe(c.mine) : 'You deleted it' }}</span>
        </button>
        <button type="button" class="btn" @click="emit('keep', c.expenseId, c.theirs)">
          <strong>From the link</strong>
          <b v-if="c.theirs" class="big">{{ formatBaht(c.theirs.amount) }}</b>
          <span>{{ c.theirs ? describe(c.theirs) : 'They deleted it' }}</span>
        </button>
      </li>
    </ul>
  </Modal>
</template>

<style scoped>
ul { margin: 0; padding: 2px; overflow: auto; }
li { display: flex; flex-direction: column; gap: 8px; padding: 8px 0; }
li + li { border-top: 1px solid var(--line-strong); }
.btn { flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 12px; text-align: left; }
span { font-weight: 500; overflow-wrap: anywhere; }
h3 { font-size: 14px; overflow-wrap: anywhere; }
.big { font-size: 20px; font-variant-numeric: tabular-nums; }
</style>
