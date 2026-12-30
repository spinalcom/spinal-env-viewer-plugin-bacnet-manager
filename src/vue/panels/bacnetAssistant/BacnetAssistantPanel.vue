<!--
Panneau Studio « Assistant d'intégration BACnet ».
Ouvert par le bouton contextuel (organ BACnet ou réseau BMS). Tout passe par le Hub :
découverte, lecture des objets, supervision et pilotage sont traités par l'organ.
-->
<template>
  <div class="bxa">
    <div class="bxa-head">
      <nav class="bxa-tabs">
        <button v-for="t in TABS" :key="t.id" :class="{ active: tab === t.id, done: t.done }" @click="tab = t.id">
          <md-icon>{{ t.icon }}</md-icon><span>{{ t.label }}</span>
          <span class="bxa-badge" :class="{ alert: t.alert, crit: t.alert && t.crit }" v-if="t.count" :title="t.alert ? t.alert : ''">{{ t.count }}</span>
        </button>
      </nav>
      <span class="bxa-spacer"></span>
      <md-button class="md-icon-button md-dense" title="Recharger depuis le graphe" :disabled="state.loading" @click="reload">
        <md-icon>refresh</md-icon>
      </md-button>
    </div>

    <div class="bxa-progress" v-if="state.loading"><div class="bxa-indeterminate"></div></div>

    <div class="bxa-body">
      <div class="bxa-empty bxa-error" v-if="state.error">{{ state.error }}</div>
      <template v-else>
        <discover-tab v-show="tab === 'discover'" :store="store" @go="tab = $event"></discover-tab>
        <inventory-tab v-if="tab === 'inventory'" :key="'inventory' + state.opening" :store="store"></inventory-tab>
        <monitor-tab v-if="tab === 'monitor'" :key="'monitor' + state.opening" :store="store"></monitor-tab>
        <alarms-tab v-if="tab === 'alarms'" :key="'alarms' + state.opening" :store="store"></alarms-tab>
        <watch-tab v-if="tab === 'watch'" :key="'watch' + state.opening" :store="store" @go="tab = $event"></watch-tab>
        <report-tab v-if="tab === 'report'" :key="'report' + state.opening" :store="store" @go="tab = $event"></report-tab>
        <organ-tab v-if="tab === 'organ'" :key="'organ' + state.opening" :store="store"></organ-tab>
      </template>
    </div>

    <point-drawer v-if="state.drawer" :store="store"></point-drawer>
    <profile-drawer v-if="state.profileFor" :store="store" :device-id="state.profileFor" @close="state.profileFor = ''"></profile-drawer>

    <div class="bxa-toast" v-if="state.toast" :class="{ error: state.toast.error }">{{ state.toast.message }}</div>
  </div>
</template>

<script>
import { createStore } from "./store";
import DiscoverTab from "./DiscoverTab.vue";
import InventoryTab from "./InventoryTab.vue";
import MonitorTab from "./MonitorTab.vue";
import ReportTab from "./ReportTab.vue";
import AlarmsTab from "./AlarmsTab.vue";
import WatchTab from "./WatchTab.vue";
import OrganTab from "./OrganTab.vue";
import PointDrawer from "./PointDrawer.vue";
import ProfileDrawer from "./ProfileDrawer.vue";
import { savedTab, saveTab } from "./prefs";
import { panelTitle } from "./format";

const { spinalPanelManagerService } = require("spinal-env-viewer-panel-manager-service");

