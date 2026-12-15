<script setup>
/* Yönlendirme adresteki parametreyle:
     (yok)        hazırlık ve katılım ekranı
     ?host=KOD    sunum ekranı (oturumu açan tarayıcıda)
     ?join=KOD    katılımcı ekranı */
import { ref, onMounted } from "vue";
import Home from "./components/Home.vue";
import HostLive from "./components/HostLive.vue";
import PlayerView from "./components/PlayerView.vue";
import { detectMode } from "./transport";

const q = new URLSearchParams(location.search);
const clean = (v) => (v || "").replace(/\D/g, "").slice(0, 6);
const host = clean(q.get("host"));
const join = clean(q.get("join"));

const transport = ref(null);
onMounted(async () => {
  transport.value = await detectMode();
});
</script>

<template>
  <div v-if="!transport" class="boot" aria-busy="true"><span class="dots"><i></i><i></i><i></i></span></div>
  <HostLive v-else-if="host.length === 6" :code="host" :transport="transport" />
  <PlayerView v-else-if="join.length === 6" :code="join" :transport="transport" />
  <Home v-else :mode="transport.mode" />
</template>
