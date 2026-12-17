<script setup lang="ts">
import { computed, ref } from 'vue';
import { ImagePlus, Send } from '@lucide/vue';
import { promptPayPayload } from '../domain/promptpay';
import { formatBaht } from '../domain/money';
import { payCard, sendCard, shrinkImage } from '../pay/card';
import { qrMatrix, qrPath } from '../pay/qr';
import type { Store } from '../store/trips';
import Modal from './Modal.vue';

export interface Debt { id: string; name: string; amount: number }

/** One person to ask (`only`), or everyone who owes you. */
const props = defineProps<{ store: Store; trip: string; me: string; debts: Debt[]; only?: string }>();
const emit = defineEmits<{ close: []; done: [message: string] }>();

const pay = computed(() => props.store.state.pay);
const ready = computed(() => !!(pay.value.phone || pay.value.image));
const editing = ref(!ready.value);
const phone = ref(pay.value.phone);
const image = ref(pay.value.image);
const error = ref('');

async function pick(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try { image.value = await shrinkImage(file); error.value = ''; } catch { error.value = 'That picture could not be read.'; }
}
function saveMethod() {
  error.value = props.store.setPay(phone.value, image.value);
  if (!error.value) editing.value = false;
}

/** Which person's code is on screen. */
const focus = ref<string | undefined>(props.only);
const inCode = ref(true);
const sent = ref<string[]>([]);
const busy = ref(false);

const one = computed(() => props.debts.find((d) => d.id === focus.value));
/** A picture of your own wins over PromptPay: it is what you chose to show. */
const ownPicture = computed(() => !!pay.value.image);
/** The code carries the amount only when asked, and only PromptPay can. */
const payload = computed(() => {
  if (ownPicture.value || !pay.value.phone) return '';
  return promptPayPayload(pay.value.phone, one.value && inCode.value ? one.value.amount : undefined);
});
const code = computed(() => (payload.value ? qrPath(qrMatrix(payload.value)) : undefined));

const note = computed(() => (ownPicture.value ? 'Scan with your bank app' : one.value && inCode.value ? 'PromptPay · scan with any bank app' : 'PromptPay · type the amount in your bank app'));

