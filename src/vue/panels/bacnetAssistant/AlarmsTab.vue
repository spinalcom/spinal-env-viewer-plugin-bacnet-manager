<!--
Onglet « Alarmes » : alarmes actives de tous les automates affichés, d'après la valeur des points d'alarme
(alarms.js) et l'indicateur « en alarme » de l'automate. Lecture seule.
-->
<template>
  <div class="bxa-tab bxa-alarms">
    <div class="bxa-toolbar">
      <input class="bxa-input bxa-search" type="search" v-model.trim="filter" placeholder="Filtrer (alarme, automate)…" />
      <select class="bxa-inline" v-model="deviceId" v-if="state.devices.length > 1">
        <option value="">Tous les automates</option>
        <option v-for="d in state.devices" :key="d.id" :value="d.id">{{ d.name || "#" + d.deviceId }}</option>
      </select>
      <label class="bxa-small bxa-opt" title="Alarmes de synthèse (« Active alarm group », « A-alarm active ») : elles répètent une alarme détaillée" v-if="summaryCount">
        <input type="checkbox" v-model="withSummary" /> Synthèses ({{ summaryCount }})
      </label>
      <span class="bxa-spacer"></span>
      <md-button class="md-dense" v-if="rows.length" @click="exportCsv"><md-icon>file_download</md-icon> CSV</md-button>
      <md-button class="md-raised md-primary md-dense" :disabled="busy || !total || !store.supportsPointValues()" :title="store.supportsPointValues() ? 'L\'organ relit toutes les alarmes sur les automates (lecture seule)' : 'Disponible avec un organ et un service BACnet à jour'" @click="store.readAlarms()">
        <md-icon>sync</md-icon> Relire sur les automates
      </md-button>
    </div>
    <div class="bxa-progress" v-if="busy"><div :style="{ width: alarms.progress + '%' }"></div></div>
    <div class="bxa-small bxa-muted" v-if="busy">{{ alarms.label }}</div>

    <div class="bxa-empty" v-if="!alarms.loaded && !busy">
      <p>Les points de {{ state.devices.length }} automate(s) doivent être chargés pour chercher les alarmes.</p>
      <md-button class="md-raised md-primary md-dense" :disabled="!state.devices.length" @click="store.loadAlarms()">Charger les alarmes</md-button>
    </div>

    <template v-if="alarms.loaded">
      <div class="bxa-table-wrap" v-if="rows.length">
        <table class="bxa-table">
          <thead><tr><th>Alarme</th><th>Automate</th><th>Objet</th><th>Active depuis</th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.pointId">
              <td>
                <button type="button" class="bxa-link bxa-alarm-name" title="Ouvrir la fiche du point" @click="state.drawer = r.pointId">{{ r.name || r.object }}</button>
                <span class="bxa-tag" v-if="r.summary">synthèse</span>
                <span class="bxa-tag crit" v-if="r.flagged" title="Status_Flags : l'automate signale cet objet en alarme ou en défaut">signalée par l'automate</span>
              </td>
              <td class="bxa-nowrap">{{ r.device }}</td>
              <td class="bxa-nowrap bxa-muted">{{ r.object }}</td>
              <td class="bxa-nowrap" :title="sinceHelp(r)">{{ since(r) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="bxa-empty" v-else-if="alarms.rows.length">Aucune alarme active ne correspond au filtre.</div>
      <div class="bxa-empty" v-else-if="!total">Aucun point d'alarme reconnu : le nom d'une entrée ou valeur binaire doit contenir « alarme », « défaut », « alarm » ou « fault ».</div>
      <div class="bxa-empty" v-else><md-icon class="bxa-ok">check_circle</md-icon><p>Aucune alarme active sur {{ total }} points d'alarme.</p></div>

      <div class="bxa-card bxa-alarm-devices bxa-scroll" v-if="total">
        <table class="bxa-table">
          <thead><tr><th>Automate</th><th class="num">Points d'alarme</th><th class="num">Actives</th><th>Valeurs</th></tr></thead>
          <tbody>
            <tr v-for="d in perDevice" :key="d.id">
              <td>{{ d.name }}</td>
              <td class="num">{{ d.total }}</td>
              <td class="num" :class="{ 'bxa-crit': d.active }">{{ d.active }}</td>
              <td>
                <span class="bxa-error" v-if="d.error" :title="d.error">relecture en échec : {{ d.error }}</span>
                <span v-else-if="d.at">relues sur l'automate à {{ clock(d.at) }}</span>
                <span v-else-if="d.monitored" class="bxa-muted">graphe Spinal · automate supervisé (selon son profil)</span>
                <span v-else class="bxa-warn">dernière récupération des variables : automate non supervisé</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<script>
import { downloadCsv } from "./store";

/** au-delà, le chargement des points de tous les automates est demandé par un bouton */
const AUTO_LOAD_DEVICES = 20;

export default {
  name: "AlarmsTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, filter: "", deviceId: "", withSummary: false };
  },
  computed: {
    alarms() {
      return this.state.alarms;
    },
    busy() {
      return this.alarms.busy;
    },
    total() {
      return Object.values(this.alarms.devices).reduce((n, d) => n + d.total, 0);
    },
    summaryCount() {
      return this.alarms.rows.filter((r) => r.repeated).length;
    },
    rows() {
      const q = this.filter.toLowerCase();
      return this.alarms.rows.filter((r) => (this.withSummary || !r.repeated) && (!this.deviceId || r.deviceNode === this.deviceId) && (!q || `${r.name} ${r.device} ${r.object}`.toLowerCase().includes(q)));
    },
    perDevice() {
      return this.state.devices
        .filter((d) => this.alarms.devices[d.id])
        .map((d) => ({
          id: d.id,
          name: `${d.name || "(sans nom)"} #${d.deviceId}`,
          active: this.alarms.rows.filter((r) => r.deviceNode === d.id && !r.repeated).length,
          monitored: !!(this.state.monitoring[d.id] && this.state.monitoring[d.id].monitored),
          ...this.alarms.devices[d.id],
        }));
    },
  },
  created() {
    if (!this.alarms.busy && this.state.devices.length && this.state.devices.length <= AUTO_LOAD_DEVICES) this.store.loadAlarms();
  },
  methods: {
    clock(t) {
      return new Date(t).toLocaleTimeString("fr-FR");
    },
    date(t) {
      return new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    },
    since(r) {
      if (!r.since) return `constatée le ${this.date(r.seenAt)}`;
      return `${r.exact ? "" : "avant le "}${this.date(r.since)}`;
    },
    sinceHelp(r) {
      if (!r.since) return "Heure d'apparition inconnue : le point n'a pas d'historique montrant le début de l'alarme";
      return r.exact ? "D'après l'historique du Hub, à la fréquence de lecture près" : "Déjà active au début de l'historique disponible (30 jours au plus)";
    },
    exportCsv() {
      downloadCsv("alarmes_bacnet.csv", [["Automate", "Objet", "Alarme", "Active depuis", "Synthèse"]].concat(this.rows.map((r) => [r.device, r.object, r.name, this.since(r), r.summary ? "oui" : ""])));
    },
  },
};
</script>

<style>
.bxa-alarms .bxa-empty .md-icon { font-size: 36px !important; width: 36px; height: 36px; }
.bxa-alarms .bxa-alarm-name { text-align: left; padding-left: 0; }
.bxa-alarm-devices { flex: 0 1 auto; }
.bxa-table-wrap ~ .bxa-alarm-devices { max-height: 40%; }
</style>
