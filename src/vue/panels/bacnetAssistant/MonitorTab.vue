<template>
  <div class="bxa-tab">
    <div class="bxa-kpis">
      <div class="bxa-kpi"><b>{{ rows.length }}</b><span>automates</span></div>
      <div class="bxa-kpi ok"><b>{{ count((r) => r.m.monitored) }}</b><span>supervisés</span></div>
      <div class="bxa-kpi" :class="{ warn: count(noProfile) }"><b>{{ count(noProfile) }}</b><span>sans profil</span></div>
      <div class="bxa-kpi" :class="{ crit: count((r) => r.comm === 'crit') }"><b>{{ count((r) => r.comm === "crit") }}</b><span>communication KO</span></div>
      <div class="bxa-kpi"><b>{{ count((r) => r.m.timeSeries !== "none") }}</b><span>historisés</span></div>
    </div>

    <div class="bxa-toolbar">
      <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (automate, réseau, profil)…" />
      <select class="bxa-inline" v-model="show">
        <option value="">Tous</option>
        <option value="on">Supervisés</option>
        <option value="off">Arrêtés</option>
        <option value="noprofile">Sans profil</option>
        <option value="ko">Communication KO</option>
      </select>
      <md-button class="md-dense" :disabled="loading" @click="load"><md-icon>refresh</md-icon> Actualiser</md-button>
    </div>

    <div class="bxa-toolbar bxa-selbar">
      <md-button
        class="md-raised md-primary md-dense"
        :disabled="!startable.length || busy || loading"
        :title="startable.length ? 'Démarre tous les automates affichés qui ont un profil et ne sont pas supervisés, avec l\'historique choisi' : 'Aucun automate à démarrer (profil manquant ou déjà supervisé)'"
        @click="startAll"
      >
        <md-icon>play_arrow</md-icon> Tout démarrer ({{ startable.length }})
      </md-button>
      <span class="bxa-muted">{{ selected.length }} sélectionné(s)</span>
      <span class="bxa-spacer"></span>
      <span class="bxa-muted">Historique</span>
      <select class="bxa-inline" v-model="bulkTimeSeries">
        <option v-for="o in TIME_SERIES" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <md-button class="md-dense" :disabled="!selected.length || busy" title="Change seulement l'historique des automates sélectionnés" @click="act('timeSeries')">Appliquer</md-button>
      <span class="bxa-muted bxa-sep">Indicateurs</span>
      <select class="bxa-inline" v-model="bulkIndicator" title="Indicateurs des automates sélectionnés">
        <option v-for="o in INDICATOR_CHOICES" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <md-button class="md-dense" :disabled="!selected.length || busy" title="Active ou désactive cet indicateur sur les automates sélectionnés" @click="applyIndicator">Appliquer</md-button>
      <md-button class="md-dense" :disabled="!selected.length || busy" title="Démarre les automates sélectionnés avec cet historique" @click="act('start')"><md-icon>play_arrow</md-icon> Démarrer</md-button>
      <md-button class="md-dense" :disabled="!selected.length || busy" @click="act('restart')"><md-icon>replay</md-icon> Redémarrer</md-button>
      <md-button class="md-dense md-accent" :disabled="!selected.length || busy" @click="act('stop')"><md-icon>stop</md-icon> Arrêter</md-button>
    </div>

    <div class="bxa-progress" v-if="loading || busy"><div class="bxa-indeterminate"></div></div>

    <div class="bxa-table-wrap">
      <table class="bxa-table">
        <thead>
          <tr>
            <th><input type="checkbox" :checked="allChecked" @change="toggleAll($event.target.checked)" /></th>
            <th>Automate</th><th>Réseau</th><th>Profil</th><th>Supervision</th><th>Historique</th><th title="Indicateurs suivis par l'organ pour cet automate : communication BACnet, ping réseau">Indicateurs</th><th>Communication</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in filtered" :key="r.d.id" :class="{ sel: selected.includes(r.d.id) }">
            <td><input type="checkbox" :value="r.d.id" v-model="selected" /></td>
            <td><b>{{ r.d.name || "(sans nom)" }}</b><br /><small>#{{ r.d.deviceId }} · {{ r.d.address }}</small></td>
            <td class="bxa-muted">{{ r.d.networkName }}</td>
            <td>
              <span v-if="r.m.profile">{{ r.m.profile }}</span>
              <button v-else class="bxa-tag warn bxa-tag-btn" title="Créer le profil de cet automate : points supervisés et fréquences" @click="editProfile(r.d)">aucun profil · créer</button>
            </td>
            <td>
              <span class="bxa-pill" :class="r.m.busy ? 'pending' : r.m.monitored ? 'ok' : ''">{{ r.m.busy ? "…" : r.m.monitored ? "en cours" : "arrêtée" }}</span>
            </td>
            <td>
              <select class="bxa-inline" :value="r.m.timeSeries" :disabled="r.m.busy || !r.m.profile" @change="store.monitorAction('timeSeries', [r.d.id], $event.target.value)">
                <option v-for="o in TIME_SERIES" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
            </td>
            <td class="bxa-nowrap">
              <button
                v-for="k in INDICATORS"
                :key="k.kind"
                class="bxa-chip"
                :class="{ on: (r.m.indicators || {})[k.kind] }"
                :disabled="r.m.busy || !r.m.hasListener"
                :aria-pressed="String(!!(r.m.indicators || {})[k.kind])"
                :title="r.m.hasListener ? `${k.help} — cliquer pour ${(r.m.indicators || {})[k.kind] ? 'désactiver' : 'activer'}` : 'Démarrez d\'abord la supervision de cet automate'"
                @click="store.monitorAction('indicator', [r.d.id], { kind: k.kind, enabled: !(r.m.indicators || {})[k.kind] })"
              >{{ k.short }}</button>
            </td>
            <td>
              <span class="bxa-pill" :class="r.comm" :title="commTitle(r.c)">{{ commLabel(r) }}</span>
            </td>
            <td class="num bxa-nowrap">
              <md-button class="md-icon-button md-dense" title="Démarrer" :disabled="r.m.busy || !r.m.profile || r.m.monitored" @click="store.monitorAction('start', [r.d.id])"><md-icon>play_arrow</md-icon></md-button>
              <md-button class="md-icon-button md-dense" title="Arrêter" :disabled="r.m.busy || !r.m.monitored" @click="store.monitorAction('stop', [r.d.id])"><md-icon>stop</md-icon></md-button>
              <md-button class="md-icon-button md-dense" :title="r.m.profile ? 'Modifier le profil : points supervisés et fréquences' : 'Créer le profil'" :disabled="r.m.busy" @click="editProfile(r.d)"><md-icon>playlist_add_check</md-icon></md-button>
              <md-button class="md-icon-button md-dense" title="Historique des indicateurs" @click="openIndicators(r.d)"><md-icon>insights</md-icon></md-button>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="bxa-empty" v-if="!rows.length">{{ loading ? "Lecture de l'état de supervision…" : "Aucun automate dans le graphe." }}</div>
    </div>

    <details class="bxa-card bxa-audit">
      <summary>Journal des commandes de la session ({{ state.writes.length }})</summary>
      <div class="bxa-scroll" style="max-height: 180px">
        <table class="bxa-table">
          <thead><tr><th>Heure</th><th>Automate</th><th>Objet</th><th>Valeur</th><th>Prio.</th><th>Résultat</th></tr></thead>
          <tbody>
            <tr v-for="(w, i) in state.writes" :key="i">
              <td>{{ new Date(w.t).toLocaleTimeString("fr-FR") }}</td>
              <td>{{ w.device }} #{{ w.deviceId }}</td>
              <td>{{ w.object }} <small>{{ w.point }}</small></td>
              <td>{{ w.value }}</td>
              <td>P{{ w.priority }}</td>
              <td><span class="bxa-tag" :class="w.result === 'success' ? 'ok' : w.result === 'error' ? 'crit' : 'info'">{{ w.result === "success" ? "OK" : w.result === "error" ? "échec" : "en cours" }}</span> <small>{{ w.error }}</small></td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<script>
