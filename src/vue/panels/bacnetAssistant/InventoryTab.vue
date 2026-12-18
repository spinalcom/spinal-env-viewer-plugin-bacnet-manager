<template>
  <div class="bxa-tab bxa-inventory">
    <!-- automates -->
    <aside class="bxa-card bxa-devlist">
      <input class="bxa-input" type="search" v-model="deviceFilter" placeholder="Automate (nom, ID, IP)…" />
      <div class="bxa-batch" v-if="summary">
        <div class="bxa-progress"><div :style="{ width: (summary.total ? (100 * summary.done) / summary.total : 0) + '%' }"></div></div>
        <div class="bxa-small">
          <b>{{ summary.done }}/{{ summary.total }}</b>
          <span v-if="summary.running"> · {{ summary.running }} en cours</span>
          <span v-if="summary.queued"> · {{ summary.queued }} en file</span>
          <span v-if="summary.ok" class="bxa-ok-text"> · {{ summary.ok }} lus</span>
          <span v-if="summary.skipped" class="bxa-muted"> · {{ summary.skipped }} ignorés</span>
          <span v-if="summary.failed" class="bxa-error"> · {{ summary.failed }} en échec</span>
        </div>
        <div class="bxa-small bxa-muted" v-if="batchRunning && batchCapable">Lecture faite par l'organ : vous pouvez fermer le Studio, elle continue.</div>
        <div class="bxa-row" v-if="!batchRunning">
          <button class="bxa-link" v-if="summary.failed" @click="retryFailed">Relancer les échecs ({{ summary.failed }})</button>
          <span class="bxa-spacer"></span>
          <button class="bxa-link" @click="state.batch = null">Fermer</button>
        </div>
      </div>
      <div class="bxa-small bxa-muted" v-if="!batchCapable && state.organ.id">Organ ancienne version : un automate à la fois, toujours relu entièrement.</div>

      <div class="bxa-scroll bxa-devlist-items">
        <template v-for="n in groups">
          <div class="bxa-net" :key="'n' + n.id">
            <span>{{ n.name }}</span>
            <button v-if="unloadedIn(n).length" class="bxa-tag warn bxa-tag-btn" :disabled="!batchCapable && busyAll" :title="unloadedIn(n).length + ' automate(s) dont les objets n\'ont jamais été lus : cliquer pour les lire'" @click="readMany(unloadedIn(n), 'force')">{{ unloadedIn(n).length }} non chargé(s)</button>
            <button class="bxa-link" :disabled="!batchCapable && busyAll" :title="'Récupérer les variables des automates de ce réseau (' + READ_MODES[readMode] + ')'" @click="readMany(n.devices)">tout lire</button>
          </div>
          <button v-for="d in n.devices" :key="d.id" class="bxa-dev" :class="{ active: d.id === state.currentDevice }" @click="state.currentDevice = d.id">
            <span class="bxa-dev-name">{{ d.name || "(sans nom)" }}</span>
            <small>#{{ d.deviceId }} · {{ d.address }}</small>
            <span class="bxa-dev-state">
              <span v-if="read(d.id) && (read(d.id).running || read(d.id).queued)" class="bxa-tag info" :title="read(d.id).label">{{ read(d.id).running ? pct(read(d.id)) : "file" }}</span>
              <span v-else-if="read(d.id) && read(d.id).ok === false" class="bxa-tag crit" :title="read(d.id).label">échec</span>
              <span v-else-if="read(d.id) && read(d.id).skipped && !state.points[d.id]" class="bxa-tag" :title="read(d.id).label">=</span>
              <span v-else-if="store.isUnloaded(d.id)" class="bxa-tag warn" title="Objets jamais lus : « Récupérer les variables »">non chargé</span>
              <span v-else-if="state.points[d.id]" class="bxa-tag ok">{{ state.points[d.id].length }}</span>
              <span v-else-if="state.pointCounts[d.id]" class="bxa-tag" :title="state.pointCounts[d.id] + ' objet(s) dans le graphe'">{{ state.pointCounts[d.id] }}</span>
            </span>
          </button>
        </template>
        <div class="bxa-empty" v-if="!state.devices.length">Aucun automate dans le graphe.<br />Lancez une découverte.</div>
      </div>
    </aside>

    <!-- points -->
    <section class="bxa-points" v-if="device">
      <div class="bxa-devhead">
        <div>
          <b>{{ device.name || "(sans nom)" }}</b>
          <span class="bxa-muted"> #{{ device.deviceId }} · {{ device.address }}<span v-if="device.sadr"> · MS/TP {{ device.sadr.net }}:{{ (device.sadr.adr || []).join(".") }}</span> · {{ device.networkName }}</span>
          <div class="bxa-small bxa-muted" v-if="device.description">{{ device.description }}</div>
        </div>
        <span class="bxa-spacer"></span>
        <md-field class="bxa-types md-dense" :class="{ 'md-invalid': !types.length }" title="Types d'objets BACnet récupérés sur l'automate">
          <label>Types à récupérer</label>
          <md-select v-model="types" multiple md-dense md-class="bxa-types-menu">
            <md-option v-for="t in SENSOR_TYPES" :key="t" :value="t" :title="typeOf(t).label">{{ typeOf(t).short }}</md-option>
          </md-select>
          <span class="md-error">Choisissez au moins un type</span>
        </md-field>
        <md-button class="md-dense" :disabled="reading || !points.length" :title="points.length ? 'Profil de supervision : points supervisés et fréquences, création et liaison' : 'Lisez d\'abord les objets de l\'automate'" @click="state.profileFor = device.id">
          <md-icon>playlist_add_check</md-icon> Profil
        </md-button>
        <md-button class="md-raised md-primary md-dense" :disabled="reading || !types.length" title="Relecture complète de cet automate" @click="readMany([device], 'force')">
          <md-icon>sync</md-icon> {{ reading ? "Récupération…" : "Récupérer les variables" }}
        </md-button>
      </div>

      <div class="bxa-progress" v-if="reading">
        <div v-if="curRead.progress >= 0" :style="{ width: curRead.progress + '%' }"></div>
        <div v-else class="bxa-indeterminate"></div>
      </div>
      <div class="bxa-small bxa-muted" v-if="reading">L'organ {{ curRead.label }}…</div>
      <div class="bxa-small bxa-error" v-else-if="curRead.ok === false">Dernière lecture en échec : {{ curRead.label }}</div>
      <div class="bxa-small bxa-muted" v-else-if="curRead.skipped">Dernière lecture : {{ curRead.label }} — « Récupérer les variables » force la relecture.</div>

      <div class="bxa-toolbar" v-if="points.length">
        <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (nom, objet, groupe)…" />
        <select class="bxa-inline" v-model="kind">
          <option value="">Tous types</option>
          <option value="analog">Analogiques</option>
          <option value="binary">Binaires</option>
          <option value="multistate">Multi-états</option>
          <option value="cmd">Commandables</option>
          <option value="empty">Sans valeur</option>
        </select>
        <select class="bxa-inline" v-if="sup.profile" :disabled="supBusy || !filtered.length" title="Fréquence de supervision des points affichés (filtre)" @change="setSupervision(filtered, $event.target.value); $event.target.value = ''">
          <option value="">Supervision des {{ filtered.length }} point(s) affichés…</option>
          <option v-for="o in supOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
        <md-button class="md-dense" :disabled="!points.length" @click="exportCsv"><md-icon>file_download</md-icon> CSV</md-button>
      </div>
      <div class="bxa-small bxa-muted" v-if="points.length && !sup.loading && !sup.profile">
        Aucun profil de supervision : <button class="bxa-link" @click="state.profileFor = device.id">créer le profil</button> en choisissant les points à superviser et leur fréquence.
      </div>
      <div class="bxa-small bxa-warn-text" v-else-if="sup.profile && sup.profile.shared > 1">
        Profil « {{ sup.profile.name }} » partagé par {{ sup.profile.shared }} automates : un réglage de fréquence s'applique à tous.
      </div>

      <!-- automate non chargé : ses objets n'ont jamais été lus -->
      <!-- chargement des points de l'automate affiché -->
      <div class="bxa-card bxa-loading" v-if="loadingPoints">
        <md-progress-spinner md-mode="indeterminate" :md-diameter="28" :md-stroke="3" />
        <div class="bxa-loading-text">
          <b>Chargement des points de « {{ device.name || "(sans nom)" }} »…</b>
          <div class="bxa-progress" v-if="loadProgress.total"><div :style="{ width: (100 * loadProgress.done) / loadProgress.total + '%' }"></div></div>
          <span class="bxa-small bxa-muted" v-if="loadProgress.total">{{ loadProgress.done }} / {{ loadProgress.total }} points</span>
        </div>
      </div>

      <div class="bxa-card bxa-unloaded" v-if="!loadingPoints && !points.length">
        <md-icon class="bxa-unloaded-icon">{{ reading ? "hourglass_empty" : "cloud_off" }}</md-icon>
        <div>
          <b>« {{ device.name || "(sans nom)" }} » n'est pas encore chargé</b>
          <p class="bxa-small bxa-muted" v-if="reading">Lecture en cours par l'organ : {{ curRead.label }}…</p>
          <p class="bxa-small bxa-muted" v-else-if="curRead.ok === false">La dernière lecture a échoué : {{ curRead.label }}. Vérifiez que l'automate répond (adresse, réseau MS/TP), puis relancez.</p>
          <p class="bxa-small bxa-muted" v-else>Ses objets BACnet n'ont pas encore été lus : aucun point, aucune valeur ni supervision possible. « Récupérer les variables » demande à l'organ de les lire sur l'automate et de les créer dans le graphe.</p>
          <md-button class="md-raised md-primary md-dense" :disabled="reading || !types.length" @click="readMany([device], 'force')">
            <md-icon>sync</md-icon> {{ reading ? "Récupération…" : "Récupérer les variables" }}
          </md-button>
        </div>
      </div>

      <div class="bxa-table-wrap bxa-vtable" ref="scroller" v-show="!loadingPoints && points.length" @scroll="onScroll">
        <table class="bxa-table">
          <colgroup>
            <col style="width: 96px" /><col /><col style="width: 110px" /><col style="width: 130px" />
            <col v-if="sup.profile" style="width: 170px" /><col style="width: 34px" />
          </colgroup>
          <thead>
            <tr><th>Objet</th><th>Nom</th><th>Groupe</th><th class="num">Valeur</th><th v-if="sup.profile" :title="'Fréquence de lecture par l\'organ (profil « ' + sup.profile.name + ' »)'">Supervision</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-if="view.start" class="bxa-spacer" :style="{ height: view.start * ROW_H + 'px' }"><td :colspan="sup.profile ? 6 : 5"></td></tr>
            <PointRow
              v-for="p in view.rows"
              :key="p.id"
              :point="p"
              :live="state.live[p.id] || null"
              :show-sup="!!sup.profile"
              :sup="supOf(p) || null"
              :auto="supFamilies"
              :options="supOptions"
              :family-label="familyLabel(p)"
              :pending="!!supPending[store.pointKey(p)]"
              @open="open"
              @chart="(point) => store.openChart(point.id)"
              @set="(point, value) => setSupervision([point], value)"
            />
            <tr v-if="view.after" class="bxa-spacer" :style="{ height: view.after * ROW_H + 'px' }"><td :colspan="sup.profile ? 6 : 5"></td></tr>
          </tbody>
        </table>
      </div>
      <div class="bxa-small bxa-muted" v-if="points.length">{{ filtered.length }} / {{ points.length }} point(s) — valeurs mises à jour en temps réel depuis le Hub.</div>
    </section>
    <section class="bxa-points bxa-empty" v-else>Sélectionnez un automate.</section>

  </div>
