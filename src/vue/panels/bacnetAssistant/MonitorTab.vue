<template>
  <div class="bxa-tab">
    <!-- recherche, filtres-compteurs, démarrage groupé -->
    <div class="bxa-toolbar">
      <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (automate, réseau, profil)…" />
      <nav class="bxa-filters">
        <button v-for="f in filters" :key="f.id" type="button" class="bxa-filter" :class="[f.tone, { on: show === f.id }]" :aria-pressed="String(show === f.id)" @click="show = show === f.id && f.id ? '' : f.id">
          <b>{{ f.count }}</b> {{ f.label }}
        </button>
      </nav>
      <span class="bxa-spacer"></span>
      <md-button class="md-icon-button md-dense" title="Actualiser l'état de supervision" :disabled="loading" @click="load"><md-icon>refresh</md-icon></md-button>
      <span class="bxa-split" v-if="startable.length">
        <md-button class="md-raised md-primary md-dense" :disabled="busy || loading" :title="`Démarre les ${startable.length} automate(s) affichés qui ont un profil et ne sont pas supervisés — historique « ${timeSeriesLabel(bulkTimeSeries)} »`" @click="startAll">
          <md-icon>play_arrow</md-icon> Tout démarrer ({{ startable.length }})
        </md-button>
        <bxa-menu btn-class="bxa-split-more" :title="'Historique au démarrage : ' + timeSeriesLabel(bulkTimeSeries)">
          <template #trigger><i class="md-icon md-icon-font md-theme-default">arrow_drop_down</i></template>
          <div class="bxa-menu-head">Historique au démarrage</div>
          <button v-for="o in TIME_SERIES" :key="o.value" type="button" :class="{ on: bulkTimeSeries === o.value }" @click="bulkTimeSeries = o.value">{{ o.label }}</button>
        </bxa-menu>
      </span>
    </div>

    <!-- actions sur la sélection : seulement quand des automates sont cochés -->
    <div class="bxa-toolbar bxa-selbar" v-if="selected.length">
      <b>{{ selected.length }} sélectionné(s)</b>
      <md-button class="md-dense" :disabled="busy" :title="`Démarre les automates sélectionnés — historique « ${timeSeriesLabel(bulkTimeSeries)} »`" @click="act('start')"><md-icon>play_arrow</md-icon> Démarrer</md-button>
      <md-button class="md-dense" :disabled="busy" @click="act('stop')"><md-icon>stop</md-icon> Arrêter</md-button>
      <bxa-menu :disabled="busy" title="Autres actions sur la sélection">
        <template #trigger>Plus <i class="md-icon md-icon-font md-theme-default">arrow_drop_down</i></template>
        <button type="button" @click="act('restart')"><i class="md-icon md-icon-font">replay</i> Redémarrer</button>
        <hr />
        <div class="bxa-menu-head">Historique</div>
        <button v-for="o in TIME_SERIES" :key="o.value" type="button" :class="{ on: bulkTimeSeries === o.value }" @click="setBulkTimeSeries(o.value)">{{ o.label }}</button>
        <hr />
        <div class="bxa-menu-head">Indicateurs</div>
        <template v-for="k in INDICATORS">
          <button :key="k.kind + 'on'" type="button" @click="applyIndicator(k.kind, true)">{{ k.label }} : activer</button>
          <button :key="k.kind + 'off'" type="button" @click="applyIndicator(k.kind, false)">{{ k.label }} : désactiver</button>
        </template>
      </bxa-menu>
      <span class="bxa-spacer"></span>
      <button class="bxa-link" type="button" @click="selected = []">Désélectionner</button>
    </div>

    <div class="bxa-progress" v-if="loading || busy"><div class="bxa-indeterminate"></div></div>

    <div class="bxa-table-wrap">
      <table class="bxa-table bxa-monitor">
        <thead>
          <tr>
            <th class="bxa-check-col"><input type="checkbox" :checked="allChecked" title="Tout sélectionner" @change="toggleAll($event.target.checked)" /></th>
            <th>Automate</th><th v-if="multiNetwork">Réseau</th><th>Profil</th><th>Supervision</th>
            <th title="Indicateurs suivis par l'organ pour cet automate : communication BACnet, ping réseau">Indicateurs</th><th>Communication</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in filtered" :key="r.d.id" :class="{ sel: selected.includes(r.d.id) }">
            <td class="bxa-check-col"><input type="checkbox" :value="r.d.id" v-model="selected" /></td>
            <td><b>{{ r.d.name || "(sans nom)" }}</b> <small>#{{ r.d.deviceId }} · {{ r.d.address }}</small></td>
            <td v-if="multiNetwork" class="bxa-muted">{{ r.d.networkName }}</td>
            <td>
              <span v-if="r.m.profile">{{ r.m.profile }}</span>
              <button v-else-if="!r.m.busy" class="bxa-tag warn bxa-tag-btn" title="Créer le profil de cet automate : points supervisés et fréquences" @click="editProfile(r.d)">aucun profil · créer</button>
            </td>
            <td class="bxa-nowrap">
              <span class="bxa-pill" :class="r.m.busy ? 'pending' : r.m.monitored ? 'ok' : ''">{{ r.m.busy ? "…" : r.m.monitored ? "en cours" : "arrêtée" }}</span>
              <small v-if="r.m.profile && !r.m.busy" :title="'Historique : ' + timeSeriesLabel(r.m.timeSeries)"> · {{ timeSeriesShort(r.m.timeSeries) }}</small>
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
              <md-button v-if="r.m.monitored" class="md-icon-button md-dense" title="Arrêter la supervision" :disabled="r.m.busy" @click="store.monitorAction('stop', [r.d.id])"><md-icon>stop</md-icon></md-button>
              <md-button v-else-if="r.m.profile" class="md-icon-button md-dense" title="Démarrer la supervision" :disabled="r.m.busy" @click="store.monitorAction('start', [r.d.id])"><md-icon>play_arrow</md-icon></md-button>
              <span v-else class="bxa-icon-gap"></span>
              <bxa-menu :disabled="r.m.busy" :title="'Autres actions pour « ' + (r.d.name || r.d.deviceId) + ' »'">
                <button type="button" @click="editProfile(r.d)"><i class="md-icon md-icon-font">playlist_add_check</i> {{ r.m.profile ? "Modifier le profil" : "Créer le profil" }}</button>
                <button v-if="r.m.monitored" type="button" @click="store.monitorAction('restart', [r.d.id])"><i class="md-icon md-icon-font">replay</i> Redémarrer</button>
                <button type="button" @click="openIndicators(r.d)"><i class="md-icon md-icon-font">insights</i> Historique des indicateurs</button>
                <template v-if="r.m.profile">
                  <hr />
                  <div class="bxa-menu-head">Historique</div>
                  <button v-for="o in TIME_SERIES" :key="o.value" type="button" :class="{ on: r.m.timeSeries === o.value }" @click="store.monitorAction('timeSeries', [r.d.id], o.value)">{{ o.label }}</button>
                </template>
              </bxa-menu>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="bxa-empty" v-if="!filtered.length">{{ loading ? "Lecture de l'état de supervision…" : rows.length ? "Aucun automate ne correspond au filtre." : "Aucun automate dans le graphe." }}</div>
    </div>

    <details class="bxa-card bxa-audit" v-if="state.writes.length">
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

