<template>
  <aside class="bxa-drawer" v-if="point">
    <div class="bxa-drawer-head">
      <div>
        <b>{{ point.name || type.short + point.instance }}</b>
        <span class="bxa-muted"> {{ type.short }}{{ point.instance }}</span>
        <div class="bxa-muted bxa-small">{{ device ? `${device.name} #${device.deviceId}` : "" }}{{ point.group ? " · " + point.group : "" }}</div>
      </div>
      <md-button class="md-icon-button md-dense" @click="close"><md-icon>close</md-icon></md-button>
    </div>

    <div class="bxa-drawer-body">
      <div class="bxa-big" :key="live.t" :class="{ 'bxa-flash': live.t }">{{ fmtPoint(point) }}</div>
      <div class="bxa-small bxa-muted">{{ live.t ? "Mis à jour il y a " + ago(live.t) : "Valeur courante du graphe" }}</div>

      <div class="bxa-pstate" v-if="store.supportsPointStatus()">
        <span v-for="a in anomalies" :key="a.id" class="bxa-tag" :class="a.tone" :title="a.help">{{ a.label }}{{ a.id === "fault" && a.help.length < 40 ? " : " + a.help : "" }}</span>
        <span v-if="status && !status.error && !anomalies.length" class="bxa-tag ok" title="Ni alarme, ni défaut, ni forçage local, ni hors service">état normal</span>
        <span v-if="statusError" class="bxa-small bxa-muted" :title="statusError">état non lu</span>
        <span v-if="status && !status.error" class="bxa-small bxa-muted">lu {{ fmtTime(status.at) }}</span>
        <button class="bxa-link bxa-small" type="button" :disabled="statusLoading" @click="loadStatus">{{ statusLoading ? "lecture de l'état…" : status || statusError ? "relire" : "lire l'état" }}</button>
      </div>
      <p class="bxa-small bxa-warn-text" v-if="hasAnomaly('overridden')">Forcé sur l'automate : une commande BACnet n'aura pas d'effet tant que le forçage local reste actif.</p>

      <div class="bxa-chart-wrap">
        <svg class="bxa-chart" viewBox="0 0 400 110" preserveAspectRatio="none" @mousemove="hoverAt" @mouseleave="hover = null">
          <line class="bxa-grid" x1="0" x2="400" y1="55" y2="55" />
          <path v-if="chart.d" :d="chart.d" />
          <line v-if="hover" class="bxa-cursor" :x1="hover.x" :x2="hover.x" y1="0" y2="110" />
        </svg>
        <template v-if="chart.d">
          <span class="bxa-axis top">{{ chart.hiLabel }}</span>
          <span class="bxa-axis bottom">{{ chart.loLabel }}</span>
          <span class="bxa-tip" v-if="hover" :style="{ left: Math.min(78, Math.max(0, hover.pct - 11)) + '%' }">{{ hover.label }}</span>
        </template>
        <span class="bxa-chart-empty" v-else>{{ historyLoading ? "Lecture de l'historique…" : "Aucune valeur enregistrée sur 24 h" }}</span>
      </div>
      <div class="bxa-axis-x" v-if="chart.d"><span>{{ fmtClock(chart.t0) }}</span><span>maintenant</span></div>
      <div class="bxa-small bxa-muted">
        <template v-if="historyError">Historique illisible : {{ historyError }}</template>
        <template v-else-if="!historyLoading && stored.length">
          Historique du Hub, 24 h : {{ stored.length }} valeur(s), dernière enregistrée {{ fmtTime(stored[stored.length - 1].t) }}.
          <span v-if="chart.flat"> Valeur constante sur la période.</span>
        </template>
        <template v-else-if="!historyLoading">Aucune valeur enregistrée : vérifiez que le point est supervisé (profil) et que l'historique de l'automate n'est pas « Ne pas enregistrer » (onglet Supervision).</template>
        <button class="bxa-link" :disabled="historyLoading" @click="loadStored">actualiser</button>
      </div>
      <md-button class="md-dense md-raised bxa-mt" @click="store.openChart(state.drawer)"><md-icon>show_chart</md-icon> Ouvrir l'historique complet</md-button>

      <div class="bxa-card bxa-unlock" v-if="!type.cmd">
        <p class="bxa-small bxa-muted">Objet non défini comme commandable ({{ type.label }}). Certains automates acceptent quand même l'écriture ou ont un tableau de priorités.</p>
        <div class="bxa-row" v-if="!unlocked.prio || (!unlocked.write && canForce)">
          <md-button class="md-dense" v-if="!unlocked.prio" @click="unlock('prio')"><md-icon>format_list_numbered</md-icon> Voir les priorités</md-button>
          <md-button class="md-dense" v-if="!unlocked.write && canForce" @click="unlock('write')"><md-icon>touch_app</md-icon> Piloter quand même</md-button>
        </div>
      </div>

      <div class="bxa-card" v-if="showWrite">
        <h4>Piloter</h4>
        <p class="bxa-small bxa-warn-text" v-if="!type.cmd">{{ forcedHint }}</p>
        <div class="bxa-row">
          <select v-if="type.kind === 'binary'" class="bxa-inline" v-model="value">
            <option value="1">1 – {{ (point.labels || {})[1] || "Actif" }}</option>
            <option value="0">0 – {{ (point.labels || {})[0] || "Inactif" }}</option>
          </select>
          <select v-else-if="choices.length" class="bxa-inline" v-model="value">
            <option v-for="o in choices" :key="o.value" :value="o.value">{{ o.value }} – {{ o.label }}</option>
          </select>
          <input v-else class="bxa-input bxa-inline" style="width: 130px" type="number" :step="type.kind === 'multistate' ? 1 : 'any'" :min="type.kind === 'multistate' ? 1 : undefined"
            v-model="value" placeholder="valeur" @keyup.enter="send" />
          <span class="bxa-muted" v-if="point.unit">{{ unit }}</span>
          <select class="bxa-inline" v-model.number="priority" title="Priorité d'écriture BACnet">
            <option v-for="p in PRIORITIES" :key="p" :value="p">P{{ p }}{{ PRIO_LABELS[p] ? " – " + PRIO_LABELS[p] : "" }}</option>
          </select>
        </div>
        <div class="bxa-row bxa-mt" v-if="store.supportsTimedWrite()">
          <label class="bxa-small bxa-muted" for="bxa-duration">Durée</label>
          <select id="bxa-duration" class="bxa-inline" v-model.number="duration" title="Commande temporaire : l'organ relâche la priorité à la fin de la durée">
            <option v-for="d in DURATIONS" :key="d.value" :value="d.value">{{ d.label }}</option>
          </select>
          <span class="bxa-small bxa-muted" v-if="duration">puis P{{ priority }} relâchée par l'organ</span>
        </div>
        <p class="bxa-small bxa-warn-text" v-if="outOfRange">Hors plage déclarée ({{ point.min }} … {{ point.max }})</p>
        <div class="bxa-row bxa-mt">
          <md-button class="md-raised md-primary md-dense" :disabled="!valid || sending" @click="send">
            <md-icon>send</md-icon> {{ sending ? "Envoi…" : "Écrire" }}
          </md-button>
          <span class="bxa-small bxa-muted">via l'organ — la valeur relue apparaît ci-dessus</span>
        </div>
      </div>

      <div class="bxa-card bxa-mt bxa-prio" v-if="showPrio">
        <div class="bxa-row">
          <h4>Priorités de pilotage</h4>
          <span class="bxa-spacer"></span>
          <span class="bxa-small bxa-muted" v-if="prio.data && !prio.loading">lu {{ fmtTime(prio.data.readAt) }}</span>
          <button class="bxa-link" type="button" :disabled="prio.loading" @click="loadPriorities">{{ prio.loading ? "lecture…" : "relire" }}</button>
        </div>
        <p class="bxa-small bxa-error" v-if="prio.error">Lecture impossible : {{ prio.error }}</p>
        <p class="bxa-small bxa-muted" v-else-if="prio.loading && !prio.data">Lecture du tableau de priorités (Priority_Array) sur l'automate…</p>
        <template v-if="prio.data">
          <p class="bxa-small bxa-prio-sum" v-if="prio.data.activePriority">
            Valeur appliquée par <b>P{{ prio.data.activePriority }}</b><span v-if="PRIO_LABELS[prio.data.activePriority]"> ({{ PRIO_LABELS[prio.data.activePriority] }})</span> :
            <b>{{ fmtPrio(activeSlot.value) }}</b>
          </p>
          <p class="bxa-small bxa-prio-sum" v-else>Aucune priorité occupée : l'automate applique sa valeur de repli <b>{{ fmtPrio(prio.data.relinquishDefault) }}</b>.</p>
          <table class="bxa-table bxa-prio-table">
            <tbody>
              <tr v-for="slot in shownSlots" :key="slot.priority" :class="{ active: slot.priority === prio.data.activePriority, free: slot.value === null }">
                <td class="bxa-nowrap"><b>P{{ slot.priority }}</b></td>
                <td class="bxa-muted">{{ PRIO_LABELS[slot.priority] || "" }}<div v-if="timed[slot.priority]" class="bxa-timed" :title="'Commande temporaire : relâchée par l\'organ ' + fmtTime(timed[slot.priority].releaseAt)">jusqu'à {{ fmtClock(timed[slot.priority].releaseAt) }}</div></td>
                <td class="num">{{ slot.value === null ? "libre" : fmtPrio(slot.value) }}</td>
                <td class="bxa-prio-flag"><span v-if="slot.priority === prio.data.activePriority" class="bxa-tag ok">active</span><span v-else-if="slot.value !== null" class="bxa-tag" title="Écrasée par une priorité plus forte (numéro plus petit)">masquée</span></td>
                <td class="bxa-prio-act">
                  <button v-if="slot.value !== null && slot.priority !== 6" type="button" class="bxa-link" :disabled="prio.loading || !!prio.releasing" :title="releaseTitle(slot)" @click="release(slot)">
                    {{ prio.releasing === slot.priority ? "…" : "relâcher" }}
                  </button>
                  <span v-else-if="slot.value !== null" class="bxa-muted bxa-small" title="Minimum On/Off : gérée par l'automate lui-même">auto</span>
                </td>
              </tr>
              <tr class="bxa-prio-default" :class="{ active: !prio.data.activePriority }">
                <td class="bxa-nowrap"><b>Repli</b></td>
                <td class="bxa-muted">Relinquish_Default</td>
                <td class="num">{{ fmtPrio(prio.data.relinquishDefault) }}</td>
                <td class="bxa-prio-flag"><span v-if="!prio.data.activePriority" class="bxa-tag ok">active</span></td>
                <td></td>
              </tr>
            </tbody>
          </table>
          <button class="bxa-link bxa-small" type="button" @click="prio.all = !prio.all">
            {{ prio.all ? "Masquer les priorités libres" : `Afficher les 16 priorités (${freeCount} libre(s))` }}
          </button>
        </template>
      </div>

      <div class="bxa-card bxa-mt" v-if="journal.length">
        <h4>Journal des commandes ({{ journal.length }})</h4>
        <div class="bxa-journal">
          <div v-for="e in journal" :key="e.key" class="bxa-small bxa-write" :title="e.error">
            <span class="bxa-muted bxa-nowrap">{{ fmtDay(e.at) }}</span>
            <span>{{ e.action }} <b>{{ e.value === "" ? "" : fmtPrio(e.value) }}</b> <span class="bxa-muted" v-if="e.priority">P{{ e.priority }}</span></span>
            <span class="bxa-tag" :class="e.ok ? 'ok' : 'crit'">{{ e.ok ? "OK" : "échec" }}</span>
            <span class="bxa-muted">{{ e.user || "système externe" }}</span>
          </div>
        </div>
      </div>
      <div class="bxa-card bxa-mt" v-else-if="history.length">
        <h4>Commandes de la session</h4>
        <div v-for="(w, i) in history" :key="i" class="bxa-small bxa-write">
          <span class="bxa-muted">{{ new Date(w.t).toLocaleTimeString("fr-FR") }}</span>
          <b>{{ w.value }}</b> <span class="bxa-muted">P{{ w.priority }}</span>
          <span class="bxa-tag" :class="RESULT[w.result][0]">{{ RESULT[w.result][1] }}</span>
          <span class="bxa-muted" v-if="w.error">{{ w.error }}</span>
        </div>
      </div>

      <table class="bxa-table bxa-mt bxa-props">
        <tbody>
          <tr><td class="bxa-muted">Type</td><td>{{ type.label }} ({{ point.typeId }})</td></tr>
          <tr><td class="bxa-muted">Instance</td><td>{{ point.instance }}</td></tr>
          <tr v-if="point.unit"><td class="bxa-muted">Unité</td><td>{{ point.unit }}</td></tr>
          <tr v-if="hasRange"><td class="bxa-muted">Plage</td><td>{{ point.min }} … {{ point.max }}</td></tr>
          <tr v-if="point.description"><td class="bxa-muted">Description</td><td>{{ point.description }}</td></tr>
          <tr v-if="device"><td class="bxa-muted">Automate</td><td>{{ device.address }} — réseau {{ device.networkName }}</td></tr>
          <tr><td class="bxa-muted">Nœud</td><td class="bxa-small">{{ point.id }}</td></tr>
        </tbody>
      </table>
    </div>
  </aside>