export default {
  name: "bacnetAssistantPanel",
  components: { DiscoverTab, InventoryTab, AlarmsTab, MonitorTab, WatchTab, ReportTab, OrganTab, PointDrawer, ProfileDrawer },
  data() {
    const store = createStore();
    this.params = null;
    return { store, state: store.state, tab: "discover" };
  },
  watch: {
    tab(value) {
      saveTab(value);
    },
    title: { immediate: true, handler: "showTitle" },
  },
  computed: {
    /** titre du panneau : l'organ, et le sous-réseau d'ouverture s'il y en a un */
    title() {
      return panelTitle(this.state.organ.name, this.state.scope && this.state.scope.name);
    },
    TABS() {
      const s = this.state;
      // décomptes (nombres) et non les listes de points : lire `s.points` parcourrait tous les points à chaque rendu
      const points = Object.values(s.pointCounts).reduce((a, n) => a + (n || 0), 0);
      const monitored = Object.values(s.monitoring).filter((m) => m.monitored).length;
      const unanswered = this.store.unansweredList();
      const toCreate = unanswered.filter((e) => e.status === "answered").length;
      const alarms = s.alarms.rows.filter((r) => !r.repeated).length;
      const silent = unanswered.filter((e) => e.status === "silent").length;
      return [
        { id: "discover", label: "Découverte", icon: "wifi_tethering", count: s.discovery.devices.length, done: s.devices.length > 0 },
        { id: "watch", label: "IP surveillées", icon: "hearing", count: toCreate || silent, alert: toCreate ? `${toCreate} IP de découverte répond(ent) maintenant : automate(s) à créer` : "" },
        { id: "inventory", label: "Automates & points", icon: "list", count: s.devices.length, done: points > 0 },
        { id: "alarms", label: "Alarmes", icon: "notifications", count: alarms, alert: alarms ? `${alarms} alarme(s) active(s)` : "", crit: true },
        { id: "monitor", label: "Supervision", icon: "show_chart", count: monitored, done: monitored > 0 },
        { id: "report", label: "Commissioning", icon: "assignment_turned_in" },
        { id: "organ", label: "Organ", icon: "memory" },
      ];
    },
  },
  methods: {
    /** le nom de l'organ est dans la barre de titre du panneau : l'en-tête est laissé aux onglets */
    showTitle(text) {
      const app = spinalPanelManagerService.panels.bacnetAssistantPanel;
      if (!app || !app.panel) return;
      app.panel.setTitle(text);
      const bar = app.panel.title;
      if (!bar) return;
      bar.style.textTransform = "none"; // le Viewer met une majuscule à chaque mot, ce qui déformerait le nom de l'organ
      bar.title = this.state.scope ? "Assistant ouvert depuis ce sous-réseau : lui seul est affiché. Ouvrez-le depuis l'organ pour voir tous les réseaux." : "";
    },
    /** appelé par le panel manager à l'ouverture : { graph, context, organ, networkInfo } */
    async opened(params) {
      this.params = params || {};
      await this.store.open(this.params);
      // réseau déjà peuplé : on rouvre le dernier onglet utilisé (l'inventaire la première fois)
      const last = savedTab();
      this.tab = !this.state.devices.length ? "discover" : last && last !== "discover" && this.TABS.some((t) => t.id === last) ? last : "inventory";
    },
    closed() {
      this.state.drawer = null;
      this.state.profileFor = "";
    },
    reload() {
      this.store.run(async () => {
        this.state.loading = true;
        try {
          await this.store.loadInventory();
          if (this.state.currentDevice && this.state.points[this.state.currentDevice]) await this.store.loadPoints(this.state.currentDevice, { force: true });
        } finally {
          this.state.loading = false;
        }
      });
    },
  },
  beforeDestroy() {
    this.store.dispose();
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
.bxa-small { font-size: 12px; }
.bxa-nowrap { white-space: nowrap; }
.bxa-mt { margin-top: 12px !important; }
.bxa-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bxa-row .md-button { margin: 0; }
.bxa-label { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; color: var(--bxa-muted); font-size: 12px; min-width: 0; }
.bxa-input, .bxa select, .bxa textarea {
  font: inherit; color: inherit; background: var(--bxa-input); border: 1px solid var(--bxa-line);
  border-radius: 4px; padding: 6px 8px; min-width: 0; width: 100%;
}
.bxa textarea { font-family: monospace; font-size: 12px; resize: vertical; }
.bxa select option { background: #2b2b2b; color: #fff; }
.bxa-input:focus, .bxa select:focus, .bxa textarea:focus { outline: 1px solid var(--bxa-accent); }
.bxa .bxa-inline { width: auto; }
.bxa .bxa-search { width: auto; }
.bxa details summary { cursor: pointer; margin: 6px 0; color: var(--bxa-muted); }
.bxa-check { display: flex; gap: 6px; align-items: center; margin: 4px 0; color: var(--bxa-muted); cursor: pointer; }
.bxa-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }

/* en-tête */
.bxa-head { display: flex; align-items: center; gap: 4px; padding: 0 8px; border-bottom: 1px solid var(--bxa-line); background: rgba(0, 0, 0, 0.12); flex: 0 0 auto; }
.bxa-tabs { display: flex; overflow-x: auto; }
.bxa-tabs button {
  display: flex; align-items: center; gap: 6px; padding: 10px 12px; background: none; border: 0;
  border-bottom: 2px solid transparent; color: var(--bxa-muted); font: inherit; cursor: pointer; white-space: nowrap;
}
.bxa .md-icon { color: inherit; }
.bxa-tabs button .md-icon { color: inherit !important; font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; }
.bxa-tabs button:hover { color: #fff; background: var(--bxa-hover); }
.bxa-tabs button.active { color: #fff; border-bottom-color: var(--bxa-accent); }
.bxa-tabs button.done .md-icon { color: var(--bxa-ok) !important; }
.bxa-badge { font-size: 11px; padding: 0 6px; border-radius: 9px; background: var(--bxa-hover); }
.bxa-badge.alert { background: var(--bxa-ok); color: #000; }
.bxa-badge.alert.crit { background: var(--bxa-crit); color: #fff; }
.bxa-body { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.bxa-tab { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 10px 12px; gap: 8px; overflow: hidden; }
.bxa-scroll { overflow: auto; min-height: 0; }

/* barres d'outils */
/* bouton principal + menu ▾ accolés */
.bxa-split { display: inline-flex; align-items: stretch; }
.bxa-split .md-button { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.bxa-split .bxa-split-more { background: var(--bxa-accent); color: #fff; border-radius: 0 2px 2px 0; border-left: 1px solid rgba(0, 0, 0, 0.25); padding: 0 2px; height: 32px; }
.bxa-split .bxa-split-more:hover, .bxa-split .bxa-split-more[aria-expanded="true"] { background: #5c9aff; }
.bxa-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 0 0 auto; }
.bxa-toolbar .md-button { margin: 0; }
.bxa-toolbar .bxa-search { flex: 1; min-width: 160px; width: auto; }
.bxa-selbar { padding: 4px 8px; border: 1px solid var(--bxa-line); border-radius: 6px; }

/* tableaux */
.bxa-table-wrap { flex: 1; min-height: 0; overflow: auto; border: 1px solid var(--bxa-line); border-radius: 6px; background: rgba(28, 28, 30, 0.94); }
.bxa-table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.bxa-table th { position: sticky; top: 0; z-index: 1; background: #303030; text-align: left; font-weight: 500; color: var(--bxa-muted); padding: 7px 8px; border-bottom: 1px solid var(--bxa-line); white-space: nowrap; }
.bxa-table td { padding: 5px 8px; border-bottom: 1px solid var(--bxa-line); vertical-align: middle; }
.bxa-table tbody tr:hover { background: var(--bxa-hover); }
.bxa-table tbody tr.sel { background: rgba(68, 138, 255, 0.14); }
.bxa-table tbody tr.dim { opacity: 0.55; }
.bxa-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bxa-table small { color: var(--bxa-muted); }
.bxa-table .md-button { margin: 0; }
.bxa-empty { padding: 28px; text-align: center; color: var(--bxa-muted); }
.bxa-link { background: none; border: 0; padding: 2px 4px; color: var(--bxa-info); cursor: pointer; font: inherit; }
.bxa-link:hover { text-decoration: underline; }
.bxa-link:disabled { color: var(--bxa-muted); cursor: default; text-decoration: none; }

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
.bxa-progress { height: 3px; background: var(--bxa-line); border-radius: 2px; overflow: hidden; flex: 0 0 auto; position: relative; }
.bxa-progress > div { height: 100%; background: var(--bxa-accent); transition: width 0.2s; }
.bxa-progress > .bxa-indeterminate { position: absolute; width: 30%; animation: bxa-slide 1.2s infinite ease-in-out; }
@keyframes bxa-slide { from { left: -30%; } to { left: 100%; } }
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
