<template>
  <!-- ligne de l'éditeur de profil (hauteur fixe : la table n'affiche que les lignes visibles) -->
  <tr class="bxa-prow" :class="{ 'bxa-off': !on, 'bxa-sel': selected }" @click="onRowClick">
    <td class="bxa-pcheck"><input type="checkbox" :checked="selected" :disabled="disabled" @click.stop="onCheck" /></td>
    <td class="bxa-nowrap"><b>{{ row.short }}{{ row.instance }}</b> <span class="bxa-tag" v-if="row.isNew" title="Absent du profil : il y sera ajouté">nouveau</span></td>
    <td class="bxa-ellipsis" :title="row.name">{{ row.name }}</td>
    <td @click.stop>
      <select class="bxa-inline bxa-sup" :class="{ off: !on, cov: value === 'COV' }" :disabled="disabled" @change="$emit('set', row.key, $event.target.value)">
        <option v-for="o in options" :key="o.value" :value="o.value" :selected="o.value === value">{{ o.label }}</option>
      </select>
    </td>
  </tr>
</template>

<script>
import { intervalOptions } from "./profilePlan";

export default {
  name: "ProfileRow",
  props: {
    row: { type: Object, required: true },
    index: { type: Number, required: true }, // position dans la liste filtrée (sélection par plage avec Maj)
    value: { type: String, default: "0" }, // clé d'intervalle : "0", "COV" ou ms
    selected: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
  },
  computed: {
    on() {
      return this.value !== "0";
    },
    options() {
      return intervalOptions(this.value);
    },
  },
  methods: {
    onCheck(event) {
      this.$emit("select", this.index, event.target.checked, event.shiftKey);
    },
    onRowClick(event) {
      if (this.disabled || event.target.closest("select")) return;
      this.$emit("select", this.index, !this.selected, event.shiftKey);
    },
  },
};
</script>