import { TIME_SERIES, INDICATORS, savedTimeSeries, saveTimeSeries, timeSeriesLabel, timeSeriesShort } from "./prefs";
import BxaMenu from "./BxaMenu.vue";


const NONE = { profile: "", monitored: false, timeSeries: "none", busy: true, hasListener: false, indicators: {} };


export default {
  name: "MonitorTab",
  components: { BxaMenu },
  props: { store: { type: Object, required: true } },
  data() {
    this.TIME_SERIES = TIME_SERIES;
    this.INDICATORS = INDICATORS;
    return { state: this.store.state, filter: "", show: "", selected: [], bulkTimeSeries: savedTimeSeries(), loading: false, busy: false };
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
        if (this.show === "off") return !r.m.monitored && !this.noProfile(r);
        if (this.show === "noprofile") return !r.m.profile;
        if (this.show === "ko") return r.comm === "crit";
        return true;
      });
    },
    /** filtres-compteurs : remplacent les cartes de chiffres et la liste « Tous / Supervisés… » ; ceux à 0 sont masqués */
    filters() {
      const list = [
        { id: "", label: "automates", count: this.rows.length },
        { id: "on", label: "supervisés", count: this.count((r) => r.m.monitored), tone: "ok" },
        { id: "off", label: "arrêtés", count: this.count((r) => !r.m.monitored && !this.noProfile(r)) },
        { id: "noprofile", label: "sans profil", count: this.count(this.noProfile), tone: "warn" },
        { id: "ko", label: "communication KO", count: this.count((r) => r.comm === "crit"), tone: "crit" },
      ];
      return list.filter((f) => !f.id || f.count || this.show === f.id);
    },
    multiNetwork() {
      return this.state.networks.length > 1;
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
    timeSeriesLabel,
    timeSeriesShort,
    /** historique choisi dans le menu « Plus » : retenu pour les prochains démarrages et appliqué à la sélection */
    setBulkTimeSeries(value) {
      this.bulkTimeSeries = value;
      this.act("timeSeries");
    },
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
    async applyIndicator(kind, enabled) {
      this.busy = true;
      await this.store.run(() => this.store.monitorAction("indicator", this.selected, { kind, enabled }));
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
.bxa-filters { display: flex; flex-wrap: wrap; gap: 4px; }
.bxa-filter { font: inherit; font-size: 12px; padding: 3px 10px; border-radius: 14px; border: 1px solid var(--bxa-line); background: none; color: var(--bxa-muted); cursor: pointer; white-space: nowrap; }
.bxa-filter b { color: #fff; font-weight: 600; }
.bxa-filter.ok b { color: var(--bxa-ok); }
.bxa-filter.warn b { color: var(--bxa-warn); }
.bxa-filter.crit b { color: var(--bxa-crit); }
.bxa-filter:hover { background: var(--bxa-hover); }
.bxa-filter.on { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.16); color: #fff; }
.bxa-monitor td { padding-top: 3px; padding-bottom: 3px; }
.bxa-monitor .bxa-check-col { width: 30px; }
.bxa-icon-gap { display: inline-block; width: 32px; margin: 0 6px; vertical-align: middle; }
.bxa-monitor small { margin-left: 2px; }
.bxa-chip { font: inherit; font-size: 11px; line-height: 18px; padding: 0 8px; margin-right: 4px; border-radius: 9px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.25); background: transparent; color: inherit; opacity: 0.7; }
.bxa-chip.on { background: var(--md-theme-default-accent, #448aff); border-color: transparent; color: #fff; opacity: 1; }
.bxa-chip:disabled { cursor: not-allowed; opacity: 0.35; }
.bxa-chip:focus-visible { outline: 2px solid var(--md-theme-default-accent, #448aff); outline-offset: 1px; }
</style>
