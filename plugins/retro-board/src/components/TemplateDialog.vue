<script setup>
import { computed, ref } from "vue";
import { NModal, NInput } from "naive-ui";
import { useBoardStore } from "../stores/board";
import { withBase } from "../base";
import { LOCAL_TEMPLATES } from "../templates";
import { markerColor } from "../markers";
import { askConfirm } from "../confirm";
import Icon from "./Icon.vue";

const EXAMPLES = ["Ne iyi gitti?", "Neyi düzeltmeliyiz?", "Aksiyon maddeleri", "Teşekkürler", "Sorular"];

const store = useBoardStore();
const visible = ref(false);
const templates = ref(LOCAL_TEMPLATES);
const customTpl = ref(null);
const customCols = ref(["", "", ""]);
const busyId = ref(null);
const error = ref("");

const filled = computed(() => customCols.value.filter((v) => v.trim().length > 0).length);

async function open() {
  visible.value = true;
  customTpl.value = null;
  customCols.value = ["", "", ""];
  busyId.value = null;
  error.value = "";
  // Yerel liste hemen görünür; sunucu varsa onun listesi yerine geçer
  templates.value = LOCAL_TEMPLATES;
  // Şablon listesini yalnızca hub backend'i sunar; Supabase modunda yerel liste geçerlidir
  if (store.mode !== "hub") return;
  try {
    const res = await fetch(withBase("/api/templates"));
    if (!res.ok) throw new Error(String(res.status));
    const list = await res.json();
    if (Array.isArray(list) && list.length) templates.value = list;
  } catch {
    // yerel liste kalır; oda açılamazsa hata create() içinde gösterilir
  }
}

function pick(tpl) {
  if (tpl.custom) {
    error.value = "";
    customTpl.value = tpl;
    return;
  }
  create(tpl.id);
}

function createCustom() {
  const cols = customCols.value.map((v) => v.trim()).filter(Boolean);
  if (cols.length < 2) return;
  create("custom", cols);
}

async function create(templateId, cols) {
  if (busyId.value) return;
  // Tek cihaz modunda yeni board eskisinin yerine geçer
  if (!store.backend && !store.roomId && store.items.length) {
    const ok = await askConfirm({
      title: "Mevcut board silinsin mi?",
      body: "Bu cihazdaki board ve maddeleri silinir, yerine yenisi kurulur. Geri alınamaz.",
      action: "Sil ve yenisini kur",
    });
    if (!ok) return;
  }
  error.value = "";
  busyId.value = templateId;
  try {
    const kind = await store.createRoom(templateId, cols);
    if (kind === "local") {
      visible.value = false;
      busyId.value = null;
    }
    // "room": sayfa yeni odaya gidiyor, buton meşgul kalır
  } catch (e) {
    const reason = e instanceof TypeError ? "sunucuya ulaşılamadı" : e.message;
    error.value = `Oda oluşturulamadı: ${reason}. Biraz sonra yeniden dene.`;
    busyId.value = null;
  }
}

defineExpose({ open });
</script>

<template>
  <NModal v-model:show="visible" preset="card" class="rb-modal" title="Yeni retro board" bordered :closable="false">
    <template #header-extra>
      <button class="btn btn--ghost btn--sm btn--icon" type="button" aria-label="Kapat" title="Kapat" @click="visible = false">
        <Icon name="x" />
      </button>
    </template>
    <div class="rb-form">
      <p v-if="!customTpl" class="muted small">Bir format seç, board bu şablona göre kurulur.</p>

      <p v-if="store.mode === 'static'" class="note">
        <Icon name="info" />
        <span>Bu, hub'ın statik kopyası: board yalnızca bu cihazda kurulur. Canlı oda için tam hub gerekir.</span>
      </p>
      <p v-else-if="!store.backend" class="note note--warn">
        <Icon name="alert" />
        <span>Sunucuya ulaşılamadı: board yalnızca bu cihazda kurulur. Canlı oda, sunucu çalışınca açılabilir.</span>
      </p>

      <p v-if="error" class="note note--bad" role="alert">
        <Icon name="alert" />
        <span>{{ error }}</span>
      </p>

      <form v-if="customTpl" class="custom" @submit.prevent="createCustom">
        <p class="field__label">Her kolon için bir başlık yaz (2-5 kolon):</p>
        <ol class="custom__rows">
          <li v-for="(value, i) in customCols" :key="i" class="custom__row">
            <span class="marker" :style="{ background: markerColor(i) }" aria-hidden="true"></span>
            <NInput
              v-model:value="customCols[i]"
              maxlength="40"
              :placeholder="`örn. ${EXAMPLES[i] || 'Kolon adı'}`"
              :input-props="{ 'aria-label': `${i + 1}. kolonun başlığı` }"
            />
            <button
              v-if="customCols.length > 2"
              class="btn btn--ghost btn--sm btn--icon"
              type="button"
              :aria-label="`${i + 1}. kolonu sil`"
              title="Kolonu sil"
              @click="customCols.splice(i, 1)"
            >
              <Icon name="x" />
            </button>
          </li>
        </ol>
        <p v-if="filled < 2" class="field__hint">Board'u oluşturmak için en az 2 kolon başlığı yaz.</p>
        <div class="custom__actions">
          <button v-if="customCols.length < 5" class="btn btn--sm" type="button" @click="customCols.push('')">
            <Icon name="plus" />Kolon ekle
          </button>
          <span class="muted small" :title="`${filled} kolon dolu, en çok 5`">{{ filled }}/5</span>
          <span class="custom__submit">
            <button class="btn btn--ghost" type="button" @click="customTpl = null"><Icon name="arrow-left" />Geri</button>
            <button class="btn btn--primary" type="submit" :disabled="filled < 2 || !!busyId" :aria-busy="!!busyId">
              Board oluştur
            </button>
          </span>
        </div>
      </form>

      <ul v-else class="tpl-list">
        <li v-for="t in templates" :key="t.id">
          <button class="tpl" type="button" :disabled="!!busyId" :aria-busy="busyId === t.id" @click="pick(t)">
            <span class="tpl__main">
              <span class="tpl__name">{{ t.name }}</span>
              <span class="tpl__desc">{{ t.description }}</span>
              <span v-if="t.columns" class="tpl__cols">
                <span v-for="(c, i) in t.columns" :key="c.key" class="badge">
                  <span class="marker marker--sm" :style="{ background: markerColor(i) }" aria-hidden="true"></span>
                  {{ c.label }}
                </span>
              </span>
            </span>
            <Icon :name="t.custom ? 'edit' : 'arrow-right'" class="tpl__go" />
          </button>
        </li>
      </ul>
    </div>
  </NModal>
</template>