</template>

<script>
import { fmtPoint, ago, objectType, unitShort } from "./store";
import { canForceWrite, explainPropertyError } from "./bacnetTypes";
import { stateOptions } from "./pointStatus";
import { DURATIONS } from "./commandLog";

const PRIO_LABELS = { 1: "Sécurité vie", 2: "Sécurité auto", 5: "Process critique", 6: "Minimum On/Off", 8: "Manuel opérateur", 16: "Défaut" };
const RESULT = { pending: ["info", "en cours"], success: ["ok", "OK"], error: ["crit", "échec"] };

export default {
  name: "PointDrawer",
  props: { store: { type: Object, required: true } },
  data() {
    this.PRIO_LABELS = PRIO_LABELS;
    this.RESULT = RESULT;
    this.DURATIONS = DURATIONS;
    this.PRIORITIES = Array.from({ length: 16 }, (_, i) => i + 1).filter((p) => p !== 6); // 6 = Minimum On/Off, réservée
    return { state: this.store.state, value: "", priority: 8, duration: 0, statusLoading: false, statusError: "", sending: false, stored: [], historyLoading: false, historyError: "", hover: null, prio: { data: null, loading: false, error: "", all: false, releasing: 0 } };
  },
  computed: {
    point() {
      return this.store.point(this.state.drawer);
    },
    device() {
      return this.store.deviceOfPoint(this.state.drawer);
    },
    type() {
      return objectType(this.point.typeId);
    },
    status() {
      return this.state.status[this.state.drawer] || null;
    },
    anomalies() {
      return this.store.anomalies(this.state.drawer);
    },
    /** états nommés d'un multi-états */
    choices() {
      const list = this.type.kind === "multistate" ? stateOptions(this.point.labels) : [];
      // état actuel absent des libellés : proposé quand même, sinon la liste paraîtrait vide
      if (list.length && this.value !== "" && !list.some((o) => o.value === String(this.value))) list.push({ value: String(this.value), label: "sans libellé" });
      return list;
    },
    journal() {
      return this.store.logOf(this.state.drawer);
    },
    /** relâchements automatiques prévus, par priorité */
    timed() {
      return this.store.timedOf(this.state.drawer);
    },
    canForce() {
      return canForceWrite(this.point.typeId);
    },
    /** ce que l'utilisateur a ouvert sur un point non commandable (gardé tant que l'assistant est ouvert) */
    unlocked() {
      return this.state.unlocked[this.state.drawer] || {};
    },
    showWrite() {
      return !!this.type.cmd || (this.canForce && !!this.unlocked.write);
    },
    showPrio() {
      return !!this.type.cmd || !!this.unlocked.prio;
    },
    forcedHint() {
      if (this.prio.data) return "Cet objet a un tableau de priorités : la commande pourra être relâchée.";
      return "Sans tableau de priorités, l'écriture remplace directement la valeur : la priorité est ignorée et rien ne peut être relâché. L'automate peut refuser, ou réécrire la mesure ensuite.";
    },
    unit() {
      return unitShort(this.point.unit);
    },
    live() {
      return this.state.live[this.state.drawer] || { t: 0, history: [] };
    },
    history() {
      return this.state.writes.filter((w) => w.pointId === this.state.drawer);
    },
    activeSlot() {
      const d = this.prio.data;
      return (d && d.slots.find((s) => s.priority === d.activePriority)) || { value: null };
    },
    /** priorités occupées, ou les 16 sur demande */
    shownSlots() {
      const d = this.prio.data;
      if (!d) return [];
      return this.prio.all ? d.slots : d.slots.filter((s) => s.value !== null);
    },
    durationLabel() {
      return (DURATIONS.find((d) => d.value === this.duration) || {}).label || "";
    },
    freeCount() {
      return this.prio.data ? this.prio.data.slots.filter((s) => s.value === null).length : 0;
    },
    hasRange() {
      return this.point.min !== undefined && this.point.min !== "" && this.point.max !== undefined && this.point.max !== "";
    },
    valid() {
      if (this.value === "" || this.value === null) return false;
      const n = Number(this.value);
      if (!Number.isFinite(n)) return false;
      return this.type.kind !== "multistate" || (Number.isInteger(n) && n >= 1);
    },
    outOfRange() {
      if (!this.hasRange || !this.valid || this.type.kind !== "analog") return false;
      const n = Number(this.value);
      return n < Number(this.point.min) || n > Number(this.point.max);
    },
    /** historique du Hub, complété par les valeurs reçues depuis (session) */
    series() {
      const last = this.stored.length ? this.stored[this.stored.length - 1].t : 0;
      return this.stored.concat(this.live.history.filter((x) => x.t > last));
    },
    /**
     * Courbe en paliers (une valeur BACnet reste valable jusqu'à la suivante), du premier point jusqu'à maintenant.
     * Valeur constante : ligne au milieu, bornes ±1 (ou ±10 %) pour qu'elle reste visible.
     */
    chart() {
      const hist = this.series.filter((x) => x.v !== "" && x.v !== null && x.v !== undefined && Number.isFinite(+x.v));
      if (!hist.length) return { d: "" };
      const vs = hist.map((x) => +x.v);
      let lo = Math.min(...vs);
      let hi = Math.max(...vs);
      const flat = hi === lo;
      if (flat) {
        const pad = Math.abs(lo) > 10 ? Math.abs(lo) * 0.1 : 1;
        lo -= pad;
        hi += pad;
      } else {
        const pad = (hi - lo) * 0.08;
        lo -= pad;
        hi += pad;
      }
      const t0 = hist[0].t;
      const t1 = Math.max(Date.now(), hist[hist.length - 1].t);
      const span = t1 - t0 || 1;
      const X = (t) => ((t - t0) / span) * 400;
      const Y = (v) => 104 - ((v - lo) / (hi - lo)) * 98;
      let d = `M${X(hist[0].t).toFixed(1)},${Y(+hist[0].v).toFixed(1)}`;
      for (let i = 1; i < hist.length; i++) d += `H${X(hist[i].t).toFixed(1)}V${Y(+hist[i].v).toFixed(1)}`;
      d += "H400";
      const round = (v) => Math.round(v * 100) / 100;
      const vmin = Math.min(...vs);
      const vmax = Math.max(...vs);
      return {
        d,
        flat,
        t0,
        t1,
        points: hist,
        hiLabel: fmtPoint(this.point, round(vmax)),
        loLabel: flat ? "" : fmtPoint(this.point, round(vmin)),
      };
    },
  },
  watch: {
    "state.drawer": {
      immediate: true,
      handler() {
        if (!this.point) return;
        this.loadStored();
        this.prio = { data: null, loading: false, error: "", all: false, releasing: 0 };
        if (this.showPrio) this.loadPriorities();
        Object.assign(this, { duration: 0, statusLoading: false, statusError: "" });
        if (this.store.supportsPointStatus()) this.loadStatus();
        const v = Number(this.point.value);
        if (this.type.kind === "binary") this.value = v ? "1" : "0";
        else this.value = Number.isFinite(v) && String(this.point.value) !== "" ? String(v) : "";
      },
    },
  },
  methods: {
    hasAnomaly(id) {
      return this.anomalies.some((a) => a.id === id);
    },
    async loadStatus() {
      const id = this.state.drawer;
      this.statusLoading = true;
      this.statusError = "";
      try {
        const status = await this.store.readPointState(id);
        if (this.state.drawer === id && status && status.error) this.statusError = status.error;
      } catch (e) {
        if (this.state.drawer === id) this.statusError = e.message || String(e);
      } finally {
        if (this.state.drawer === id) this.statusLoading = false;
      }
    },
    fmtDay(t) {
      return new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    },
    /** ouvre les priorités (lecture seule) ou le pilotage d'un point non commandable */
    unlock(what) {
      const id = this.state.drawer;
      const next = Object.assign({}, this.unlocked, { [what]: true });
      // le pilotage a besoin de savoir si l'objet a des priorités
      const read = !this.unlocked.prio;
      next.prio = true;
      this.state.unlocked = Object.assign({}, this.state.unlocked, { [id]: next });
      if (read) this.loadPriorities();
    },
    fmtPoint,
    ago,
    fmtClock(t) {
      const d = new Date(t);
      const today = new Date().toDateString() === d.toDateString();
      return (today ? "" : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " ") + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    },
    /** valeur et heure sous le curseur (valeur en vigueur à cet instant) */
    hoverAt(event) {
      const c = this.chart;
      if (!c.d) return;
      const box = event.currentTarget.getBoundingClientRect();
      const pct = Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100));
      const t = c.t0 + (pct / 100) * (c.t1 - c.t0);
      let p = c.points[0];
      for (const x of c.points) {
        if (x.t > t) break;
        p = x;
      }
      this.hover = { pct, x: (pct / 100) * 400, label: `${new Date(p.t).toLocaleTimeString("fr-FR")} · ${fmtPoint(this.point, +p.v)}` };
    },
    fmtTime(t) {
      const d = new Date(t);
      const today = new Date().toDateString() === d.toDateString();
      return (today ? "à " : "le " + d.toLocaleDateString("fr-FR") + " à ") + d.toLocaleTimeString("fr-FR");
    },
    async loadStored() {
      const id = this.state.drawer;
      this.historyLoading = true;
      this.historyError = "";
      try {
        const data = await this.store.loadHistory(id, 24);
        if (this.state.drawer === id) this.stored = data;
      } catch (e) {
        console.error(e);
        if (this.state.drawer === id) Object.assign(this, { stored: [], historyError: e.message || String(e) });
      } finally {
        if (this.state.drawer === id) this.historyLoading = false;
      }
    },
    close() {
      this.state.drawer = null;
    },
    fmtPrio(value) {
      return value === null || value === undefined ? "—" : fmtPoint(this.point, value);
    },
    /** valeur qui s'appliquera une fois la priorité relâchée */
    afterRelease(slot) {
      const d = this.prio.data;
      const next = d.slots.find((s) => s.priority !== slot.priority && s.value !== null);
      return next ? `P${next.priority} : ${this.fmtPrio(next.value)}` : `valeur de repli : ${this.fmtPrio(d.relinquishDefault)}`;
    },
    releaseTitle(slot) {
      const masked = this.prio.data.activePriority !== slot.priority;
      return masked ? "Libère cette priorité (masquée : la valeur appliquée ne change pas)" : `Libère cette priorité : l'automate appliquera ${this.afterRelease(slot)}`;
    },
    async release(slot) {
      const id = this.state.drawer;
      const name = this.point.name || this.type.short + this.point.instance;
      const active = this.prio.data.activePriority === slot.priority;
      const effect = active ? `La valeur appliquée deviendra ${this.afterRelease(slot)}.` : "Priorité masquée : la valeur appliquée ne change pas.";
      if (!confirm(`Relâcher P${slot.priority} (${this.fmtPrio(slot.value)}) sur ${this.device ? this.device.name : "l'automate"} ?\n\n${name}\n${effect}`)) return;
      this.prio.releasing = slot.priority;
      this.prio.error = "";
      try {
        const data = await this.store.releasePriority(id, slot.priority);
        if (this.state.drawer === id) this.prio.data = data;
        this.store.notify(`P${slot.priority} relâchée`);
      } catch (e) {
        this.store.notify(`Relâchement refusé : ${e.message || e}`, true);
        if (this.state.drawer === id) this.prio.error = e.message || String(e);
      } finally {
        if (this.state.drawer === id) this.prio.releasing = 0;
      }
    },
    async loadPriorities() {
      const id = this.state.drawer;
      this.prio.loading = true;
      this.prio.error = "";
      try {
        const data = await this.store.readPriorityArray(id);
        if (this.state.drawer === id) this.prio.data = data;
      } catch (e) {
        if (this.state.drawer === id) Object.assign(this.prio, { data: null, error: explainPropertyError(e.message || String(e)) });
      } finally {
        if (this.state.drawer === id) this.prio.loading = false;
      }
    },
    async send() {
      if (!this.valid || this.sending) return;
      const label = `${this.point.name || this.type.short + this.point.instance} ← ${this.fmtPrio(Number(this.value))} (P${this.priority})${this.duration ? `\npendant ${this.durationLabel}, puis relâchée par l'organ` : ""}`;
      if (!confirm(`Écrire sur l'automate ${this.device ? this.device.name : ""} ?\n\n${label}${this.type.cmd ? "" : "\n\nObjet non défini comme commandable.\n" + this.forcedHint}`)) return;
      this.sending = true;
      const entry = await this.store.run(() => this.store.write(this.state.drawer, Number(this.value), this.priority, this.duration));
      this.sending = false;
      if (entry && entry.result === "success") {
        this.store.notify(entry.until ? `Écriture acceptée : relâchée automatiquement ${this.fmtTime(entry.until)}` : "Écriture acceptée par l'automate");
        this.loadPriorities();
      }
      else if (entry) this.store.notify(`Écriture refusée : ${entry.error || "erreur"}`, true);
    },
  },
};
</script>

