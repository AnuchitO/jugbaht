<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue';
import { MAX_NEW_PEOPLE } from '../store/trips';

const count = defineModel<number>({ required: true });
const clamp = (n: number) => Math.min(MAX_NEW_PEOPLE, Math.max(1, Math.trunc(n) || 1));

function typed(event: Event) {
  const input = event.target as HTMLInputElement;
  count.value = clamp(Number(input.value));
  input.value = String(count.value);
}
</script>

<template>
  <div class="count">
    <span>People, with you <small class="muted">up to {{ MAX_NEW_PEOPLE }}</small></span>
    <div class="stepper">
      <button type="button" aria-label="One person fewer" :disabled="count <= 1" @click="count = clamp(count - 1)">
        <Minus :size="14" :stroke-width="3" aria-hidden="true" />
      </button>
      <input inputmode="numeric" aria-label="Number of people" :value="count" @focus="($event.target as HTMLInputElement).select()" @change="typed" />
      <button type="button" aria-label="One person more" :disabled="count >= MAX_NEW_PEOPLE" @click="count = clamp(count + 1)">
        <Plus :size="14" :stroke-width="3" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.count { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 700; }
.stepper button:focus-visible, .stepper input:focus-visible { outline-offset: -3px; }
.stepper { display: flex; height: 44px; overflow: hidden; border: 1.3px solid var(--line-strong); border-radius: 8px; background: var(--field); }
button { display: grid; place-items: center; width: 44px; padding: 0; border: 0; background: none; }
input { width: 40px; padding: 0; border: 0; border-inline: 1px solid var(--line); background: none; text-align: center; font-weight: 800; }
</style>
