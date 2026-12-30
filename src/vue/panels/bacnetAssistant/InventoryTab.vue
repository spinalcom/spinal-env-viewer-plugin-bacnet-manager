<template>
  <div class="bxa-tab bxa-inventory">
    <!-- automates -->
    <aside class="bxa-card bxa-devlist">
      <search-box v-model="deviceFilter" placeholder="Automate (nom, ID, IP)…" />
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
            <button class="bxa-net-toggle" :aria-expanded="String(!folded(n))" :title="(folded(n) ? 'Déplier' : 'Replier') + ' les automates de « ' + n.name + ' »'" @click="store.toggleNetwork(n.id)">
              <md-icon>{{ folded(n) ? "chevron_right" : "expand_more" }}</md-icon>
              <span class="bxa-net-name">{{ n.name }}</span>
              <span class="bxa-badge">{{ n.devices.length }}</span>
            </button>
            <bxa-menu class="bxa-net-menu" :title="'Lire les automates de « ' + n.name + ' »'">
              <div class="bxa-menu-head">{{ n.name }}</div>
              <button type="button" :disabled="!batchCapable && busyAll" :title="'Récupérer les variables des automates de ce réseau (' + READ_MODES[readMode] + ')'" @click="readMany(n.devices)"><i class="md-icon md-icon-font">sync</i> Tout lire ({{ n.devices.length }})</button>
              <button type="button" :disabled="!unloadedIn(n).length || (!batchCapable && busyAll)" title="Automates dont les objets n'ont jamais été lus" @click="readMany(unloadedIn(n), 'force')"><i class="md-icon md-icon-font">cloud_download</i> Lire les non chargés ({{ unloadedIn(n).length }})</button>
            </bxa-menu>
          </div>
          <button v-for="d in folded(n) ? [] : n.devices" :key="d.id" class="bxa-dev" :class="{ active: d.id === state.currentDevice }" @click="state.currentDevice = d.id">
            <span class="bxa-dev-name"><i class="bxa-dot" :class="supDot(d.id)" :title="supDotTitle(d.id)"></i>{{ d.name || "(sans nom)" }}</span>
            <small>#{{ d.deviceId }} · {{ d.address }}</small>
            <span class="bxa-dev-state">
              <span v-if="read(d.id) && (read(d.id).running || read(d.id).queued)" class="bxa-tag info" :title="read(d.id).label">{{ read(d.id).running ? pct(read(d.id)) : "file" }}</span>
              <span v-else-if="read(d.id) && read(d.id).ok === false" class="bxa-tag crit" :title="read(d.id).label">échec</span>
              <span v-else-if="read(d.id) && read(d.id).skipped && !state.pointsLoaded[d.id]" class="bxa-tag" :title="read(d.id).label">=</span>
              <span v-else-if="store.isUnloaded(d.id)" class="bxa-tag warn" title="Objets jamais lus : « Récupérer les variables »">non chargé</span>
              <span v-else-if="missingOf(d)" class="bxa-tag warn" :title="missingTitle(missingOf(d))">{{ state.pointCounts[d.id] || "…" }} · −{{ missingOf(d).total }}</span>
              <span v-else-if="state.pointsLoaded[d.id]" class="bxa-tag ok">{{ state.pointCounts[d.id] }}</span>
              <span v-else-if="state.pointCounts[d.id]" class="bxa-tag" :title="state.pointCounts[d.id] + ' objet(s) dans le graphe'">{{ state.pointCounts[d.id] }}</span>
            </span>
          </button>
        </template>
        <div class="bxa-empty" v-if="!state.devices.length">{{ state.scope ? `Aucun automate dans « ${state.scope.name} ».` : "Aucun automate dans le graphe." }}<br />Lancez une découverte.</div>
      </div>
    </aside>

    <!-- points -->
    <section class="bxa-points" v-if="device">
      <div class="bxa-devhead">
        <div class="bxa-devtitle" :title="device.description || ''">
          <b>{{ device.name || "(sans nom)" }}</b>
          <span class="bxa-muted"> #{{ device.deviceId }} · {{ device.address }}<span v-if="device.sadr"> · MS/TP {{ device.sadr.net }}:{{ (device.sadr.adr || []).join(".") }}</span></span>
        </div>
        <span class="bxa-spacer"></span>
        <!-- supervision de l'automate : état, démarrer / arrêter, réglages dans le menu ⋯ -->
        <div class="bxa-supbar">
          <template v-if="mon">
            <span class="bxa-pill" v-if="mon.profile || mon.busy" :class="mon.busy ? 'pending' : mon.monitored ? 'ok' : ''" :title="monTitle">{{ mon.busy ? "…" : mon.monitored ? "Supervisé" : "Arrêté" }}</span>
            <template v-if="mon.profile">
              <md-button v-if="mon.monitored" class="md-icon-button md-dense" title="Arrêter la supervision" :disabled="mon.busy" @click="monitor('stop')"><md-icon>stop</md-icon></md-button>
              <md-button v-else class="md-icon-button md-dense" :title="`Démarrer la supervision — historique « ${timeSeriesLabel(shownTimeSeries)} »`" :disabled="mon.busy" @click="monitor('start', shownTimeSeries)"><md-icon>play_arrow</md-icon></md-button>
              <bxa-menu :disabled="mon.busy" title="Historique, indicateurs, redémarrage">
                <div class="bxa-menu-head">Historique</div>
                <button v-for="o in TIME_SERIES" :key="o.value" type="button" :class="{ on: shownTimeSeries === o.value }" @click="setTimeSeries(o.value)">{{ o.label }}</button>
                <hr />
                <template v-if="store.supportsDeadband() && shownTimeSeries === 'onChange'">
                  <div class="bxa-menu-head" :title="DEADBAND_HELP">Seuil de variation</div>
                  <button v-for="o in deadbands" :key="'db' + o.value" type="button" :class="{ on: (mon.deadband || '') === o.value }" :disabled="!mon.hasListener" :title="mon.hasListener ? DEADBAND_HELP : 'Démarrez d\'abord la supervision de cet automate'" @click="monitor('deadband', o.value)">{{ o.label }}</button>
                  <hr />
                </template>
                <div class="bxa-menu-head">Indicateurs</div>
                <button
                  v-for="k in INDICATORS"
                  :key="k.kind"
                  type="button"
                  :class="{ on: (mon.indicators || {})[k.kind] }"
                  :disabled="!mon.hasListener"
                  :title="mon.hasListener ? k.help : 'Démarrez d\'abord la supervision de cet automate'"
                  @click="monitor('indicator', { kind: k.kind, enabled: !(mon.indicators || {})[k.kind] })"
                >{{ k.label }}</button>
                <template v-if="mon.monitored">
                  <hr />
                  <button type="button" @click="monitor('restart')"><i class="md-icon md-icon-font">replay</i> Redémarrer la supervision</button>
                </template>
              </bxa-menu>
            </template>
            <button v-else-if="!mon.busy" class="bxa-tag warn bxa-tag-btn" type="button" title="Aucun profil : choisir les points à superviser et leur fréquence" @click="pane = 'profile'">aucun profil · créer</button>
          </template>
          <span v-else class="bxa-small bxa-muted">…</span>
        </div>
        <span class="bxa-split">
          <md-button class="md-primary md-dense" :disabled="reading || !types.length" :title="'Relecture complète de cet automate (Récupérer les variables) — types : ' + typesLabel" @click="readMany([device], 'force')">
            <md-icon>sync</md-icon> {{ reading ? "Lecture…" : "Relire" }}
          </md-button>
          <bxa-menu keep-open btn-class="bxa-split-more" :title="'Types d\'objets à récupérer : ' + typesLabel">
            <template #trigger><i class="md-icon md-icon-font md-theme-default">arrow_drop_down</i></template>
            <div class="bxa-menu-head">Types à récupérer</div>
            <label v-for="t in SENSOR_TYPES" :key="t" :title="typeOf(t).label"><input type="checkbox" :value="t" v-model="types" /> {{ typeOf(t).short }} <span class="bxa-muted">{{ typeOf(t).label }}</span></label>
            <hr />
            <button type="button" @click="types = [...SENSOR_TYPES]">Tous les types</button>
          </bxa-menu>
        </span>
      </div>
      <div class="bxa-small bxa-error" v-if="!types.length">Aucun type d'objet à récupérer : choisissez-en au moins un (menu ▾ à côté de « Relire »).</div>

      <nav class="bxa-subtabs">
        <button type="button" :class="{ active: pane === 'points' }" @click="pane = 'points'">Points <span class="bxa-badge" v-if="points.length">{{ points.length }}</span></button>
        <button type="button" :class="{ active: pane === 'profile' }" :title="profileTabTitle" @click="pane = 'profile'">Profil<span class="bxa-muted" v-if="sup.profile && sup.profile.shared > 1"> (partagé)</span></button>
      </nav>

      <profile-drawer v-if="pane === 'profile'" inline :store="store" :device-id="device.id" @close="pane = 'points'" />

      <template v-if="pane === 'points'">
      <div class="bxa-progress" v-if="reading" :title="'L\'organ ' + (curRead.label || 'lit l\'automate') + '…'">
        <div v-if="curRead.progress >= 0" :style="{ width: curRead.progress + '%' }"></div>
        <div v-else class="bxa-indeterminate"></div>
      </div>
      <div class="bxa-small bxa-error" v-if="!reading && curRead.ok === false && points.length">Dernière lecture en échec : {{ curRead.label }}</div>
      <details class="bxa-missing" v-if="missing && !reading">
        <summary><md-icon>warning</md-icon> {{ missingTitle(missing) }}</summary>
        <p class="bxa-small bxa-muted">L'automate annonce ces objets, mais ils sont absents du graphe. « Relire » fait un nouvel essai. Constat du {{ new Date(missing.at).toLocaleString("fr-FR") }}.</p>
        <ul>
          <li v-for="m in missing.items" :key="m.key"><b :title="m.typeLabel">{{ m.object }}</b> : {{ m.reason }}</li>
          <li v-if="missing.total > missing.items.length" class="bxa-muted">… et {{ missing.total - missing.items.length }} autres</li>
        </ul>
      </details>

      <div class="bxa-toolbar" v-if="points.length">
        <search-box v-model="filter" placeholder="Filtrer (nom, objet, groupe)…" />
        <select class="bxa-inline" v-model="kind">
          <option value="">Tous types</option>
          <option value="analog">Analogiques</option>
          <option value="binary">Binaires</option>
          <option value="multistate">Multi-états</option>
          <option value="cmd">Commandables</option>
          <option value="empty">Sans valeur</option>
          <option value="anomaly" v-if="statusRead.at">En anomalie ({{ anomalyCount }})</option>
        </select>
        <md-button v-if="store.supportsPointStatus()" class="md-dense" :disabled="statusRead.running" :title="statusTitle" @click="store.readDeviceStatus(device.id)">
          <md-icon>fact_check</md-icon> {{ statusRead.running ? `${statusRead.done} / ${statusRead.total}` : "État" }}
        </md-button>
        <md-button class="md-icon-button md-dense" title="Exporter les points en CSV" @click="exportCsv"><md-icon>file_download</md-icon></md-button>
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

      <point-table
        v-show="!loadingPoints && points.length"
        :store="store"
        :points="filtered"
        :live="state.live"
        :status="state.status"
        :sup="sup"
        :families="supFamilies"
        :options="supOptions"
        :family-labels="familyLabels"
        :pending="supPending"
        :reset-key="state.currentDevice + '|' + filter.regex + filter.text + '|' + kind"
        @open="open"
        @set="setSupervision"
      />
      <div class="bxa-small bxa-muted" v-if="points.length && filtered.length !== points.length">{{ filtered.length }} / {{ points.length }} points affichés</div>
      </template>
    </section>
    <section class="bxa-points bxa-empty" v-else>Sélectionnez un automate.</section>

  </div>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { objectType, SENSOR_TYPES, READ_MODES, downloadCsv } from "./store";
