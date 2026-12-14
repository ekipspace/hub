<script setup>
import { NModal } from "naive-ui";
import { confirmState, answerConfirm } from "../confirm";
</script>

<template>
  <NModal
    :show="confirmState.show"
    preset="card"
    class="rb-modal rb-modal--sm"
    role="alertdialog"
    :title="confirmState.title"
    bordered
    :closable="false"
    @update:show="(v) => !v && answerConfirm(false)"
  >
    <div class="rb-form">
      <p class="muted">{{ confirmState.body }}</p>
      <div class="rb-form__actions">
        <button class="btn" type="button" @click="answerConfirm(false)">Vazgeç</button>
        <button class="btn btn--danger" type="button" data-role="confirm" @click="answerConfirm(true)">{{ confirmState.action }}</button>
      </div>
    </div>
  </NModal>
</template>
