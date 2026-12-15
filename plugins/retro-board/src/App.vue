<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { NConfigProvider } from "naive-ui";
import { useBoardStore } from "./stores/board";
import { HOME_URL } from "./base";
import { themeOverrides } from "./naive-theme";
import { toast, showToast } from "./toast";
import { askConfirm } from "./confirm";
import Icon from "./components/Icon.vue";
import BoardColumn from "./components/BoardColumn.vue";
import NameDialog from "./components/NameDialog.vue";
import TemplateDialog from "./components/TemplateDialog.vue";
import GifPicker from "./components/GifPicker.vue";
import PdfExport from "./components/PdfExport.vue";
import TeaCheck from "./components/TeaCheck.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";

const store = useBoardStore();
const nameDialog = ref(null);
const tplDialog = ref(null);
const pdfExport = ref(null);
const titleEl = ref(null);
const copied = ref(false);

onMounted(async () => {
  await store.init();

  if (store.roomId && store.backend && !store.notFound) {
    const saved = store.getSavedName();
    if (saved) {
      store.joinAs(saved);
    } else {
      nameDialog.value.open();
    }
  }
});

/* Hangi ekran: yükleniyor, oda sunucu ister, oda yok, board yok, board */
const view = computed(() => {
  if (!store.ready) return "loading";
  if (store.roomId && !store.backend) return "needs-server";
  if (store.notFound) return "notfound";
  if (!store.roomId && !store.hasBoard) return "empty";
  return "board";
});

const status = computed(() => {
  if (!store.roomId) {
    return { cls: "", text: "Yalnızca bu cihaz", title: "Board bu tarayıcıda saklanır, başkası göremez" };
  }
  if (store.roomGone) return { cls: "status--bad", text: "Oda kapandı", title: "Bu oda sunucuda artık yok" };
  if (store.connected) return { cls: "status--on", text: "Canlı", title: "Değişiklikler odadaki herkese anında yansır" };
  if (store.reconnecting) {
    return { cls: "status--busy", text: "Yeniden bağlanıyor...", title: "Bağlantı koptu; yazdıkların bağlanınca gönderilir" };
  }
  return { cls: "status--busy", text: "Bağlanıyor...", title: "" };
});

const pdfBusy = computed(() => !!(pdfExport.value && pdfExport.value.busy));

function commitTitle(e) {
  const t = (e.target.textContent || "").trim() || "Retro";
  store.setTitle(t);
  e.target.textContent = t;
}

/* Açıklama: başlığın altında tek paragraf. Başkası değiştirince (ör. Sprint Caps'i kazananı
   yapıştırıldığında) yazı soldan sağa açılarak gelir. */
const descEl = ref(null);
const descFresh = ref(false);
watch(
  () => store.description,
  (now, before) => {
    if (before !== undefined && now && now !== before) {
      descFresh.value = false;
      requestAnimationFrame(() => (descFresh.value = true));
    }
  },
);

function commitDescription(e) {
  const t = (e.target.textContent || "").trim().slice(0, 280);
  store.setDescription(t);
  e.target.textContent = t;
}

function onDescKeydown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    e.target.blur();
  }
}

function onTitleKeydown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    e.target.blur();
  }
}

