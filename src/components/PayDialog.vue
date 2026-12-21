<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { Check, ImagePlus, Lock, Pencil, QrCode, Send, Smartphone, X } from '@lucide/vue';
import { formatPhone, promptPayPayload } from '../domain/promptpay';
import { formatBaht } from '../domain/money';
import { payCard, sendCard, shrinkImage } from '../pay/card';
import { qrMatrix, qrPath } from '../pay/qr';
import { logoBox, PROMPTPAY_LOGO_URL, THAI_QR_HEADER_URL, THAI_QR_ICON_URL } from '../pay/logo';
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
const method = ref<'phone' | 'qr'>(pay.value.image ? 'qr' : 'phone');
/** The number as the bank will know it, once it reads as one. */
const shown = computed(() => formatPhone(phone.value));
const canSave = computed(() => (method.value === 'phone' ? !!shown.value : !!image.value));
function saveMethod() {
  // Only the one chosen is kept, so what people see is always what was picked.
  error.value = props.store.setPay(method.value === 'phone' ? phone.value : '', method.value === 'qr' ? image.value : '');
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
/** The Thai QR icon in the middle of the code, in module units. */
const badge = computed(() => (code.value ? logoBox(code.value.size) : undefined));

/**
 * Changing the PromptPay number right under the code, without leaving it. The number row turns
 * into a field of the same height, so nothing else on the screen moves while you type.
 */
const changing = ref(false);
const newPhone = ref('');
const newShown = computed(() => formatPhone(newPhone.value));
const numberField = ref<HTMLInputElement>();
const numberButton = ref<HTMLButtonElement>();
async function startChange() {
  newPhone.value = formatPhone(pay.value.phone);
  error.value = '';
  changing.value = true;
  await nextTick();
  // The field sits in the band at the top of the card, above the phone's keyboard, so the page
  // does not have to slide up to show it.
  numberField.value?.focus({ preventScroll: true });
  numberField.value?.select();
}
async function stopChange() {
  changing.value = false;
  await nextTick();
  numberButton.value?.focus();
}
function saveNumber() {
  if (!newShown.value) return;
  error.value = props.store.setPay(newPhone.value, '');
  if (error.value) return;
  phone.value = pay.value.phone;
  stopChange();
}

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
      number: useImage ? undefined : formatPhone(pay.value.phone),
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
      <div class="choose" role="radiogroup" aria-label="How people pay you">
        <button type="button" role="radio" :aria-checked="method === 'phone'" :class="{ on: method === 'phone' }" @click="method = 'phone'">
          <Smartphone :size="20" aria-hidden="true" /><strong>PromptPay</strong><small>From your phone number</small>
        </button>
        <button type="button" role="radio" :aria-checked="method === 'qr'" :class="{ on: method === 'qr' }" @click="method = 'qr'">
          <QrCode :size="20" aria-hidden="true" /><strong>My own QR</strong><small>A picture you already have</small>
        </button>
      </div>

      <label v-if="method === 'phone'" class="phone">
        <span>Phone number</span>
        <input v-model="phone" class="field" inputmode="tel" enterkeyhint="done" autocomplete="off" placeholder="081 234 5678" data-first />
        <small v-if="shown" class="ok"><Check :size="14" :stroke-width="3" aria-hidden="true" />{{ shown }}</small>
      </label>
      <div v-else class="own">
        <label class="drop" :class="{ filled: image }">
          <img v-if="image" :src="image" alt="Your QR picture" />
          <template v-else><ImagePlus :size="28" aria-hidden="true" /><strong>Choose a picture</strong><small>A screenshot of your QR works</small></template>
          <input type="file" accept="image/*" @change="pick" />
        </label>
        <button v-if="image" type="button" class="link" @click="image = ''">Choose a different one</button>
        <p v-if="image" class="muted">The amount is shown next to it, since a picture cannot hold one.</p>
      </div>

      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn--pop" :disabled="!canSave">Save</button>
      <p class="private"><Lock :size="12" aria-hidden="true" />Stays on this phone. Never added to a trip.</p>
    </form>

    <template v-else-if="one">
      <p class="amount">{{ formatBaht(one.amount) }}</p>
      <img v-if="ownPicture" :src="pay.image" alt="Your QR picture" class="qr" />
      <figure v-else-if="code" class="thaiqr">
        <div class="band">
          <form v-if="changing" class="renumber" @submit.prevent="saveNumber" @keydown.esc.stop.prevent="stopChange">
            <input
              ref="numberField" v-model="newPhone" class="field" :class="{ bad: newPhone.trim() && !newShown }"
              inputmode="tel" enterkeyhint="done" autocomplete="off" placeholder="081 234 5678" aria-label="New PromptPay phone number"
            />
            <button type="submit" class="icon save" :disabled="!newShown" aria-label="Use this number"><Check :size="18" :stroke-width="3" aria-hidden="true" /></button>
            <button type="button" class="icon" aria-label="Keep the old number" @click="stopChange"><X :size="18" aria-hidden="true" /></button>
          </form>
          <img v-else :src="THAI_QR_HEADER_URL" alt="Thai QR Payment" />
        </div>
        <img :src="PROMPTPAY_LOGO_URL" alt="PromptPay" class="pp" />
        <svg class="code" :viewBox="`-2 -2 ${code.size + 4} ${code.size + 4}`" role="img" :aria-label="`PromptPay QR to ${formatPhone(pay.phone)}${inCode ? ` for ${formatBaht(one.amount)}` : ''}`" shape-rendering="crispEdges">
          <rect x="-2" y="-2" :width="code.size + 4" :height="code.size + 4" fill="#fff" />
          <path :d="code.d" fill="#000" />
          <template v-if="badge">
            <rect :x="badge.plate.x" :y="badge.plate.y" :width="badge.plate.w" :height="badge.plate.h" fill="#fff" />
            <image :href="THAI_QR_ICON_URL" :x="badge.logo.x" :y="badge.logo.y" :width="badge.logo.w" :height="badge.logo.h" shape-rendering="auto" />
          </template>
        </svg>
        <figcaption>
          <!-- While you type, this row shows the number as it will be; the code changes when you save. -->
          <p v-if="changing" class="number pending" aria-live="polite"><strong>{{ newShown || formatPhone(pay.phone) }}</strong></p>
          <button v-else ref="numberButton" type="button" class="number" :aria-label="`PromptPay ${formatPhone(pay.phone)}. Change the number`" @click="startChange">
            <strong>{{ formatPhone(pay.phone) }}</strong><Pencil :size="14" aria-hidden="true" />
          </button>
        </figcaption>
      </figure>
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
.setup { display: flex; flex-direction: column; gap: 14px; }
.choose { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.choose button { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-height: 84px; padding: 10px 12px; text-align: left; border: 1.5px solid var(--line-strong); border-radius: 12px; background: var(--field); color: inherit; font: inherit; cursor: pointer; }
.choose button.on { border-color: var(--good); background: color-mix(in srgb, var(--good) 14%, var(--field)); }
.choose small { font-size: 11.5px; font-weight: 400; color: var(--muted); }
.phone { display: flex; flex-direction: column; gap: 6px; }
.phone > span { font-size: 12px; font-weight: 700; }
.phone .field { min-height: 52px; font-size: 20px; font-weight: 700; letter-spacing: .02em; }
.ok { display: flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 700; color: var(--good); }
.own { display: flex; flex-direction: column; gap: 8px; align-items: center; }
.drop { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 100%; min-height: 150px; border: 2px dashed var(--line-strong); border-radius: 12px; cursor: pointer; text-align: center; }
.drop.filled { border-style: solid; padding: 8px; }
.drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.drop img { max-width: 100%; max-height: 220px; border-radius: 6px; background: #fff; }
.drop small { color: var(--muted); font-weight: 400; }
.private { display: flex; align-items: center; justify-content: center; gap: 5px; margin: 0; font-size: 11.5px; color: var(--muted); }
.amount { margin: 0; text-align: center; font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; }
.thaiqr { flex: none; width: min(100%, 300px); margin: 0 auto; overflow: hidden; border: 1px solid #d5dbe3; border-radius: 12px; background: #fff; color: #00427A; }
.band { display: flex; align-items: center; justify-content: center; height: 46px; background: #00427A; }
.band img { display: block; height: 46px; }
.pp { display: block; height: 34px; margin: 12px auto 0; }
.code { display: block; width: 100%; aspect-ratio: 1; }
.thaiqr figcaption { padding: 0 12px 12px; }
.number { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 44px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; cursor: pointer; }
.number strong { font-size: 19px; font-weight: 800; letter-spacing: .03em; font-variant-numeric: tabular-nums; }
.number:hover, .number:focus-visible { background: #eef3f8; }
.number { height: 44px; margin: 0; }
.number.pending { opacity: .55; cursor: default; }
.renumber { display: flex; align-items: center; gap: 5px; width: 100%; height: 46px; padding: 0 5px; color: var(--ink); }
.renumber .field { flex: 1; min-width: 0; height: 36px; min-height: 0; padding: 0 10px; border-color: #fff; background: #fff; color: #00427A; font-size: 18px; font-weight: 800; letter-spacing: .03em; font-variant-numeric: tabular-nums; }
.renumber .field.bad { border-color: #ffb37a; box-shadow: inset 0 0 0 1px #ffb37a; }
.icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; padding: 0; border: 1.5px solid #fff; border-radius: 8px; background: transparent; color: #fff; cursor: pointer; }
.icon.save { background: #fff; color: #00427A; }
.icon:disabled { opacity: .4; cursor: default; }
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