</template>

<script>
import { objectType, SENSOR_TYPES, READ_MODES, downloadCsv } from "./store";
import PointRow from "./PointRow.vue";
import { PROFILE_INTERVALS, PROFILE_OBJECT_TYPES, intervalKey, intervalLabel, usesFamilies } from "./profilePlan";

const ROW_H = 34; // hauteur fixe d'une ligne (px) : seules les lignes visibles sont dessinées
const OVERSCAN = 10; // lignes dessinées en plus au-dessus et au-dessous de la zone visible

export default {
  name: "InventoryTab",
  components: { PointRow },
  props: { store: { type: Object, required: true } },
  data() {
    this.SENSOR_TYPES = SENSOR_TYPES;
    this.READ_MODES = READ_MODES;
    this.ROW_H = ROW_H;
    return { state: this.store.state, deviceFilter: "", filter: "", kind: "", types: [...SENSOR_TYPES], readMode: "changed", supBusy: false, supPending: {}, scrollTop: 0, viewHeight: 600 };
  },
  computed: {
    loadProgress() {
      return this.state.pointsLoading[this.state.currentDevice] || null;
    },
    loadingPoints() {
      return !!this.loadProgress && !this.points.length;
    },
    groups() {
      const f = this.deviceFilter.toLowerCase();
      return this.state.networks
        .map((n) => ({
          id: n.id,
          name: n.name,
          devices: this.state.devices.filter((d) => d.networkId === n.id && (!f || [d.name, d.deviceId, d.address].join(" ").toLowerCase().includes(f))),
        }))
        .filter((n) => n.devices.length);
    },
    device() {
      return this.store.device(this.state.currentDevice);
    },
    points() {
      return this.state.points[this.state.currentDevice] || [];
    },
    curRead() {
      return this.state.reads[this.state.currentDevice] || {};
    },
    reading() {
      return !!(this.curRead.running || this.curRead.queued);
    },
    busyAll() {
      return Object.values(this.state.reads).some((r) => r.running || r.queued);
    },
    sup() {
      return this.state.supervision[this.state.currentDevice] || { loading: true, profile: null, points: {} };
    },
    /** options de fréquence : « famille » (profil automatique), non supervisé, COV, intervalles */
    supOptions() {
      const options = PROFILE_INTERVALS.map((i) => ({ value: intervalKey(i.value), label: i.label }));
      return this.supFamilies ? [{ value: "family", label: "Famille" }, ...options] : options;
    },
    /** le profil lié a des fréquences par famille (profil créé par l'organ) ; pas un profil créé dans l'éditeur */
    supFamilies() {
      return usesFamilies(this.sup.profile);
    },
    /** libellé « Famille · 1 min » de chaque famille du profil lié */
    familyLabels() {
      const intervals = (this.sup.profile && this.sup.profile.intervals) || {};
      const labels = {};
      for (const [category, value] of Object.entries(intervals)) labels[category] = "Famille · " + intervalLabel(value);
      return labels;
    },
    /** lignes visibles (et une marge) ; espaces vides au-dessus et au-dessous pour garder la hauteur de défilement */
    view() {
      const total = this.filtered.length;
      const first = Math.max(0, Math.floor(this.scrollTop / ROW_H) - OVERSCAN);
      const last = Math.min(total, Math.ceil((this.scrollTop + this.viewHeight) / ROW_H) + OVERSCAN);
      return { start: first, after: Math.max(0, total - last), rows: this.filtered.slice(first, last) };
    },
    batchCapable() {
      return this.store.supportsBatchRead();
    },
    summary() {
      return this.store.batchSummary();
    },
    batchRunning() {
      return !!this.summary && this.summary.running + this.summary.queued > 0;
    },
    filtered() {
      const f = this.filter.toLowerCase();
      const k = this.kind;
      return this.points.filter((p) => {
        const t = objectType(p.typeId);
        if (f && ![t.short + p.instance, p.name, p.group, p.description].join(" ").toLowerCase().includes(f)) return false;
        if (!k) return true;
        if (k === "cmd") return !!t.cmd;
        if (k === "empty") return p.value === "" || p.value === null || p.value === undefined;
        return t.kind === k;
      });
    },
  },
  mounted() {
    window.addEventListener("resize", this.measure);
    this.$nextTick(this.measure);
  },
  beforeDestroy() {
    window.removeEventListener("resize", this.measure);
  },
  watch: {
    // nouvel automate ou nouveau filtre : on repart des premières lignes, le reste suit sans bloquer les clics
    filter() {
      this.scrollToTop();
    },
    kind() {
      this.scrollToTop();
    },
    points(list) {
      if (list.length) this.$nextTick(this.measure);
    },
    "state.currentDevice": {
      immediate: true,
      async handler(id) {
        this.scrollToTop();
        if (!id) return;
        if (!this.state.supervision[id]) this.store.loadPointSupervision(id);
        if (this.state.points[id]) return this.store.watchDevice(id);
        await this.store.run(() => this.store.loadPoints(id));
      },
    },
  },
  methods: {
    typeOf: objectType,
    read(id) {
      return this.state.reads[id];
    },
    pct(r) {
      return r.progress >= 0 ? Math.round(r.progress) + " %" : "…";
    },
    measure() {
      const el = this.$refs.scroller;
      if (el && el.clientHeight) this.viewHeight = el.clientHeight;
    },
    onScroll() {
      if (this.scrollFrame) return;
      this.scrollFrame = requestAnimationFrame(() => {
        this.scrollFrame = null;
        const el = this.$refs.scroller;
        if (el) this.scrollTop = el.scrollTop;
      });
    },
    scrollToTop() {
      const el = this.$refs.scroller;
      if (el) el.scrollTop = 0;
      this.scrollTop = 0;
    },
    unloadedIn(n) {
      return n.devices.filter((d) => this.store.isUnloaded(d.id));
    },
    supOf(p) {
      return this.sup.points[this.store.pointKey(p)];
    },
    familyLabel(p) {
      const def = PROFILE_OBJECT_TYPES[p.typeId];
      return (def && this.familyLabels[def.category]) || "Famille · —";
    },
    /** réglage affiché tout de suite ; seuls les points en cours d'écriture sont bloqués */
    async setSupervision(points, value) {
      if (!value || !points.length) return;
      const keys = points.map((p) => this.store.pointKey(p));
      const bulk = points.length > 1;
      if (bulk) this.supBusy = true;
      keys.forEach((k) => this.$set(this.supPending, k, true));
      try {
        await this.store.setPointSupervision(this.state.currentDevice, points.map((p) => p.id), value);
      } catch (e) {
        this.store.notify("Réglage impossible : " + (e.message || e), true);
      } finally {
        keys.forEach((k) => this.$delete(this.supPending, k));
        if (bulk) this.supBusy = false;
      }
    },
    readMany(devices, mode = this.readMode) {
      // les automates déjà en file ou en cours ne sont pas redemandés
      const ids = devices.map((d) => d.id).filter((id) => !(this.state.reads[id] && (this.state.reads[id].running || this.state.reads[id].queued)));
      if (ids.length) this.store.readObjects(ids, this.types, { mode });
    },
    retryFailed() {
      this.store.readObjects(this.summary.failedIds, this.types, { mode: "force" });
    },
    open(p) {
      this.state.drawer = p.id;
    },
    exportCsv() {
      const d = this.device;
      const rows = [["Réseau", "Automate", "Device ID", "Adresse", "Objet", "Type", "Instance", "Nom", "Description", "Groupe", "Valeur", "Unité"]];
      for (const p of this.points) {
        const t = objectType(p.typeId);
        rows.push([d.networkName, d.name, d.deviceId, d.address, t.short + p.instance, t.label, p.instance, p.name, p.description, p.group, p.value, p.unit]);
      }
      downloadCsv(`points_${d.deviceId}_${(d.name || "automate").replace(/[^\w-]+/g, "_")}.csv`, rows);
    },
  },
};
</script>

