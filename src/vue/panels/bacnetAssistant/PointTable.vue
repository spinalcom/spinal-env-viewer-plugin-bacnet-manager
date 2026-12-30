<!--
Table virtualisée des points de l'automate affiché : seules les lignes visibles sont dessinées.
Composant à part : le défilement ne redessine qu'elle, pas tout l'onglet (liste des automates, en-tête…).
-->
<template>
  <div class="bxa-table-wrap bxa-vtable" ref="scroller" @scroll="onScroll">
    <table class="bxa-table">
      <colgroup>
        <col style="width: 92px" /><col /><col style="width: 150px" />
        <col v-if="sup.profile" style="width: 120px" /><col style="width: 34px" />
      </colgroup>
      <thead>
        <tr><th>Objet</th><th>Nom</th><th class="num">Valeur</th><th v-if="sup.profile" :title="'Fréquence de lecture par l\'organ (profil « ' + sup.profile.name + ' ») : cliquer pour la changer'">Supervision</th><th></th></tr>
      </thead>
      <tbody>
        <tr v-if="view.start" class="bxa-spacer" :style="{ height: view.start * ROW_H + 'px' }"><td :colspan="cols"></td></tr>
        <PointRow
          v-for="p in view.rows"
          :key="p.id"
          :point="p"
          :live="live[p.id] || null"
          :status="status[p.id] || null"
          :show-sup="!!sup.profile"
          :sup="sup.points[store.pointKey(p)] || null"
          :auto="families"
          :options="options"
          :family-label="familyLabel(p)"
          :pending="!!pending[store.pointKey(p)]"
          @open="$emit('open', $event)"
          @chart="(point) => store.openChart(point.id)"
          @set="(point, value) => $emit('set', [point], value)"
        />
        <tr v-if="view.after" class="bxa-spacer" :style="{ height: view.after * ROW_H + 'px' }"><td :colspan="cols"></td></tr>
      </tbody>
    </table>
  </div>
</template>

<script>
import PointRow from "./PointRow.vue";
import { PROFILE_OBJECT_TYPES } from "./profilePlan";

const ROW_H = 34; // hauteur fixe d'une ligne (px)
const OVERSCAN = 10; // lignes dessinées en plus au-dessus et au-dessous de la zone visible
const CHUNK = 10; // la fenêtre dessinée avance par paquets de 10 lignes : la plupart des crans de molette ne redessinent rien

export default {
  name: "PointTable",
  components: { PointRow },
  props: {
    store: { type: Object, required: true },
    points: { type: Array, required: true }, // points filtrés
    live: { type: Object, required: true },
    status: { type: Object, required: true }, // états réels lus, par point
    sup: { type: Object, required: true },
    families: { type: Boolean, default: false },
    options: { type: Array, required: true },
    familyLabels: { type: Object, required: true },
    pending: { type: Object, required: true },
    resetKey: { type: String, default: "" }, // automate ou filtre changé : retour en haut
  },
  data() {
    this.ROW_H = ROW_H;
    return { chunk: 0, viewHeight: 600 }; // chunk : paquet de lignes en haut de la zone visible
  },
  computed: {
    cols() {
      return this.sup.profile ? 5 : 4;
    },
    view() {
      const total = this.points.length;
      const first = Math.max(0, (this.chunk - 1) * CHUNK);
      const last = Math.min(total, (this.chunk + 1) * CHUNK + Math.ceil(this.viewHeight / ROW_H) + OVERSCAN);
      return { start: first, after: Math.max(0, total - last), rows: this.points.slice(first, last) };
    },
  },
  watch: {
    resetKey() {
      const el = this.$refs.scroller;
      if (el) el.scrollTop = 0;
      this.chunk = 0;
      this.$nextTick(this.measure);
    },
  },
  mounted() {
    window.addEventListener("resize", this.measure);
    this.$nextTick(this.measure);
  },
  beforeDestroy() {
    window.removeEventListener("resize", this.measure);
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
  },
  methods: {
    measure() {
      const el = this.$refs.scroller;
      if (el && el.clientHeight) this.viewHeight = el.clientHeight;
    },
    onScroll() {
      if (this.scrollFrame) return;
      this.scrollFrame = requestAnimationFrame(() => {
        this.scrollFrame = null;
        const el = this.$refs.scroller;
        if (!el) return;
        // on ne redessine qu'en changeant de paquet de lignes
        const chunk = Math.floor(el.scrollTop / ROW_H / CHUNK);
        if (chunk !== this.chunk) this.chunk = chunk;
      });
    },
    familyLabel(p) {
      const def = PROFILE_OBJECT_TYPES[p.typeId];
      return (def && this.familyLabels[def.category]) || "—";
    },
  },
};
</script>
