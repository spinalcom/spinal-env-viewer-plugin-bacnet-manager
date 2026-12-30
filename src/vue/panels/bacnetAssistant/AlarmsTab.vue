<!--
Onglet « Alarmes » : alarmes actives de tous les automates affichés, d'après la valeur des points d'alarme
(alarms.js) et l'indicateur « en alarme » de l'automate. Lecture seule.
-->
<template>
  <div class="bxa-tab bxa-alarms">
    <div class="bxa-toolbar">
      <search-box v-model="filter" placeholder="Filtrer (alarme, automate)…" />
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
      <!-- alarmes dont la valeur affichée ne prouve pas l'état actuel -->
      <div class="bxa-alarm-warning" v-if="doubtful.length && rows.length">
        <md-icon>warning</md-icon>
        <span>{{ doubtText }} : d'autres alarmes peuvent être actives.</span>
      </div>
      <div class="bxa-table-wrap" v-if="rows.length">
        <table class="bxa-table">
          <thead><tr><th>Alarme</th><th>Automate</th><th>Objet</th><th>Active depuis</th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.pointId">
              <td>
                <button type="button" class="bxa-link bxa-alarm-name" title="Ouvrir la fiche du point" @click="state.drawer = r.pointId">{{ r.name || r.object }}</button>
                <span class="bxa-tag" v-if="r.summary">synthèse</span>
                <span class="bxa-tag crit" v-if="r.flagged" title="Status_Flags : l'automate signale cet objet en alarme ou en défaut">signalée par l'automate</span>
                <span class="bxa-tag" v-if="!trust[r.deviceNode].ok" :title="whyText(trust[r.deviceNode], state.alarms.devices[r.deviceNode])">état non confirmé</span>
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
      <div class="bxa-empty" v-else-if="doubtful.length">
        <md-icon class="bxa-warn">warning</md-icon>
        <p><b>{{ doubtText }}{{ checking ? " (vérification en cours…)" : "." }}</b></p>
        <p>Aucune alarme dans les dernières valeurs connues, mais elles ne prouvent pas l'état actuel.
          <template v-if="store.supportsPointValues()">Cliquez sur « Relire sur les automates ».</template>
          <template v-else>Démarrez un organ à jour pour les relire, ou supervisez les alarmes dans le profil des automates.</template>
        </p>
      </div>
      <div class="bxa-empty" v-else-if="checking"><p>Vérification de la supervision des alarmes…</p></div>
      <div class="bxa-empty" v-else><md-icon class="bxa-ok">check_circle</md-icon><p>Aucune alarme active sur {{ total }} points d'alarme.</p></div>

      <div class="bxa-card bxa-alarm-devices bxa-scroll" v-if="total">
        <table class="bxa-table">
          <thead><tr><th>Automate</th><th class="num">Points d'alarme</th><th class="num" title="Alarmes lues par la supervision, d'après le profil de l'automate (sans les synthèses)">Supervisées</th><th class="num">Actives</th><th>Valeurs</th></tr></thead>
          <tbody>
            <tr v-for="d in perDevice" :key="d.id">
              <td>{{ d.name }}</td>
              <td class="num">{{ d.total }}</td>
              <td class="num" :class="{ 'bxa-warn': d.supervisedText !== '…' && d.monitored && d.supervised < d.needed }">{{ d.supervisedText }}</td>
              <td class="num" :class="{ 'bxa-crit': d.active }">{{ d.active }}</td>
              <td>
                <span class="bxa-error" v-if="d.error" :title="d.error">relecture en échec : {{ d.error }}</span>
                <span v-else-if="!d.total" class="bxa-muted">—</span>
                <span v-else-if="d.trust.ok && d.trust.lastAt === d.at">relues sur l'automate à {{ clock(d.at) }}</span>
                <span v-else-if="d.trust.ok">à jour · dernière réponse {{ ago(d.trust.lastAt) }}</span>
                <span v-else-if="d.trust.why === 'checking'" class="bxa-muted">vérification…</span>
                <span v-else class="bxa-warn">{{ whyText(d.trust, d) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <event-log-card :store="store" />
  </div>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { downloadCsv } from "./store";
import { agoSince } from "./format";
import { alarmTrust } from "./alarms";
import EventLogCard from "./EventLogCard.vue";

/** au-delà, le chargement des points de tous les automates est demandé par un bouton */
const AUTO_LOAD_DEVICES = 20;

export default {
  name: "AlarmsTab",
  components: { SearchBox, EventLogCard },
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, filter: newSearch(), deviceId: "", withSummary: false, now: Date.now() };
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
    /** confiance dans les valeurs de chaque automate (voir alarms.js) */
    trust() {
      const out = {};
      for (const d of this.state.devices) {
        const track = this.alarms.devices[d.id];
        // sans point d'alarme (sonde signalée par l'automate) : valable seulement si l'état vient d'être lu
        out[d.id] = alarmTrust(track || {}, !!(this.state.monitoring[d.id] || {}).monitored, this.state.communication[d.id], this.now);
      }
      return out;
    },
    withAlarms() {
      return this.state.devices.filter((d) => (this.alarms.devices[d.id] || {}).total && (!this.deviceId || d.id === this.deviceId));
    },
    checking() {
      return this.withAlarms.some((d) => this.trust[d.id].why === "checking");
    },
    doubtful() {
      return this.withAlarms.filter((d) => !this.trust[d.id].ok && this.trust[d.id].why !== "checking");
    },
    doubtText() {
      const n = this.doubtful.length;
      const all = this.withAlarms.length;
      return n === all ? (all > 1 ? `État des alarmes non confirmé sur les ${all} automates` : "État des alarmes non confirmé") : `État des alarmes non confirmé sur ${n} automate(s) sur ${all}`;
    },
    summaryCount() {
      return this.alarms.rows.filter((r) => r.repeated).length;
    },
    rows() {
      const match = matcher(this.filter);
      return this.alarms.rows.filter((r) => (this.withSummary || !r.repeated) && (!this.deviceId || r.deviceNode === this.deviceId) && match(r.name, r.device, r.object));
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
          trust: this.trust[d.id],
          supervisedText: this.supervisedText(d.id),
        }));
    },
  },
  created() {
    // l'âge des valeurs avance, et l'organ publie les dernières réponses dans le graphe
    this.timer = setInterval(async () => {
      if (this.alarms.loaded && !this.busy) await this.store.loadCommunication(this.withAlarms.map((d) => d.id));
      this.now = Date.now();
    }, 60000);
    if (!this.alarms.busy && this.state.devices.length && this.state.devices.length <= AUTO_LOAD_DEVICES) this.store.loadAlarms();
  },
  beforeDestroy() {
    clearInterval(this.timer);
  },
  watch: {
    // relecture terminée : l'heure de référence suit
    busy(on) {
      if (!on) this.now = Date.now();
    },
  },
  methods: {
    ago: agoSince,
    supervisedText(id) {
      const d = this.alarms.devices[id];
      if (!d.total) return "—";
      if (!(this.state.monitoring[id] || {}).monitored) return "0";
      if (d.coverageError) return "?";
      return d.supervised === null ? "…" : `${d.supervised} / ${d.needed}`;
    },
    /** pourquoi les valeurs de l'automate ne prouvent pas l'état actuel */
    whyText(trust, d) {
      const last = trust.lastAt ? `dernière lecture ${agoSince(trust.lastAt).replace(/^(?=\d)/, "le ")}` : "date de lecture inconnue";
      const reasons = {
        stopped: `supervision arrêtée · ${last}`,
        error: `profil illisible · ${last}`,
        none: `aucune alarme supervisée par le profil · ${last}`,
        partial: d && d.needed ? `${d.needed - d.supervised} alarme(s) non supervisée(s) par le profil` : last,
        never: "supervisé, mais aucune réponse connue de l'automate",
        old: `valeurs anciennes · ${last} (organ arrêté ?)`,
      };
      return reasons[trust.why] || "";
    },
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
.bxa-alarm-warning { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; color: var(--bxa-warn); font-size: 12.5px; }
.bxa-alarm-warning .md-icon { margin: 0; color: var(--bxa-warn) !important; }
.bxa-alarms .bxa-empty .md-icon { font-size: 36px !important; width: 36px; height: 36px; }
.bxa-alarms .bxa-alarm-name { text-align: left; padding-left: 0; }
.bxa-alarms { overflow-y: auto; }
.bxa-alarms .bxa-table-wrap { min-height: 130px; }
.bxa-alarm-devices { flex: 0 1 auto; min-height: 90px; }
.bxa-table-wrap ~ .bxa-alarm-devices { max-height: 40%; }
</style>