<style>
.bxa-prio h4 { margin: 0; }
.bxa-unlock p { margin: 0 0 4px; }
.bxa-prio-sum { margin: 6px 0; }
.bxa-prio-table { font-size: 12px; }
.bxa-prio-table td { padding: 2px 4px; }
.bxa-table.bxa-prio-table td.num { white-space: normal; }
.bxa-prio-table tr.free td { opacity: 0.5; }
.bxa-prio-table tr.active td { background: rgba(105, 240, 174, 0.08); }
.bxa-prio-table .bxa-prio-default td { border-top: 1px solid var(--bxa-line); }
.bxa-prio-flag { width: 64px; text-align: right; white-space: nowrap; }
.bxa-pstate { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 4px; margin-top: 4px; }
.bxa-timed { color: var(--bxa-info); font-size: 11px; }
.bxa-journal { max-height: 180px; overflow: auto; }
.bxa-prio-act { width: 58px; text-align: right; }
.bxa-drawer {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(420px, 100%); z-index: 20;
  background: #2b2b2b; border-left: 1px solid var(--bxa-line); box-shadow: -6px 0 18px rgba(0, 0, 0, 0.4);
  display: flex; flex-direction: column;
}
.bxa-drawer-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--bxa-line); }
.bxa-drawer-body { flex: 1; overflow: auto; padding: 12px; }
.bxa-big { font-size: 30px; font-weight: 500; font-variant-numeric: tabular-nums; }
.bxa-chart-wrap { position: relative; margin: 8px 0 2px; }
.bxa-chart { display: block; width: 100%; height: 110px; border: 1px solid var(--bxa-line); border-radius: 6px; cursor: crosshair; }
.bxa-chart path { fill: none; stroke: var(--bxa-accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.bxa-chart .bxa-grid { stroke: var(--bxa-line); stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
.bxa-chart .bxa-cursor { stroke: var(--bxa-muted); stroke-width: 1; vector-effect: non-scaling-stroke; }
.bxa-axis { position: absolute; left: 6px; font-size: 10px; color: var(--bxa-muted); pointer-events: none; }
.bxa-axis.top { top: 3px; }
.bxa-axis.bottom { bottom: 3px; }
.bxa-tip { position: absolute; top: -20px; padding: 1px 6px; border-radius: 4px; background: rgba(0, 0, 0, 0.75); color: #fff; font-size: 11px; white-space: nowrap; pointer-events: none; }
.bxa-chart-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 12px; color: var(--bxa-muted); pointer-events: none; }
.bxa-axis-x { display: flex; justify-content: space-between; font-size: 10px; color: var(--bxa-muted); margin-bottom: 6px; }
.bxa-warn-text { color: var(--bxa-warn); }
.bxa-write { display: flex; gap: 6px; align-items: center; padding: 2px 0; }
.bxa-props td:first-child { width: 90px; }
</style>