function editTitle() {
  const el = titleEl.value;
  if (!el) return;
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

async function copyShare() {
  const ok = await store.shareLink();
  if (ok) {
    copied.value = true;
    showToast("Link kopyalandı. Ekibinle paylaş, aynı board'a katılsınlar.");
    setTimeout(() => (copied.value = false), 1600);
  }
}

const ownerCopied = ref(false);
async function copyOwnerLink() {
  const ok = await store.shareLink(true);
  if (ok) {
    ownerCopied.value = true;
    showToast("Yönetici linki kopyalandı. Yalnızca kendine sakla: açan herkes yönetici olur.");
    setTimeout(() => (ownerCopied.value = false), 1600);
  }
}

/* Yönetici rozeti: yöneticilik yeni alındığında bir kez parlar */
const crownFresh = ref(false);
watch(
  () => store.isOwner,
  (now, before) => {
    if (now && before === false) {
      crownFresh.value = false;
      requestAnimationFrame(() => (crownFresh.value = true));
    }
  },
);

async function claimOwner() {
  const ok = await askConfirm({
    title: "Bu retronun yöneticisi sen ol",
    body:
      "Bu oda, yönetici özelliğinden önce açılmış. Yöneticiliği alan kişi başlığı ve açıklamayı değiştirir, board'u temizler ve her kartı silebilir. Yalnızca bir kişi alabilir.",
    action: "Yönetici ol",
  });
  if (ok && (await store.claimOwner())) showToast("Artık bu retronun yöneticisisin 👑");
}

async function clearAll() {
  if (!store.items.length) {
    showToast("Silinecek madde yok.");
    return;
  }
  const ok = await askConfirm({
    title: "Tüm maddeler silinsin mi?",
    body: store.roomId
      ? "Maddeler board'daki herkes için silinir, geri alınamaz."
      : "Bu board'daki maddeler silinir, geri alınamaz.",
    action: "Maddeleri sil",
  });
  if (ok) store.clearAll();
}

function exportPdf() {
  if (pdfBusy.value) return;
  if (!store.items.length) {
    showToast("Dışa aktarılacak madde yok. Önce bir kolona madde ekle.");
    return;
  }
  pdfExport.value.export();
}
</script>

<template>
  <NConfigProvider abstract :theme-overrides="themeOverrides">
    <!-- Sayfa aksiyonu ortak üst barda durur (index.html içindeki #barActions) -->
    <Teleport to="#barActions">
      <button class="btn" type="button" @click="tplDialog.open()">
        <Icon name="plus" /><span>Yeni board</span>
      </button>
    </Teleport>

    <main class="wrap wrap--wide page" :class="`page--${view}`">
      <p v-if="view === 'loading'" class="status status--busy page__loading" role="status">Board yükleniyor...</p>

      <section v-else-if="view === 'needs-server'" class="empty page__state" aria-labelledby="stateTitle">
        <h2 id="stateTitle">Canlı odalar sunucu gerektirir</h2>
        <p v-if="store.mode === 'static'">
          Bu, hub'ın statik kopyası. Oda linkleri yalnızca tam hub'da açılır; burada board'u tek cihazda kullanabilirsin.
        </p>
        <p v-else>
          Retro Board sunucusuna şu an ulaşılamıyor, bu yüzden oda açılamadı. Biraz sonra sayfayı yenile ya da board'u tek
          cihazda kullan.
        </p>
        <div class="page__state-actions">
          <a class="btn btn--primary" :href="HOME_URL">Bu cihazda board aç</a>
          <a v-if="store.mode !== 'static'" class="btn" :href="`${HOME_URL}?room=${encodeURIComponent(store.roomId)}`">
            <Icon name="refresh" />Yeniden dene
          </a>
        </div>
      </section>

      <section v-else-if="view === 'notfound'" class="empty page__state" aria-labelledby="stateTitle">
        <h2 id="stateTitle">Bu oda bulunamadı</h2>
        <p v-if="store.mode === 'supabase'">
          Link yanlış olabilir ya da oda uzun süre kullanılmadığı için silinmiş olabilir (odalar 30 gün saklanır).
        </p>
        <p v-else>Link yanlış olabilir veya sunucu yeniden başlatılmış olabilir (odalar bellekte tutuluyor).</p>
        <div class="page__state-actions">
          <a class="btn btn--primary" :href="HOME_URL">Yeni board oluştur</a>
        </div>
      </section>

      <section v-else-if="view === 'empty'" class="empty page__state" aria-labelledby="stateTitle">
        <h2 id="stateTitle">Henüz board yok</h2>
        <p v-if="store.backend">
          Bir format seç, board o kolonlarla kurulsun. Linki paylaştığın herkes aynı board'a katılır, kartlar canlı
          eşitlenir.
        </p>
        <p v-else-if="store.mode === 'static'">
          Bir format seç, board o kolonlarla kurulsun. Bu, hub'ın statik kopyası: board yalnızca bu cihazda saklanır.
          Canlı oda, link ile paylaşım ve GIF araması tam hub'da çalışır.
        </p>
        <p v-else>
          Retro Board sunucusuna ulaşılamadı. Bir format seçersen board yalnızca bu cihazda kurulur; canlı oda ve GIF
          araması sunucu çalışınca geri gelir.
        </p>
        <div class="page__state-actions">
          <button class="btn btn--primary" type="button" @click="tplDialog.open()">
            <Icon name="plus" />Yeni board
          </button>
        </div>
      </section>

      <template v-else>
        <p v-if="store.roomGone" class="note note--bad page__note" role="alert">
          <Icon name="alert" />
          <span v-if="store.mode === 'supabase'">
            Bu oda artık yok (silinmiş olabilir). Yeni madde eklenemez; ekrandakileri PDF olarak indirip yeni bir
            board açabilirsin.
          </span>
          <span v-else>
            Bu oda sunucuda artık yok (sunucu yeniden başlamış olabilir, odalar bellekte tutuluyor). Yeni madde
            eklenemez; ekrandakileri PDF olarak indirip yeni bir board açabilirsin.
          </span>
        </p>
        <p v-else-if="!store.roomId && store.mode === 'static'" class="note page__note">
          <Icon name="info" />
          <span>
            Bu, hub'ın statik kopyası: board yalnızca bu cihazda saklanır. Canlı oda, link ile paylaşım ve GIF araması
            tam hub'da çalışır.
          </span>
        </p>
        <p v-else-if="!store.roomId && store.mode === 'offline'" class="note note--warn page__note">
          <Icon name="alert" />
          <span>
            Retro Board sunucusuna ulaşılamadı: board yalnızca bu cihazda saklanır. Canlı oda ve GIF araması sunucu
            çalışınca geri gelir; sayfayı yenileyip yeniden deneyebilirsin.
          </span>
        </p>

        <div class="board-head">
          <h2 class="board-head__title">
            <span
              ref="titleEl"
              class="board-title"
              :contenteditable="store.canAdmin ? 'true' : 'false'"
              role="textbox"
              aria-label="Board başlığı"
              spellcheck="false"
              @blur="commitTitle"
              @keydown="onTitleKeydown"
            >{{ store.title }}</span>
            <button
              v-if="store.canAdmin"
              class="btn btn--ghost btn--sm btn--icon"
              type="button"
              aria-label="Başlığı düzenle"
              title="Başlığı düzenle"
              @click="editTitle"
            >
              <Icon name="edit" />
            </button>
          </h2>


          <span class="status" :class="status.cls" role="status" :title="status.title || null">{{ status.text }}</span>

          <span
            v-if="store.roomId && store.isOwner"
            class="owner-badge"
            :class="{ 'is-new': crownFresh }"
            title="Başlığı, açıklamayı ve tüm kartları sen yönetirsin"
          >
            <span class="owner-badge__crown" aria-hidden="true">👑</span>Retro yöneticisi
          </span>
          <button
            v-else-if="store.roomId && !store.hasOwner && !store.roomGone"
            class="btn btn--sm owner-claim"
            type="button"
            title="Bu odanın henüz yöneticisi yok"
            @click="claimOwner"
          >
            <span aria-hidden="true">👑</span><span>Yönetici ol</span>
          </button>

          <ul v-if="store.participants.length" class="people" aria-label="Katılımcılar">
            <li v-for="p in store.participants" :key="p.id" class="badge">
              {{ p.name }}{{ store.me && p.id === store.me.id ? " (sen)" : "" }}
            </li>
          </ul>

          <div class="board-head__actions">
            <button
              v-if="store.roomId && !store.roomGone"
              class="btn"
              type="button"
              aria-label="Linki kopyala"
              title="Oda linkini kopyala"
              @click="copyShare"
            >
              <Icon :name="copied ? 'check' : 'link'" /><span>{{ copied ? "Kopyalandı" : "Linki kopyala" }}</span>
            </button>
            <button
              v-if="store.roomId && store.isOwner && store.ownerKey && !store.roomGone"
              class="btn"
              type="button"
              aria-label="Yönetici linkini kopyala"
              title="Başka bir cihazdan yönetici olarak açmak için. Kimseyle paylaşma."
              @click="copyOwnerLink"
            >
              <Icon :name="ownerCopied ? 'check' : 'link'" /><span>{{ ownerCopied ? "Kopyalandı" : "Yönetici linki" }}</span>
            </button>
            <button
              v-if="store.canAdmin"
              class="btn btn--danger"
              type="button"
              aria-label="Temizle"
              title="Tüm maddeleri sil"
              :aria-disabled="!store.items.length"
              @click="clearAll"
            >
              <Icon name="trash" /><span>Temizle</span>
            </button>
            <button
              class="btn btn--primary"
              type="button"
              aria-label="PDF olarak indir"
              title="Board'u PDF olarak indir"
              :aria-disabled="!store.items.length"
              :aria-busy="pdfBusy"
              @click="exportPdf"
            >
              <Icon name="pdf" /><span>{{ pdfBusy ? "PDF hazırlanıyor..." : "PDF olarak indir" }}</span>
            </button>
          </div>
        </div>

        <p
          ref="descEl"
          v-if="store.canAdmin || store.description"
          class="board-desc"
          :class="{ 'is-new': descFresh, 'is-empty': !store.description }"
          :contenteditable="store.canAdmin ? 'true' : 'false'"
          role="textbox"
          aria-label="Board açıklaması"
          data-placeholder="Açıklama ekle: ör. Sprint Caps'i kazanan altyazısı"
          spellcheck="false"
          @blur="commitDescription"
          @keydown="onDescKeydown"
        >{{ store.description }}</p>

        <TeaCheck v-if="store.columns.length" />

        <div v-if="store.columns.length" class="board">
          <BoardColumn v-for="(col, i) in store.columns" :key="col.key" :column="col" :index="i" />
        </div>
        <p v-else class="empty">
          Board'a bağlanılıyor. Sunucu yanıt verince kolonlar burada görünür.
        </p>
      </template>
    </main>

    <NameDialog ref="nameDialog" />
    <TemplateDialog ref="tplDialog" />
    <ConfirmDialog />
    <GifPicker />
    <PdfExport ref="pdfExport" />

    <div class="toast" :class="{ 'is-on': toast.on }" role="status" aria-live="polite">{{ toast.text }}</div>
  </NConfigProvider>
</template>
