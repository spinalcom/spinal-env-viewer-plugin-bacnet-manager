<!--
Panneau Studio « Assistant d'intégration BACnet ».
Ouvert par le bouton contextuel (organ BACnet ou réseau BMS) ; dialogue avec l'API de
spinal-bacnet-toolkit lancé par l'organ (BACNET_TOOLKIT_PORT).
-->
<template>
  <div class="bxa">
    <!-- connexion -->
    <div class="bxa-connect" v-if="!state.connected || editing">
      <div class="bxa-connect-card">
        <md-icon class="md-size-2x">settings_ethernet</md-icon>
        <h3>Connexion à l'assistant BACnet</h3>
        <p class="bxa-muted" v-if="state.published">
          Adresse publiée par l'organ <b>{{ organName }}</b> : {{ state.published.url }}
        </p>
        <p class="bxa-muted" v-else>
          L'organ n'a pas publié d'adresse. Activez l'assistant dans l'organ
          (<code>BACNET_TOOLKIT_PORT</code>, <code>BACNET_TOOLKIT_PUBLIC_URL</code>) ou saisissez l'adresse.
        </p>
        <label class="bxa-label">URL de l'assistant
          <input class="bxa-input" v-model="form.url" placeholder="http://192.168.1.20:8787" @keyup.enter="connect" />
        </label>
        <label class="bxa-label">Jeton <span class="bxa-muted">(si BACNET_TOOLKIT_TOKEN est défini)</span>
          <input class="bxa-input" v-model="form.token" type="password" @keyup.enter="connect" />
        </label>
        <p class="bxa-error" v-if="state.error">Connexion impossible : {{ state.error }}</p>
        <div class="bxa-row">
          <md-button class="md-raised md-primary" :disabled="!form.url || connecting" @click="connect">
            {{ connecting ? "Connexion…" : "Se connecter" }}
          </md-button>
          <md-button v-if="editing && state.connected" @click="editing = false">Annuler</md-button>
        </div>
      </div>
    </div>

    <template v-else>
      <!-- en-tête -->
      <div class="bxa-head">
        <nav class="bxa-tabs">
          <button v-for="t in TABS" :key="t.id" :class="{ active: tab === t.id, done: done[t.id] }" @click="tab = t.id">
            <md-icon>{{ t.icon }}</md-icon><span>{{ t.label }}</span>
            <span class="bxa-badge" v-if="t.count && t.count()">{{ t.count() }}</span>
          </button>
        </nav>
        <span class="bxa-spacer"></span>
        <span class="bxa-live" :class="{ on: state.connected }" :title="state.config.url">
          <i></i>{{ state.status && state.status.readOnly ? "lecture seule" : "temps réel" }}
        </span>
        <md-button class="md-icon-button md-dense" title="Créer les automates dans le graphe Spinal" @click="createInSpinal">
          <md-icon>device_hub</md-icon>
        </md-button>
        <md-button class="md-icon-button md-dense" title="Ouvrir dans un onglet" @click="openInTab">
          <md-icon>open_in_new</md-icon>
        </md-button>
        <md-button class="md-icon-button md-dense" title="Connexion" @click="editing = true">
          <md-icon>settings</md-icon>
        </md-button>
      </div>

      <div class="bxa-body">
        <discover-tab v-show="tab === 'discover'" :store="store" @open-points="openPoints"></discover-tab>
        <points-tab v-if="tab === 'points'" :store="store"></points-tab>
        <monitor-tab v-if="tab === 'monitor'" :store="store"></monitor-tab>
        <tools-tab v-if="tab === 'tools'" :store="store"></tools-tab>
        <report-tab v-if="tab === 'report'" :store="store"></report-tab>
        <network-tab v-if="tab === 'network'" :store="store"></network-tab>
      </div>

      <point-drawer v-if="state.drawer" :store="store"></point-drawer>
    </template>

    <div class="bxa-toast" v-if="state.toast" :class="{ error: state.toast.error }">{{ state.toast.message }}</div>
  </div>
</template>

<script>
import { createStore, loadLocalConfig, saveLocalConfig, readPublishedConfig } from "./store";
import DiscoverTab from "./DiscoverTab.vue";
import PointsTab from "./PointsTab.vue";
import MonitorTab from "./MonitorTab.vue";
import ToolsTab from "./ToolsTab.vue";
import ReportTab from "./ReportTab.vue";
import NetworkTab from "./NetworkTab.vue";
import PointDrawer from "./PointDrawer.vue";
const { spinalPanelManagerService } = require("spinal-env-viewer-panel-manager-service");