async function send(d?: Debt) {
  if (busy.value) return;
  busy.value = true;
  try {
    const sendOne = d ?? one.value;
    const useImage = ownPicture.value;
    const amountInCode = !sendOne ? false : d ? true : inCode.value;
    const blob = await payCard({
      heading: sendOne ? `${sendOne.name} pays ${props.me}` : `Who owes ${props.me}`,
      trip: props.trip,
      ...(sendOne ? { amount: formatBaht(sendOne.amount) } : { rows: props.debts.map((x) => ({ name: x.name, amount: formatBaht(x.amount) })) }),
      ...(useImage ? { image: pay.value.image } : { payload: promptPayPayload(pay.value.phone, amountInCode ? sendOne?.amount : undefined) }),
      note: sendOne ? (useImage || amountInCode ? undefined : 'Type the amount in your bank app') : 'Scan, then type your amount',
    });
    const text = sendOne ? `${props.me} asks for ${formatBaht(sendOne.amount)} for ${props.trip}` : `Who owes ${props.me} for ${props.trip}`;
    const result = await sendCard(blob, sendOne ? `pay-${sendOne.name}` : 'pay-everyone', text);
    if (result === 'saved') emit('done', 'Picture saved. Send it in your chat.');
    if (result !== 'cancelled' && sendOne) sent.value = [...sent.value, sendOne.id];
    if (result !== 'cancelled' && !sendOne) sent.value = props.debts.map((x) => x.id);
  } catch {
    error.value = 'Could not make the picture.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal :title="editing ? 'How people pay you' : one ? `${one.name} pays you` : 'Ask everyone'" @close="emit('close')">
    <form v-if="editing" class="setup" @submit.prevent="saveMethod">
      <p class="muted">Kept on this phone only. It never goes into a trip.</p>
      <label>
        <span>PromptPay phone number</span>
        <input v-model="phone" class="field" inputmode="tel" enterkeyhint="done" autocomplete="off" placeholder="081 234 5678" data-first />
      </label>
      <div class="own">
        <span>Or your own QR picture (shown instead of PromptPay)</span>
        <label class="btn pick"><ImagePlus :size="16" aria-hidden="true" />{{ image ? 'Change picture' : 'Choose a picture' }}<input type="file" accept="image/*" @change="pick" /></label>
        <img v-if="image" :src="image" alt="Your QR picture" class="thumb" />
        <button v-if="image" type="button" class="link" @click="image = ''">Remove picture</button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn--pop">Save</button>
    </form>

    <template v-else-if="one">
      <p class="amount">{{ formatBaht(one.amount) }}</p>
      <img v-if="ownPicture" :src="pay.image" alt="Your QR picture" class="qr" />
      <svg v-else-if="code" class="qr" :viewBox="`-2 -2 ${code.size + 4} ${code.size + 4}`" role="img" :aria-label="`PromptPay QR${inCode ? ` for ${formatBaht(one.amount)}` : ''}`" shape-rendering="crispEdges">
        <rect x="-2" y="-2" :width="code.size + 4" :height="code.size + 4" fill="#fff" />
        <path :d="code.d" fill="#000" />
      </svg>
      <p class="muted center">{{ note }}</p>
      <label v-if="pay.phone && !ownPicture" class="switch"><input v-model="inCode" type="checkbox" />Put the amount in the code</label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="button" class="btn btn--pop" :disabled="busy" @click="send()"><Send :size="16" aria-hidden="true" />Send as a picture</button>
      <div class="two">
        <button v-if="debts.length > 1 && !only" type="button" class="link" @click="focus = undefined">All requests</button>
        <button type="button" class="link" @click="editing = true">Change how I get paid</button>
      </div>
    </template>

    <template v-else>
      <ul class="list">
        <li v-for="d in debts" :key="d.id">
          <span class="who">{{ d.name }}</span>
          <strong>{{ formatBaht(d.amount) }}</strong>
          <button type="button" class="btn" @click="focus = d.id; inCode = true">Show QR</button>
          <button type="button" class="btn btn--pop" :disabled="busy" :aria-label="`Send ${d.name} a request for ${formatBaht(d.amount)}`" @click="send(d)">
            <Send :size="14" aria-hidden="true" />{{ sent.includes(d.id) ? 'Send again' : 'Send' }}
          </button>
        </li>
      </ul>
      <button type="button" class="btn" :disabled="busy" @click="send()"><Send :size="16" aria-hidden="true" />One picture for the group chat</button>
      <p class="muted">Each person's picture has their own amount in the code. The group picture lists everyone and has a plain code.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="button" class="link" @click="editing = true">Change how I get paid</button>
    </template>
  </Modal>
</template>

<style scoped>
.setup, .own { display: flex; flex-direction: column; gap: 10px; }
.setup label > span, .own > span { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.pick { position: relative; align-self: flex-start; gap: 6px; cursor: pointer; }
.pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.thumb { width: 96px; height: 96px; object-fit: contain; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
.amount { margin: 0; text-align: center; font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; }
.qr { display: block; width: min(100%, 300px); aspect-ratio: 1; margin: 0 auto; object-fit: contain; border-radius: 10px; background: #fff; }
.center { text-align: center; }
.switch { display: flex; align-items: center; gap: 10px; min-height: 44px; font-size: 13px; font-weight: 700; cursor: pointer; }
.switch input { width: 20px; height: 20px; accent-color: var(--good); }
.two { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.list { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.list li { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.who { flex: 1; min-width: 70px; overflow-wrap: anywhere; font-weight: 700; }
.link { align-self: flex-start; min-height: 44px; padding: 6px 0; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.btn { min-height: 44px; }
</style>