import { healthOf } from "./store";
const { spinalPanelManagerService } = require("spinal-env-viewer-panel-manager-service");

import { TIME_SERIES, savedTimeSeries, saveTimeSeries, timeSeriesLabel } from "./prefs";

const NONE = { profile: "", monitored: false, timeSeries: "none", busy: true, hasListener: false, indicators: {} };

/** indicateurs réglables par automate (l'organ les applique à chaud) */
const INDICATORS = [
  { kind: "bacnet", short: "BACnet", label: "Communication BACnet", help: "Communication BACnet : statut, taux de réussite, temps de réponse, dernier échange" },
  { kind: "ping", short: "Ping", label: "Ping réseau", help: "Ping réseau (ICMP) : joignabilité et temps de réponse" },
];
const INDICATOR_CHOICES = INDICATORS.flatMap((k) => [
  { value: `${k.kind}:1`, label: `${k.label} : activer` },
  { value: `${k.kind}:0`, label: `${k.label} : désactiver` },
]);

export default {
  name: "MonitorTab",
  props: { store: { type: Object, required: true } },
  data() {
    this.TIME_SERIES = TIME_SERIES;
    this.INDICATORS = INDICATORS;
    this.INDICATOR_CHOICES = INDICATOR_CHOICES;
    return { state: this.store.state, filter: "", show: "", selected: [], bulkTimeSeries: savedTimeSeries(), bulkIndicator: INDICATOR_CHOICES[0].value, loading: false, busy: false };
  },
  watch: {
    bulkTimeSeries(value) {
      saveTimeSeries(value);
    },
  },
  computed: {
    rows() {
      return this.state.devices.map((d) => {
        const c = this.state.communication[d.id] || {};
        return { d, m: this.state.monitoring[d.id] || NONE, c, comm: healthOf(c.bacnetStatus !== undefined ? c.bacnetStatus : c.pingStatus) };
      });
    },
    filtered() {
      const f = this.filter.toLowerCase();
      return this.rows.filter((r) => {
        if (f && ![r.d.name, r.d.deviceId, r.d.address, r.d.networkName, r.m.profile].join(" ").toLowerCase().includes(f)) return false;
        if (this.show === "on") return r.m.monitored;
        if (this.show === "off") return !r.m.monitored;
        if (this.show === "noprofile") return !r.m.profile;
        if (this.show === "ko") return r.comm === "crit";
        return true;
      });
    },
    /** automates affichés démarrables en un clic : profil lié, pas déjà supervisés */
    startable() {
      return this.filtered.filter((r) => !r.m.busy && r.m.profile && !r.m.monitored).map((r) => r.d.id);
    },
    allChecked() {
      return this.filtered.length > 0 && this.filtered.every((r) => this.selected.includes(r.d.id));
    },
  },
  created() {
    this.load();
  },
  methods: {
    noProfile(r) {
      return !r.m.busy && !r.m.profile;
    },
    count(fn) {
      return this.rows.filter(fn).length;
    },
    async load() {
      this.loading = true;
      await this.store.run(() => this.store.loadMonitoring());
      this.loading = false;
      this.store.run(() => this.store.loadCommunication());
    },
    toggleAll(on) {
      const ids = this.filtered.map((r) => r.d.id);
      this.selected = on ? Array.from(new Set(this.selected.concat(ids))) : this.selected.filter((k) => !ids.includes(k));
    },
    /** éditeur de profil de l'automate, ouvert par-dessus l'onglet */
    editProfile(device) {
      this.state.profileFor = device.id;
    },
    async startAll() {
      const ids = this.startable;
      this.busy = true;
      await this.store.run(() => this.store.monitorAction("start", ids, this.bulkTimeSeries));
      this.busy = false;
      const started = ids.filter((id) => (this.state.monitoring[id] || {}).monitored).length;
      this.store.notify(`${started} automate(s) démarré(s) — historique « ${timeSeriesLabel(this.bulkTimeSeries)} »`);
    },
    async act(action) {
      this.busy = true;
      // Démarrer / Redémarrer appliquent l'historique choisi dans la barre : plus besoin de cliquer « Appliquer » avant
      await this.store.run(() => this.store.monitorAction(action, this.selected, action === "stop" ? undefined : this.bulkTimeSeries));
      this.busy = false;
    },
    async applyIndicator() {
      const [kind, on] = this.bulkIndicator.split(":");
      this.busy = true;
      await this.store.run(() => this.store.monitorAction("indicator", this.selected, { kind, enabled: on === "1" }));
      this.busy = false;
    },
    commLabel(r) {
      const c = r.c;
      if (c.bacnetStatus === undefined && c.pingStatus === undefined) return "—";
      const parts = [];
      if (c.bacnetStatus !== undefined) parts.push(String(c.bacnetStatus));
      if (c.failedPoints) parts.push(`${c.failedPoints} pt(s) en échec`);
      if (c.bacnetResponseTime !== undefined && c.bacnetResponseTime !== "") parts.push(`${Math.round(Number(c.bacnetResponseTime))} ms`);
      return parts.join(" · ") || String(c.pingStatus);
    },
    commTitle(c) {
      return Object.entries(c).map(([k, v]) => `${k} : ${v}`).join("\n");
    },
    openIndicators(d) {
      const ctx = this.store.params();
      spinalPanelManagerService.openPanel("indicator_details", { graph: ctx.graph, context: ctx.context, organ: ctx.organ, devices: [this.store.nodeOf(d.id)] });
    },
  },
};
</script>

<style>
.bxa-audit { flex: 0 0 auto; }
.bxa-sep { margin-left: 8px; }
.bxa-chip { font: inherit; font-size: 11px; line-height: 18px; padding: 0 8px; margin-right: 4px; border-radius: 9px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.25); background: transparent; color: inherit; opacity: 0.7; }
.bxa-chip.on { background: var(--md-theme-default-accent, #448aff); border-color: transparent; color: #fff; opacity: 1; }
.bxa-chip:disabled { cursor: not-allowed; opacity: 0.35; }
.bxa-chip:focus-visible { outline: 2px solid var(--md-theme-default-accent, #448aff); outline-offset: 1px; }
</style>