export default {
  name: "bacnetAssistantPanel",
  components: { DiscoverTab, PointsTab, MonitorTab, ToolsTab, ReportTab, NetworkTab, PointDrawer },
  data() {
    const store = createStore();
    this.params = null;
    return {
      store,
      state: store.state,
      tab: "discover",
      editing: false,
      connecting: false,
      organName: "",
      form: { url: "", token: "" },
    };
  },
  computed: {
    TABS() {
      const s = this.state;
      return [
        { id: "discover", label: "Découverte", icon: "wifi_tethering", count: () => s.devices.length },
        { id: "points", label: "Points", icon: "list", count: () => Object.values(s.points).reduce((a, p) => a + p.length, 0) },
        { id: "monitor", label: "Supervision", icon: "show_chart", count: () => s.monitor.length },
        { id: "tools", label: "Alarmes & outils", icon: "build" },
        { id: "report", label: "Commissioning", icon: "assignment_turned_in" },
        { id: "network", label: "Réseau", icon: "settings_ethernet" },
      ];
    },
    done() {
      return { discover: this.state.devices.length > 0, points: Object.keys(this.state.points).length > 0, monitor: this.state.monitor.length > 0 };
    },
  },
  methods: {
    /** appelé par le panel manager à l'ouverture : { graph, context, organ, networkInfo } */
    async opened(params) {
      this.params = params || {};
      this.organName = this.readOrganName(this.params.organ);
      const local = loadLocalConfig(this.organName);
      this.state.published = await readPublishedConfig(this.params.organ);
      this.form = {
        url: (this.state.published && this.state.published.url) || local.url || "",
        token: local.token || "",
      };
      if (this.form.url && (!this.state.connected || this.state.config.url !== this.form.url)) await this.connect();
    },
    closed() {},
    readOrganName(organ) {
      try {
        return organ && organ.getName ? organ.getName().get() : "default";
      } catch (e) {
        return "default";
      }
    },
    async connect() {
      this.connecting = true;
      const ok = await this.store.connect(this.form);
      this.connecting = false;
      if (ok) {
        saveLocalConfig(this.organName, this.form);
        this.editing = false;
        if (!this.state.devices.length) this.tab = "discover";
      }
    },
    openPoints(deviceKey) {
      this.state.currentDevice = deviceKey;
      this.tab = "points";
    },
    openInTab() {
      window.open(this.store.withToken("/"), "_blank", "noopener");
    },
    /** Ouvre la découverte Spinal existante, pré-remplie avec les automates validés (adresse + deviceId) */
    createInSpinal() {
      const ips = this.state.devices
        .filter((d) => !d.enrichError && !d.sadr)
        .sort((a, b) => a.deviceId - b.deviceId)
        .map((d, i) => ({ id: i, process: "unicast", address: d.port ? `${d.address}:${d.port}` : d.address, deviceId: String(d.deviceId) }));
      if (!ips.length) return this.store.notify("Aucun automate IP joignable à créer", true);
      spinalPanelManagerService.openPanel("discoverNetworkPanel", Object.assign({}, this.params, { prefillIps: ips }));
    },
  },
  beforeDestroy() {
    this.store.disconnect();
  },
};
</script>

