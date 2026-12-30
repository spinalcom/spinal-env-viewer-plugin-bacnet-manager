<template>
  <!-- une ligne de la table des points : composant à part pour qu'une valeur ou un réglage ne redessine que sa ligne -->
  <tr class="bxa-clickable bxa-prow-main" @click="$emit('open', point)">
    <td class="bxa-nowrap"><b>{{ type.short }}{{ point.instance }}</b><i v-if="type.cmd" class="md-icon md-icon-font bxa-cmd" title="Commandable : valeur modifiable depuis la fiche du point">touch_app</i><i v-if="anomalies.length" class="md-icon md-icon-font bxa-anomaly" :class="anomalies[0].tone" :title="anomalies.map((a) => a.label).join(', ')">error_outline</i></td>
    <td :title="[point.name, point.description, point.group].filter(Boolean).join(' — ')">{{ point.name }} <small class="bxa-muted" v-if="point.description">{{ point.description }}</small></td>
    <td class="num bxa-val" :title="value.text + (value.unit ? ' ' + value.unit : '')">
      <span :key="flash ? t : 0" class="bxa-val-in" :class="['k-' + value.kind, { 'bxa-flash': flash }]">{{ value.text }}<small v-if="value.unit">{{ value.unit }}</small></span>
    </td>
    <td v-if="showSup" @click.stop>
      <select
        v-if="sup"
        class="bxa-inline bxa-sup"
        :class="{ off: sup.interval === '0', cov: sup.interval === 'COV', pending }"
        :disabled="pending"
        :title="supValue === 'family' ? 'Fréquence de la famille (profil automatique) : cliquer pour la changer' : 'Cliquer pour changer la fréquence'"
        @mouseenter="armed = true"
        @focus="armed = true"
        @mousedown="armed = true"
        @change="$emit('set', point, $event.target.value)"
      >
        <template v-if="armed">
          <option v-for="o in allOptions" :key="o.value" :value="o.value" :selected="o.value === supValue">{{ o.value === "family" ? "Famille · " + familyLabel : o.label }}</option>
        </template>
        <option v-else :value="supValue" selected>{{ supLabel }}</option>
      </select>
      <span v-else class="bxa-muted bxa-small" title="Objet absent du profil : relisez les objets (profil automatique) ou complétez le profil dans « Profil »">hors profil</span>
    </td>
    <td class="num bxa-nowrap">
      <button class="bxa-chart-btn" title="Ouvrir l'historique dans « Endpoint Chart viewer »" @click.stop="$emit('chart', point)"><i class="md-icon md-icon-font md-theme-default">show_chart</i></button>
      <i class="md-icon md-icon-font md-theme-default bxa-chev">chevron_right</i>
    </td>
  </tr>
</template>

<script>
import { valueParts, objectType } from "./store";
import { anomaliesOf } from "./pointStatus";
import { intervalKey, intervalLabel } from "./profilePlan";

export default {
  name: "PointRow",
  props: {
    point: { type: Object, required: true },
    live: { type: Object, default: null }, // { t, flash } : dernière mise à jour reçue (clignotement de la valeur)
    status: { type: Object, default: null }, // état réel lu sur l'automate (alarme, défaut…)
    showSup: { type: Boolean, default: false },
    sup: { type: Object, default: null }, // { interval, override, absent }
    auto: { type: Boolean, default: false }, // profil avec fréquences par famille : « famille » possible
    options: { type: Array, required: true },
    familyLabel: { type: String, default: "Famille" },
    pending: { type: Boolean, default: false },
  },
  data() {
    return { armed: false }; // liste complète des fréquences construite au survol seulement
  },
  computed: {
    anomalies() {
      return anomaliesOf(this.status);
    },
    supLabel() {
      if (this.supValue === "family") return this.familyLabel;
      const o = this.options.find((x) => x.value === this.supValue);
      return o ? o.label : intervalLabel(this.supValue);
    },
    /** options, plus la fréquence actuelle si elle est personnalisée (réglée dans l'éditeur de profil) */
    allOptions() {
      if (this.supValue === "family" || this.options.some((o) => o.value === this.supValue)) return this.options;
      return [...this.options, { value: this.supValue, label: intervalLabel(this.supValue) + " (personnalisé)" }];
    },
    type() {
      return objectType(this.point.typeId);
    },
    t() {
      return this.live ? this.live.t : 0;
    },
    flash() {
      return !!(this.live && this.live.flash);
    },
    value() {
      return valueParts(this.point);
    },
    supValue() {
      const s = this.sup;
      if (!s) return "";
      if (this.auto && !s.override) return "family";
      return s.override ? intervalKey(s.override) : s.interval;
    },
  },
};
</script>

<style>
/* valeurs : chiffres clairs, couleur distincte, unité courte en retrait */
.bxa-table td.bxa-val { overflow: hidden; text-overflow: ellipsis; }
.bxa-val-in { font-weight: 600; font-size: 13px; padding: 1px 4px; border-radius: 3px; }
.bxa-anomaly { font-size: 15px !important; width: 15px; min-width: 15px; height: 15px; margin: 0 0 0 3px; vertical-align: -3px; cursor: help; }
.bxa-anomaly.crit { color: var(--bxa-crit) !important; }
.bxa-anomaly.warn { color: var(--bxa-warn) !important; }
.bxa-val-in.k-num { color: #8fd3ff; }
.bxa-val-in.k-text { color: #e6e6e6; }
.bxa-val-in.k-empty { color: var(--bxa-muted); font-weight: 400; }
.bxa-val-in.k-on { color: #a5e8a8; }
.bxa-val-in.k-off { color: #bdbdbd; font-weight: 500; }
.bxa-val-in small { margin-left: 3px; font-size: 11.5px; font-weight: 400; color: rgba(255, 255, 255, 0.72) !important; }
</style>