<style>
.bxa-tab.bxa-inventory { flex-direction: row; }
.bxa-card.bxa-devlist { width: 270px; flex: 0 0 auto; display: flex; flex-direction: column; gap: 8px; padding: 8px; min-height: 0; }
.bxa-devlist-items { flex: 1; }
.bxa-net { display: flex; justify-content: space-between; align-items: center; margin: 8px 2px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bxa-muted); }
.bxa-net .bxa-link { text-transform: none; letter-spacing: 0; font-size: 11px; }
.bxa-dev {
  display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto auto; width: 100%; text-align: left;
  background: none; border: 0; border-radius: 4px; padding: 5px 6px; color: inherit; font: inherit; cursor: pointer;
}
.bxa-dev:hover { background: var(--bxa-hover); }
.bxa-dev.active { background: rgba(68, 138, 255, 0.16); }
.bxa-dev-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bxa-dev small { grid-column: 1; color: var(--bxa-muted); font-size: 11px; }
.bxa-dev-state { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.bxa-points { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.bxa-devhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 0 0 auto; }
.bxa-devhead .md-button { margin: 0; }
.bxa-types-menu .md-list-item-text, .bxa-types-menu .md-selected .md-list-item-text { color: rgba(255, 255, 255, 0.87) !important; font-weight: 500; }
.bxa-types { width: 190px; margin: 0 8px 0 0; min-height: 0; padding-top: 14px; }
.bxa-types .md-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bxa-clickable { cursor: pointer; }
.bxa-tag-btn { background: none; cursor: pointer; font: inherit; font-size: 10px; margin-left: auto; margin-right: 6px; }
.bxa-tag-btn:disabled { cursor: default; opacity: 0.6; }
.bxa-vtable { contain: strict; }
.bxa-vtable .bxa-table { table-layout: fixed; }
.bxa-vtable tr.bxa-prow-main, .bxa-vtable tr.bxa-prow-main td { height: 34px; }
.bxa-vtable tr.bxa-prow-main td { padding-top: 0; padding-bottom: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bxa-vtable tr.bxa-spacer td { padding: 0; border: 0; }
.bxa-loading { display: flex; align-items: center; gap: 14px; padding: 16px; }
.bxa-loading-text { flex: 1; display: flex; flex-direction: column; gap: 6px; }
.bxa-unloaded { display: flex; gap: 12px; align-items: flex-start; border-color: var(--bxa-warn, #f0a020); }
.bxa-unloaded p { margin: 4px 0 8px; max-width: 560px; }
.bxa-unloaded .md-button { margin: 0; }
.bxa-unloaded-icon { color: var(--bxa-warn, #f0a020) !important; font-size: 28px !important; }
.bxa-sup.pending { opacity: 0.6; }
.bxa-sup { font-size: 12px; padding: 1px 2px; max-width: 150px; }
.bxa-sup.off { color: var(--bxa-muted); }
.bxa-sup.cov { color: var(--bxa-info); }
.bxa-batch { display: flex; flex-direction: column; gap: 4px; padding: 6px; margin-bottom: 6px; border: 1px solid var(--bxa-line); border-radius: 6px; }
.bxa-batch .bxa-row { gap: 6px; }
.bxa-ok-text { color: var(--bxa-ok); }
.bxa-chev { color: var(--bxa-muted) !important; font-size: 18px !important; }
.bxa-chart-btn { border: 0; background: none; padding: 0 2px; cursor: pointer; vertical-align: middle; opacity: 0.55; }
.bxa-chart-btn:hover { opacity: 1; }
.bxa-chart-btn .md-icon { color: var(--bxa-accent) !important; font-size: 18px !important; }
</style>