<style>
/* Styles partagés de l'assistant (non scoped : utilisés par les onglets). Thème sombre du Studio. */
.bxa {
  --bxa-line: rgba(255, 255, 255, 0.12);
  --bxa-muted: rgba(255, 255, 255, 0.6);
  --bxa-hover: rgba(255, 255, 255, 0.06);
  --bxa-input: rgba(255, 255, 255, 0.06);
  --bxa-accent: #448aff;
  --bxa-ok: #66bb6a;
  --bxa-warn: #ffa726;
  --bxa-crit: #ef5350;
  --bxa-info: #64b5f6;
  position: relative;
  width: 100%;
  height: calc(100% - 15px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-size: 13px;
  box-sizing: border-box;
}
.bxa *, .bxa *::before, .bxa *::after { box-sizing: border-box; }
.bxa [hidden] { display: none !important; }
.bxa-muted { color: var(--bxa-muted); }
.bxa-error { color: var(--bxa-crit); }
.bxa-spacer { flex: 1; }
.bxa-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bxa-row .md-button { margin: 0; }
.bxa-label { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; color: var(--bxa-muted); font-size: 12px; min-width: 0; }
.bxa-input, .bxa select, .bxa textarea {
  font: inherit; color: inherit; background: var(--bxa-input); border: 1px solid var(--bxa-line);
  border-radius: 4px; padding: 6px 8px; min-width: 0; width: 100%;
}
.bxa select option { background: #2b2b2b; color: #fff; }
.bxa-input:focus, .bxa select:focus, .bxa textarea:focus { outline: 1px solid var(--bxa-accent); }
.bxa .bxa-inline { width: auto; }
.bxa .bxa-search { width: auto; }

/* connexion */
.bxa-connect { flex: 1; display: grid; place-items: center; padding: 16px; overflow: auto; }
.bxa-connect-card { width: min(460px, 100%); border: 1px solid var(--bxa-line); border-radius: 8px; padding: 20px; }
.bxa-connect-card h3 { margin: 8px 0; }

/* en-tête */
.bxa-head { display: flex; align-items: center; gap: 4px; padding: 0 8px; border-bottom: 1px solid var(--bxa-line); background: rgba(0, 0, 0, 0.12); flex: 0 0 auto; }
.bxa-tabs { display: flex; overflow-x: auto; }
.bxa-tabs button {
  display: flex; align-items: center; gap: 6px; padding: 10px 12px; background: none; border: 0;
  border-bottom: 2px solid transparent; color: var(--bxa-muted); font: inherit; cursor: pointer; white-space: nowrap;
}
.bxa-tabs button .md-icon { color: inherit !important; font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; }
.bxa-tabs button:hover { color: #fff; background: var(--bxa-hover); }
.bxa-tabs button.active { color: #fff; border-bottom-color: var(--bxa-accent); }
.bxa-tabs button.done .md-icon { color: var(--bxa-ok) !important; }
.bxa-badge { font-size: 11px; padding: 0 6px; border-radius: 9px; background: var(--bxa-hover); }
.bxa-live { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--bxa-muted); margin: 0 6px; white-space: nowrap; }
.bxa-live i { width: 8px; height: 8px; border-radius: 50%; background: var(--bxa-crit); }
.bxa-live.on i { background: var(--bxa-ok); }
.bxa-body { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.bxa-tab { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 10px 12px; gap: 8px; overflow: hidden; }
.bxa-scroll { overflow: auto; min-height: 0; }

/* barres d'outils */
.bxa-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 0 0 auto; }
.bxa-toolbar .md-button { margin: 0; }
.bxa-toolbar .bxa-search { flex: 1; min-width: 160px; width: auto; }

/* tableaux */
.bxa-table-wrap { flex: 1; min-height: 0; overflow: auto; border: 1px solid var(--bxa-line); border-radius: 6px; }
.bxa-table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.bxa-table th { position: sticky; top: 0; z-index: 1; background: #303030; text-align: left; font-weight: 500; color: var(--bxa-muted); padding: 7px 8px; border-bottom: 1px solid var(--bxa-line); white-space: nowrap; }
.bxa-table td { padding: 5px 8px; border-bottom: 1px solid var(--bxa-line); vertical-align: middle; }
.bxa-table tbody tr:hover { background: var(--bxa-hover); }
.bxa-table tbody tr.sel { background: rgba(68, 138, 255, 0.14); }
.bxa-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bxa-table small { color: var(--bxa-muted); }
.bxa-table .md-button { margin: 0; }
.bxa-empty { padding: 28px; text-align: center; color: var(--bxa-muted); }
.bxa-link { background: none; border: 0; padding: 2px 4px; color: var(--bxa-info); cursor: pointer; font: inherit; }
.bxa-link:hover { text-decoration: underline; }

/* étiquettes */
.bxa-tag { display: inline-block; padding: 0 6px; margin-right: 3px; border-radius: 9px; font-size: 11px; border: 1px solid var(--bxa-line); color: var(--bxa-muted); white-space: nowrap; }
.bxa-tag.ok { color: var(--bxa-ok); border-color: currentColor; }
.bxa-tag.warn { color: var(--bxa-warn); border-color: currentColor; }
.bxa-tag.crit { color: var(--bxa-crit); border-color: currentColor; }
.bxa-tag.info { color: var(--bxa-info); border-color: currentColor; }
.bxa-pill { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.bxa-pill::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--bxa-muted); }
.bxa-pill.ok::before { background: var(--bxa-ok); }
.bxa-pill.warn::before { background: var(--bxa-warn); }
.bxa-pill.crit::before { background: var(--bxa-crit); }
.bxa-pill.pending::before { background: var(--bxa-info); }

/* indicateurs */
.bxa-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; flex: 0 0 auto; }
.bxa-kpi { border: 1px solid var(--bxa-line); border-radius: 6px; padding: 8px 10px; }
.bxa-kpi b { display: block; font-size: 20px; font-weight: 500; font-variant-numeric: tabular-nums; }
.bxa-kpi span { font-size: 11px; color: var(--bxa-muted); }
.bxa-kpi.ok b { color: var(--bxa-ok); }
.bxa-kpi.warn b { color: var(--bxa-warn); }
.bxa-kpi.crit b { color: var(--bxa-crit); }

.bxa-card { border: 1px solid var(--bxa-line); border-radius: 6px; padding: 10px 12px; }
.bxa-card h4 { margin: 0 0 6px; font-size: 13px; font-weight: 500; }
.bxa-progress { height: 3px; background: var(--bxa-line); border-radius: 2px; overflow: hidden; flex: 0 0 auto; }
.bxa-progress div { height: 100%; background: var(--bxa-accent); transition: width 0.2s; }
.bxa-spark { width: 110px; height: 24px; display: block; }
.bxa-spark path { fill: none; stroke: var(--bxa-accent); stroke-width: 1.5; }
.bxa-flash { animation: bxa-flash 1s; }
@keyframes bxa-flash { from { background: rgba(68, 138, 255, 0.3); } to { background: transparent; } }

.bxa-toast {
  position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 30; max-width: 90%;
  background: #424242; color: #fff; padding: 8px 14px; border-radius: 4px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
}
.bxa-toast.error { background: #c62828; }
</style>