import PointTable from "./PointTable.vue";
import BxaMenu from "./BxaMenu.vue";
import ProfileDrawer from "./ProfileDrawer.vue";
import { anomaliesOf } from "./pointStatus";
import { parseMissing, missingTitle } from "./missingPoints";
import { TIME_SERIES, INDICATORS, DEADBANDS, DEADBAND_HELP, savedTimeSeries, saveTimeSeries, timeSeriesLabel, timeSeriesShort } from "./prefs";
import { PROFILE_INTERVALS, intervalKey, intervalLabel, usesFamilies } from "./profilePlan";

export default {
  name: "InventoryTab",
  components: { SearchBox, PointTable, BxaMenu, ProfileDrawer },
  props: { store: { type: Object, required: true } },
  data() {
    this.SENSOR_TYPES = SENSOR_TYPES;
    this.READ_MODES = READ_MODES;
    this.TIME_SERIES = TIME_SERIES;
    this.INDICATORS = INDICATORS;
    this.DEADBAND_HELP = DEADBAND_HELP;
    return { pane: "points", startTimeSeries: savedTimeSeries(), state: this.store.state, deviceFilter: newSearch(), filter: newSearch(), kind: "", types: [...SENSOR_TYPES], readMode: "changed", supBusy: false, supPending: {} };
  },
  computed: {
    loadProgress() {
      return this.state.pointsLoading[this.state.currentDevice] || null;
    },
    loadingPoints() {
      return !!this.loadProgress && !this.points.length;
    },
    groups() {
      const match = matcher(this.deviceFilter);
      return this.state.networks
        .map((n) => ({
          id: n.id,
          name: n.name,
          devices: this.state.devices.filter((d) => d.networkId === n.id && match(d.name, d.deviceId, d.address)),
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
    missing() {
      return this.device ? parseMissing(this.device.missingPoints) : null;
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
    /** fréquence (« 1 min ») de chaque famille du profil lié */
    familyLabels() {
      const intervals = (this.sup.profile && this.sup.profile.intervals) || {};
      const labels = {};
      for (const [category, value] of Object.entries(intervals)) labels[category] = intervalLabel(value);
      return labels;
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
    /** état de supervision de l'automate affiché (null tant qu'il n'est pas lu) */
    mon() {
      return this.state.monitoring[this.state.currentDevice] || null;
    },
    /** historique : celui de l'automate s'il a déjà été supervisé, sinon celui qui sera appliqué au démarrage */
    shownTimeSeries() {
      return this.mon && this.mon.hasListener ? this.mon.timeSeries : this.startTimeSeries;
    },
    /** détail de la supervision au survol de l'état */
    monTitle() {
      const m = this.mon;
      if (!m || !m.profile) return "";
      const on = INDICATORS.filter((k) => (m.indicators || {})[k.kind]).map((k) => k.short);
      return `Profil « ${m.profile} » · historique ${timeSeriesShort(this.shownTimeSeries)} · indicateurs : ${on.length ? on.join(", ") : "aucun"}`;
    },
    /** seuils proposés, plus celui de l'automate s'il a une autre valeur */
    deadbands() {
      const current = (this.mon && this.mon.deadband) || "";
      return DEADBANDS.some((o) => o.value === current) ? DEADBANDS : [...DEADBANDS, { value: current, label: current.replace(".", ",") }];
    },
    statusRead() {
      return this.state.statusReads[this.state.currentDevice] || { running: false, done: 0, total: 0, at: 0 };
    },
    anomalyCount() {
      return this.points.filter((p) => anomaliesOf(this.state.status[p.id]).length).length;
    },
    statusTitle() {
      const at = this.statusRead.at;
      return "Lire sur l'automate l'état des points : en alarme, en défaut, forcé localement, hors service" + (at ? `\nDernière lecture : ${new Date(at).toLocaleTimeString("fr-FR")}` : "");
    },
    profileTabTitle() {
      const p = this.sup.profile;
      if (!p) return "Profil de supervision : points supervisés et fréquences";
      return p.shared > 1 ? `Profil « ${p.name} », partagé par ${p.shared} automates : un réglage s'applique à tous` : `Profil « ${p.name} » : points supervisés et fréquences`;
    },
    typesLabel() {
      if (this.types.length === SENSOR_TYPES.length) return "tous";
      return this.types.map((t) => objectType(t).short).join(", ") || "aucun";
    },
    filtered() {
      const match = matcher(this.filter);
      const k = this.kind;
      return this.points.filter((p) => {
        const t = objectType(p.typeId);
        if (!match(t.short + p.instance, p.name, p.group, p.description)) return false;
        if (!k) return true;
        if (k === "cmd") return !!t.cmd;
        if (k === "anomaly") return anomaliesOf(this.state.status[p.id]).length > 0;
        if (k === "empty") return p.value === "" || p.value === null || p.value === undefined;
        return t.kind === k;
      });
    },
  },
  created() {
    // état de supervision de tous les automates : points de couleur de la liste
    const missing = this.state.devices.filter((d) => !this.state.monitoring[d.id]).map((d) => d.id);
    if (missing.length) this.store.run(() => this.store.loadMonitoring(missing));
  },
  watch: {
    "state.currentDevice": {
      immediate: true,
      async handler(id) {
        if (!id) return;
        if (this.kind === "anomaly") this.kind = ""; // l'état du nouvel automate n'est pas encore lu
        if (!this.state.monitoring[id]) this.store.run(() => this.store.loadMonitoring([id]));
        if (!this.state.supervision[id]) this.store.loadPointSupervision(id);
        if (this.state.points[id]) return this.store.watchDevice(id);
        await this.store.run(() => this.store.loadPoints(id));
      },
    },
  },
  methods: {
    typeOf: objectType,
    timeSeriesLabel,
    timeSeriesShort,
    supDot(id) {
      const m = this.state.monitoring[id];
      if (!m) return "";
      return m.monitored ? "ok" : m.profile ? "off" : "none";
    },
    supDotTitle(id) {
      const m = this.state.monitoring[id];
      if (!m) return "";
      return m.monitored ? "Supervision en cours" : m.profile ? "Supervision arrêtée" : "Aucun profil de supervision";
    },
    monitor(action, option) {
      return this.store.run(() => this.store.monitorAction(action, [this.state.currentDevice], option));
    },
    /** historique : appliqué tout de suite si l'automate a déjà été supervisé, et retenu pour les prochains démarrages */
    setTimeSeries(value) {
      this.startTimeSeries = value;
      saveTimeSeries(value);
      if (this.mon && this.mon.hasListener) this.monitor("timeSeries", value);
    },
    missingTitle,
    missingOf(d) {
      return parseMissing(d.missingPoints);
    },
    read(id) {
      return this.state.reads[id];
    },
    pct(r) {
      return r.progress >= 0 ? Math.round(r.progress) + " %" : "…";
    },
    /** une recherche en cours montre toujours les automates trouvés, même dans un réseau replié */
    folded(n) {
      return !this.deviceFilter.text && !!this.state.collapsed[n.id];
    },
    unloadedIn(n) {
      return n.devices.filter((d) => this.store.isUnloaded(d.id));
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
.bxa-missing { font-size: 12px; border-left: 3px solid #e0a030; padding: 4px 10px; margin: 4px 0; }
.bxa-missing summary { cursor: pointer; }
.bxa-missing summary .md-icon { font-size: 16px !important; width: 16px; min-width: 16px; height: 16px; color: #e0a030; }
.bxa-missing p { margin: 4px 0; }
.bxa-missing ul { margin: 4px 0; padding-left: 18px; max-height: 160px; overflow: auto; }
.bxa-tab.bxa-inventory { flex-direction: row; }
.bxa-card.bxa-devlist { width: 270px; flex: 0 0 auto; display: flex; flex-direction: column; gap: 8px; padding: 8px; min-height: 0; }
.bxa-devlist-items { flex: 1; }
.bxa-net { display: flex; justify-content: space-between; align-items: center; margin: 8px 2px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bxa-muted); }
.bxa-net-toggle { display: flex; align-items: center; gap: 4px; flex: 1; min-width: 0; padding: 2px 0; background: none; border: 0; color: inherit; font: inherit; text-transform: inherit; letter-spacing: inherit; text-align: left; cursor: pointer; }
.bxa-net-toggle:hover { color: #fff; }
.bxa-net-toggle .md-icon { margin: 0; flex: 0 0 auto; font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; }
.bxa-net-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bxa-net-menu { flex: 0 0 auto; text-transform: none; letter-spacing: 0; opacity: 0; transition: opacity 0.12s; }
.bxa-net:hover .bxa-net-menu, .bxa-net:focus-within .bxa-net-menu, .bxa-net-menu .bxa-menu-btn[aria-expanded="true"] { opacity: 1; }
.bxa-net-menu .bxa-menu-btn { padding: 1px 3px; }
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
.bxa-devhead .bxa-split .bxa-split-more { background: none; color: var(--bxa-accent); border-left: 1px solid var(--bxa-line); }
.bxa-devhead .bxa-split .bxa-split-more:hover, .bxa-devhead .bxa-split .bxa-split-more[aria-expanded="true"] { background: var(--bxa-hover); }
.bxa-devtitle { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bxa-supbar { display: flex; align-items: center; gap: 2px; font-size: 12px; }
.bxa-supbar .md-button { margin: 0; }
.bxa-supbar .bxa-tag-btn { margin: 0 4px; }
.bxa-supbar .bxa-menu-btn { font-size: 12px; color: var(--bxa-muted); }
.bxa-subtabs { display: flex; gap: 2px; border-bottom: 1px solid var(--bxa-line); flex: 0 0 auto; }
.bxa-subtabs button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 6px 12px; color: var(--bxa-muted); font: inherit; cursor: pointer; display: flex; align-items: center; gap: 6px; }
.bxa-subtabs button:hover { color: #fff; }
.bxa-subtabs button.active { color: #fff; border-bottom-color: var(--bxa-accent); }
.bxa-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: middle; background: transparent; }
.bxa-dot.ok { background: var(--bxa-ok); }
.bxa-dot.off { background: var(--bxa-muted); opacity: 0.6; }
.bxa-dot.none { border: 1px solid var(--bxa-warn); }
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
/* fréquence : du texte, qui devient une liste au survol ou au clic */
.bxa .bxa-sup { font-size: 12px; padding: 1px 4px; max-width: 150px; border-color: transparent; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
.bxa .bxa-sup:hover, .bxa .bxa-sup:focus { border-color: var(--bxa-line); background: var(--bxa-input); -webkit-appearance: auto; appearance: auto; }
.bxa-sup.off { color: var(--bxa-muted); }
.bxa-sup.cov { color: var(--bxa-info); }
.bxa-batch { display: flex; flex-direction: column; gap: 4px; padding: 6px; margin-bottom: 6px; border: 1px solid var(--bxa-line); border-radius: 6px; }
.bxa-batch .bxa-row { gap: 6px; }
.bxa-ok-text { color: var(--bxa-ok); }
.bxa-chev { color: var(--bxa-muted) !important; font-size: 18px !important; }
.bxa-chart-btn { border: 0; background: none; padding: 0 2px; cursor: pointer; vertical-align: middle; opacity: 0; }
tr:hover .bxa-chart-btn, .bxa-chart-btn:focus-visible { opacity: 0.6; }
.bxa-chart-btn:hover { opacity: 1 !important; }
.bxa-cmd { font-size: 14px !important; width: 14px; min-width: 14px; height: 14px; margin: 0 0 0 4px; vertical-align: -2px; color: var(--bxa-info) !important; cursor: help; }
.bxa-chart-btn .md-icon { color: var(--bxa-accent) !important; font-size: 18px !important; }
</style>
