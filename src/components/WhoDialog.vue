<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Member } from '../domain/types';
import { NAME_LIMITS } from '../domain/ops';
import { colorAt } from '../colors';
import Modal from './Modal.vue';
import PersonFigure from './PersonFigure.vue';

const props = defineProps<{ title: string; members: (Member & { realName?: string })[]; me?: string; myName?: string; device?: string; spare?: string; error?: string }>();
const emit = defineEmits<{ pick: [id: string]; add: [name: string]; close: [] }>();
const name = ref('');
/** Someone on another device already took this place. */
const taken = (m: Member) => !!m.claimedBy && m.claimedBy !== props.device;
/** Someone already listed under your name, to be confirmed with one tap. */
const match = computed(() => (props.myName
  ? props.members.find((m) => (m.realName ?? m.name).toLowerCase() === props.myName!.toLowerCase())?.id : undefined));
</script>

<template>
  <Modal :title="title" @close="emit('close')">
    <p class="muted">Tap your name. Expenses you add will start with you as the payer. No sign-in needed.</p>
    <ul>
      <li v-for="(m, i) in members" :key="m.id">
        <button type="button" :class="{ 'is-me': m.id === (me ?? match), 'is-taken': taken(m) }" :aria-pressed="m.id === (me ?? match)" :disabled="taken(m)" @click="emit('pick', m.id)">
          <PersonFigure :color="colorAt(m.slot ?? i)" :variant="m.slot ?? i" />
          <span>{{ m.name }}</span>
          <small v-if="taken(m)">Already joined</small>
        </button>
      </li>
    </ul>
    <button v-if="myName && !match && !me" type="button" class="btn btn--pop" @click="emit('add', myName)">Join as {{ myName }}{{ spare ? `, in ${spare}'s place` : '' }}</button>
    <form @submit.prevent="name.trim() && emit('add', name)">
      <input v-model="name" class="field" :maxlength="NAME_LIMITS.member" aria-label="Your name, if it is not listed" placeholder="Not listed? Type your name" />
      <button type="submit" class="btn">Add me</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </Modal>
</template>

<style scoped>
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; margin: 0; padding: 2px; overflow: auto; list-style: none; }
li button { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; padding: 8px 4px; border: 1.3px solid var(--line-strong); border-radius: 10px; background: var(--field); font-weight: 700; }
li button.is-me { border-color: var(--edge-pop); background: var(--green); box-shadow: var(--pop-shadow); }
li button.is-taken { opacity: .55; cursor: not-allowed; }
li small { color: var(--muted); font-size: 11px; font-weight: 600; }
li span { max-width: 100%; overflow-wrap: anywhere; text-align: center; }
li :deep(.figure) { width: 40px; height: 56px; }
form { display: flex; gap: 6px; }
form .btn { flex: none; }
</style>
