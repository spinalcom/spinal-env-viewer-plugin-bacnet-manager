<!-- Champ de recherche : texte, ou expression régulière avec le bouton « .* ». v-model : { text, regex } -->
<template>
  <span class="bxa-searchbox" :class="{ regex: value.regex, invalid: !!error }">
    <input class="bxa-input" type="search" :value="value.text" :placeholder="value.regex ? 'Regex, ex. ^(SA|EA)_.*Press$' : placeholder" :aria-label="placeholder" :aria-invalid="String(!!error)"
      spellcheck="false" @input="emit({ text: $event.target.value })" />
    <button type="button" :aria-pressed="String(value.regex)" aria-label="Expression régulière"
      title="Expression régulière : ^ début, $ fin, | ou, .* n'importe quoi. Casse et accents ignorés." @click="toggle">.*</button>
    <span class="bxa-searchbox-error" v-if="error" :title="error">Expression régulière invalide</span>
  </span>
</template>

<script>
import { searchError } from "./search";

export default {
  name: "SearchBox",
  props: { value: { type: Object, required: true }, placeholder: { type: String, default: "" } },
  computed: {
    error() {
      return searchError(this.value);
    },
  },
  methods: {
    emit(change) {
      this.$emit("input", Object.assign({}, this.value, change));
    },
    toggle() {
      this.emit({ regex: !this.value.regex });
      this.$el.querySelector("input").focus();
    },
  },
};
</script>

<style>
.bxa-searchbox { position: relative; display: flex; min-width: 0; }
.bxa-toolbar .bxa-searchbox { flex: 1; min-width: 190px; }
.bxa-searchbox .bxa-input { flex: 1; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.bxa-searchbox.regex .bxa-input { font-family: monospace; }
.bxa-searchbox.invalid .bxa-input { border-color: var(--bxa-crit); }
.bxa-searchbox button {
  flex: 0 0 auto; width: 30px; padding: 0; font-family: monospace; font-size: 13px; color: var(--bxa-muted); cursor: pointer;
  background: var(--bxa-input); border: 1px solid var(--bxa-line); border-left: 0; border-radius: 0 4px 4px 0;
}
.bxa-searchbox button:hover { color: #fff; background: var(--bxa-hover); }
.bxa-searchbox.regex button { color: #fff; background: var(--bxa-accent); border-color: var(--bxa-accent); }
.bxa-searchbox-error { position: absolute; top: 100%; left: 0; z-index: 5; margin-top: 2px; padding: 2px 8px; border-radius: 4px; background: #c62828; color: #fff; font-size: 11px; white-space: nowrap; }
</style>
