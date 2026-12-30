<template>
  <div class="bxa-tab bxa-scroll bxa-report">
    <div class="bxa-toolbar">
      <select class="bxa-inline" v-if="!state.scope" v-model="scope">
        <option value="">Tous les réseaux</option>
        <option v-for="n in state.networks" :key="n.id" :value="n.id">{{ n.name }}</option>
      </select>
      <input class="bxa-input bxa-inline" v-model="title" placeholder="Titre du rapport" />
      <input class="bxa-input bxa-inline" v-model="author" placeholder="Auteur / entreprise" />
      <label class="bxa-small bxa-opt" :class="{ off: !canLive }" :title="canLive ? `L'organ relit en direct jusqu'à ${options.livePerDevice} points par automate (aucune écriture) et compare au graphe` : 'Organ trop ancien : mettez-le à jour pour la lecture en direct'">
        <input type="checkbox" v-model="options.live" :disabled="loading || !canLive" /> Lecture en direct
      </label>
      <label class="bxa-small bxa-opt" :class="{ off: !canPilot }" :title="canPilot ? `Jusqu'à ${options.pilotPerDevice} points pilotables par automate : valeur actuelle réécrite en priorité 16, relue puis relâchée. L'équipement ne change pas d'état.` : 'Organ trop ancien : mettez-le à jour pour le test d\'écriture'">
        <input type="checkbox" v-model="options.pilot" :disabled="loading || !canPilot" /> Test d'écriture non intrusif
      </label>
      <md-button class="md-raised md-primary md-dense" :disabled="loading || !state.devices.length" @click="analyse">
        <md-icon>assignment_turned_in</md-icon> {{ loading ? progressLabel : analysed ? "Réanalyser" : "Analyser" }}
      </md-button>
      <span class="bxa-spacer"></span>
      <template v-if="report">
        <md-button class="md-dense" @click="print"><md-icon>print</md-icon> Rapport</md-button>
        <md-button class="md-dense" @click="exportPoints"><md-icon>file_download</md-icon> Points</md-button>
        <md-button class="md-dense" @click="exportFindings"><md-icon>file_download</md-icon> Constats</md-button>
      </template>
    </div>
    <div class="bxa-progress" v-if="loading"><div :style="{ width: progress + '%' }"></div></div>

    <template v-if="report">
      <div class="bxa-small bxa-saved" v-if="state.report.saved && !loading">
        <md-icon>cloud_done</md-icon> Rapport enregistré dans l'organ le {{ new Date(state.report.saved.at).toLocaleString("fr-FR") }}{{ state.report.saved.author ? " par " + state.report.saved.author : "" }}
        <span class="bxa-muted">{{ report.fullTests ? "· avec tests sur les automates" : "· sans test sur les automates" }}</span>
      </div>
      <div class="bxa-kpis">
        <div class="bxa-kpi" :class="scoreClass" :title="report.capped ? 'Score plafonné à 69 : au moins un constat critique' : 'Moyenne pondérée des domaines ci-dessous'"><b>{{ report.score }}/100</b><span>score{{ report.capped ? " (plafonné : critique)" : "" }}</span></div>
        <div class="bxa-kpi"><b>{{ report.s.devicesWithPoints }}/{{ report.s.devices }}</b><span>automates inventoriés</span></div>
        <div class="bxa-kpi"><b>{{ report.s.pointsWithValue }}/{{ report.s.points }}</b><span>points avec valeur</span></div>
        <div class="bxa-kpi"><b>{{ report.s.monitored }}/{{ report.s.devices }}</b><span>automates supervisés</span></div>
        <div class="bxa-kpi" :class="{ crit: report.crit }"><b>{{ report.crit }}</b><span>critiques</span></div>
        <div class="bxa-kpi" :class="{ warn: report.warn }"><b>{{ report.warn }}</b><span>avertissements</span></div>
      </div>

      <div class="bxa-domains">
        <div v-for="d in report.domains" :key="d.id" class="bxa-domain" :title="`${d.label} : ${Math.round(d.ratio * 100)} % conforme — ${d.points}/${d.weight} points`">
          <div class="bxa-domain-head"><span>{{ d.label }}</span><b>{{ Math.round(d.ratio * 100) }} %</b></div>
          <div class="bxa-domain-bar"><div :class="d.ratio >= 0.9 ? 'ok' : d.ratio >= 0.5 ? 'warn' : 'crit'" :style="{ width: Math.round(d.ratio * 100) + '%' }"></div></div>
        </div>
      </div>

      <div class="bxa-card bxa-checklist">
        <div v-for="c in shownChecks" :key="c.label">
          <md-icon :class="c.ok ? 'bxa-ok' : 'bxa-warn'">{{ c.ok ? "check_circle" : "warning" }}</md-icon> {{ c.label }}
        </div>
        <div class="bxa-check-more">
          <span class="bxa-small bxa-muted">{{ checksOk }}/{{ report.checklist.length }} points de contrôle conformes</span>
          <button type="button" class="bxa-link" v-if="checksOk" @click="allChecks = !allChecks">{{ allChecks ? "masquer les conformes" : "voir tout" }}</button>
        </div>
      </div>

      <div class="bxa-toolbar">
        <nav class="bxa-seg">
          <button type="button" :class="{ on: view === 'findings' }" @click="view = 'findings'">Constats ({{ report.findings.length }})</button>
          <button type="button" :class="{ on: view === 'devices' }" @click="view = 'devices'">Par automate ({{ (report.perDevice || []).length }})</button>
        </nav>
      </div>

      <!-- vue par automate -->
      <div v-if="view === 'devices'" class="bxa-perdev">
        <div v-for="d in report.perDevice || []" :key="d.id" class="bxa-card bxa-devcard" :class="d.health">
          <div class="bxa-row">
            <span class="bxa-pill" :class="d.health === 'unknown' ? '' : d.health"></span>
            <button type="button" class="bxa-link bxa-devname" @click="openFinding({ nodeId: d.id })">{{ d.label }}</button>
            <span class="bxa-small bxa-muted">{{ d.address }} · {{ d.networkName }}</span>
            <span class="bxa-spacer"></span>
            <span class="bxa-small" v-for="(n, k) in levelsOf(d.id)" :key="k"><span class="bxa-tag" :class="k" v-if="n">{{ n }} {{ LEVELS[k] }}</span></span>
          </div>
          <div class="bxa-devfacts bxa-small">
            <span><b>{{ d.points }}</b> points<template v-if="d.empty"> · <b class="bxa-warn">{{ d.empty }}</b> sans valeur</template><template v-if="d.suspicious.length"> · <b class="bxa-warn">{{ d.suspicious.length }}</b> suspecte(s)</template></span>
            <span>Profil : <b>{{ d.profile || "—" }}</b> · {{ d.monitored ? "supervisé" : "non supervisé" }}</span>
            <span>Communication : <b :class="'bxa-' + d.health">{{ d.commLabel || healthLabel(d.health) }}</b></span>
            <span v-if="d.live">Lecture directe : <b :class="d.live.ok === d.live.total ? 'bxa-ok' : d.live.ok ? 'bxa-warn' : 'bxa-crit'">{{ d.live.ok }}/{{ d.live.total }}</b><template v-if="d.live.avgMs !== null"> · {{ d.live.avgMs }} ms</template></span>
            <span v-if="d.pilot">Écriture : <b :class="d.pilot.failed ? 'bxa-crit' : d.pilot.ok ? 'bxa-ok' : 'bxa-muted'">{{ d.pilot.ok }}/{{ d.pilot.total }} OK</b><template v-if="d.pilot.skipped"> · {{ d.pilot.skipped }} non testé(s)</template></span>
            <span v-if="d.status">État : <b :class="d.status.rows.length ? 'bxa-warn' : 'bxa-ok'">{{ statusText(d.status) }}</b></span>
          </div>
          <details v-if="(d.pilot && d.pilot.rows.length) || (d.live && d.live.failed) || (d.status && d.status.rows.length) || d.suspicious.length">
            <summary class="bxa-small">Détail des tests</summary>
            <table class="bxa-table bxa-mt">
              <thead><tr><th>Test</th><th>Objet</th><th>Valeur</th><th>Résultat</th></tr></thead>
              <tbody>
                <tr v-for="r in d.pilot ? d.pilot.rows : []" :key="'w' + r.pointId">
                  <td>Écriture P16</td><td>{{ r.object }} {{ r.name }}</td><td>{{ r.value === undefined || r.value === null ? "—" : r.value }}</td>
                  <td><span class="bxa-tag" :class="r.status === 'ok' ? 'ok' : r.status === 'failed' ? 'crit' : ''">{{ r.status === "ok" ? "OK" : r.status === "failed" ? "échec" : "non testé" }}</span> <span class="bxa-muted">{{ r.reason }}</span></td>
                </tr>
                <tr v-for="r in d.live ? d.live.rows.filter((x) => x.error) : []" :key="'l' + r.pointId">
                  <td>Lecture directe</td><td>{{ r.object }} {{ r.name }}</td><td>—</td><td><span class="bxa-tag crit">échec</span> <span class="bxa-muted">{{ r.error }}</span></td>
                </tr>
                <tr v-for="r in d.status ? d.status.rows : []" :key="'e' + r.pointId">
                  <td>État</td><td>{{ typeShort(r) }} {{ r.name }}</td><td>{{ r.value }}</td><td><span class="bxa-tag warn">anomalie</span> <span class="bxa-muted">{{ r.why }}</span></td>
                </tr>
                <tr v-for="r in d.suspicious" :key="'s' + r.pointId">
                  <td>Valeur</td><td>{{ r.object }} {{ r.name }}</td><td>{{ r.value }}</td><td><span class="bxa-tag warn">suspecte</span> <span class="bxa-muted">{{ r.why }}</span></td>
                </tr>
              </tbody>
            </table>
          </details>
        </div>
      </div>

      <div class="bxa-toolbar" v-if="view === 'findings' && report.findings.length">
        <nav class="bxa-filters">
          <button v-for="c in levelChips" :key="c.id" type="button" class="bxa-filter" :class="[c.id, { on: levelFilter === c.id }]" :disabled="!c.count" @click="levelFilter = levelFilter === c.id ? '' : c.id"><b>{{ c.count }}</b> {{ c.label }}</button>
        </nav>
        <search-box v-model="search" placeholder="Filtrer les constats (automate, texte)…" />
        <span class="bxa-small bxa-muted" v-if="shownFindings.length !== report.findings.length">{{ shownFindings.length }} / {{ report.findings.length }}</span>
      </div>
      <div class="bxa-table-wrap" v-if="view === 'findings'">
        <table class="bxa-table bxa-findings">
          <thead><tr><th>Niveau</th><th>Automate</th><th>Constat</th><th>Action conseillée</th></tr></thead>
          <tbody>
            <tr v-for="(f, i) in shownFindings" :key="i">
              <td><span class="bxa-tag" :class="f.level">{{ LEVELS[f.level] }}</span></td>
              <td class="bxa-nowrap"><button v-if="f.nodeId" type="button" class="bxa-link" :title="f.pointId ? 'Ouvrir la fiche du point' : 'Ouvrir l\'automate dans Automates & points'" @click="openFinding(f)">{{ f.device }}</button><span v-else>{{ f.device }}</span></td>
              <td>{{ f.message }}</td>
              <td class="bxa-muted">{{ f.action }}</td>
            </tr>
          </tbody>
        </table>
        <div class="bxa-empty" v-if="!report.findings.length">Aucun constat : l'intégration est conforme.</div>
      </div>
      <div class="bxa-card bxa-mt bxa-unanswered bxa-row" v-if="report.unanswered.length">
        <md-icon :class="report.unansweredSilent ? 'bxa-warn' : 'bxa-ok'">hearing</md-icon>
        <span>
          <b>{{ report.unansweredSilent }}</b> IP de découverte sans réponse<template v-if="unansweredWatched"> · {{ unansweredWatched }} surveillée(s)</template><template v-if="unansweredAnswered"> · <b class="bxa-ok">{{ unansweredAnswered }}</b> répond(ent) maintenant</template>
          <span class="bxa-small bxa-muted"> — détaillées dans les constats et le rapport imprimé</span>
        </span>
        <span class="bxa-spacer"></span>
        <button type="button" class="bxa-link" @click="$emit('go', 'watch')">Voir les IP surveillées</button>
      </div>
      <div class="bxa-small bxa-muted">Analyse du {{ new Date(report.at).toLocaleString("fr-FR") }} — données du graphe Spinal.</div>
    </template>
    <div class="bxa-empty" v-else>
      Le rapport vérifie les automates du graphe : identifiants, inventaire des points, valeurs (vides, suspectes, hors plage),<br />
      profils et supervision, indicateurs de communication de l'organ, commandes testées et points laissés forcés.<br /><br />
      Choisissez la portée puis « Analyser ».
    </div>
  </div>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { objectType, downloadCsv } from "./store";
import { analyseCommissioning, LEVELS } from "./commissioning";
const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export default {
  name: "ReportTab",
  components: { SearchBox },
  props: { store: { type: Object, required: true } },
  data() {
    this.LEVELS = LEVELS;
    return { state: this.store.state, levelFilter: "", search: newSearch(), allChecks: false, view: "findings" };
  },
  computed: {
    /** état en direct des IP de l'analyse */
    unansweredLive() {
      const live = new Map(this.store.unansweredList().map((e) => [e.address, e]));
      return ((this.report && this.report.unanswered) || []).map((e) => live.get(e.address)).filter(Boolean);
    },
    unansweredWatched() {
      return this.unansweredLive.filter((e) => e.status === "silent" && e.watched).length;
    },
    unansweredAnswered() {
      return this.unansweredLive.filter((e) => e.status === "answered").length;
    },
    // état de l'analyse dans le store : elle continue et reste affichée quand on change d'onglet
    scope: { get() { return this.state.report.scope; }, set(v) { this.state.report.scope = v; } },
    title: { get() { return this.state.report.title; }, set(v) { this.state.report.title = v; } },
    author: { get() { return this.state.report.author; }, set(v) { this.state.report.author = v; } },
    loading() { return this.state.report.loading; },
    progress() { return this.state.report.progress; },
    progressLabel() { return this.state.report.progressLabel; },
    analysed() { return this.state.report.analysed; },
    report: { get() { return this.state.report.data; }, set(v) { this.state.report.data = v; } },
    options() {
      return this.state.report.options;
    },
    canLive() {
      return this.store.supportsLiveRead();
    },
    canPilot() {
      return this.store.supportsWriteCheck();
    },
    checksOk() {
      return this.report ? this.report.checklist.filter((c) => c.ok).length : 0;
    },
    /** par défaut, seuls les points de contrôle en échec */
    shownChecks() {
      const list = this.report ? this.report.checklist : [];
      return this.allChecks ? list : list.filter((c) => !c.ok);
    },
    levelChips() {
      const r = this.report || {};
      return [
        { id: "crit", label: "critiques", count: r.crit || 0 },
        { id: "warn", label: "avertissements", count: r.warn || 0 },
        { id: "info", label: "infos", count: r.info || 0 },
      ];
    },
    shownFindings() {
      const match = matcher(this.search);
      return (this.report ? this.report.findings : []).filter((f) => (!this.levelFilter || f.level === this.levelFilter) && match(f.device, f.message, f.action));
    },
    scoreClass() {
      const s = this.report.score;
      return s >= 80 ? "ok" : s >= 50 ? "warn" : "crit";
    },
  },
  watch: {
    scope() {
      if (this.analysed) this.report = this.compute();
    },
  },
  methods: {
    /** écrit seulement dans le store (pas dans le composant) : elle se termine même si l'onglet est quitté */
    async analyse() {
      const store = this.store;
      const r = this.state.report;
      if (r.loading) return;
      const devices = this.devices();
      const live = r.options.live && store.supportsLiveRead();
      const pilot = r.options.pilot && store.supportsWriteCheck();
      if (pilot && !confirm(`Test d'écriture non intrusif sur ${devices.length} automate(s), au plus ${r.options.pilotPerDevice} point(s) pilotable(s) chacun :\n\nla valeur actuelle de chaque point est réécrite en priorité 16, relue, puis la priorité 16 est relâchée. L'équipement ne change pas d'état. Un point dont la priorité 16 est déjà occupée n'est pas testé.\n\nLancer l'analyse complète ?`)) return;
      const testsShare = live || pilot ? 40 : 0;
      Object.assign(r, { loading: true, progress: 0, progressLabel: "Points…" });
      try {
        await store.loadAllPoints((done, total) => (r.progress = (done / total) * (70 - testsShare)));
        r.progressLabel = "Supervision…";
        await store.run(() => store.loadMonitoring());
        r.progress = 80 - testsShare;
        r.progressLabel = "Communication…";
        await store.run(() => store.loadCommunication());
        if (store.has("health")) await store.loadHealth(); // grandes réponses perdues par le réseau
        r.progress = 100 - testsShare;
        r.tests = live || pilot ? await store.runDeviceTests(devices, r.options, (f, label) => Object.assign(r, { progress: 100 - testsShare + f * testsShare, progressLabel: label || r.progressLabel })) : {};
        r.progress = 100;
        if (this.state.report !== r) return; // assistant rouvert entre-temps
        r.data = this.compute();
        r.analysed = true;
        r.saved = null;
        try {
          await store.saveReport(r.data);
        } catch (e) {
          console.warn("[bacnet assistant] rapport non enregistré dans l'organ", e);
        }
        if (this._isDestroyed) store.notify("Analyse de commissioning terminée : résultat dans l'onglet Commissioning");
      } finally {
        r.loading = false;
      }
    },

    devices() {
      const scope = this.state.report.scope;
      return this.state.devices.filter((d) => !scope || d.networkId === scope);
    },

    compute() {
      const scope = this.state.report.scope;
      return analyseCommissioning({
        devices: this.devices(),
        allDevices: this.state.devices,
        points: this.state.points,
        monitoring: this.state.monitoring,
        communication: this.state.communication,
        writes: this.state.writes,
        unanswered: this.store.unansweredList(),
        tests: this.state.report.tests || {},
        reducedPackets: ((this.state.health.data || {}).service || {}).reducedPackets || [],
        networkName: scope ? (this.state.networks.find((n) => n.id === scope) || {}).name : "",
        fmtDate: this.fmtDate,
      });
    },

    levelsOf(nodeId) {
      const out = { crit: 0, warn: 0, info: 0 };
      for (const f of this.report.findings) if (f.nodeId === nodeId) out[f.level]++;
      return out;
    },
    typeShort(r) {
      return objectType(r.typeId).short + r.instance;
    },
    statusText(status) {
      return `${status.rows.length ? `${status.rows.length} anomalie(s)` : "normal"} sur ${status.read} point(s)`;
    },
    healthLabel(h) {
      return { ok: "OK", warn: "dégradée", crit: "en défaut", unknown: "non vérifiée" }[h] || h;
    },
    /** ouvre l'automate (ou le point forcé) d'un constat */
    openFinding(f) {
      if (!f.nodeId) return;
      this.state.currentDevice = f.nodeId;
      this.$emit("go", "inventory");
      if (f.pointId && this.store.point(f.pointId)) this.$nextTick(() => (this.state.drawer = f.pointId));
    },

    fmtDate(t) {
      return t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    },
    exportPoints() {
      const rows = [["Réseau", "Automate", "Device ID", "Adresse", "Objet", "Type", "Instance", "Nom", "Description", "Groupe", "Valeur", "Unité"]];
      for (const d of this.devices()) {
        for (const p of this.state.points[d.id] || []) {
          const t = objectType(p.typeId);
          rows.push([d.networkName, d.name, d.deviceId, d.address, t.short + p.instance, t.label, p.instance, p.name, p.description, p.group, p.value, p.unit]);
        }
      }
      downloadCsv("points_bacnet.csv", rows);
    },

    exportFindings() {
      downloadCsv("constats_bacnet.csv", [["Niveau", "Automate", "Device ID", "Constat", "Action conseillée"]].concat(this.report.findings.map((f) => [LEVELS[f.level], f.device, f.deviceId, f.message, f.action])));
    },

    print() {
      const r = this.report;
      const net = this.scope ? (this.state.networks.find((n) => n.id === this.scope) || {}).name : this.state.scope ? this.state.scope.name : "tous les réseaux";
      const health = (h) => ({ ok: "OK", warn: "dégradée", crit: "en défaut", unknown: "non vérifiée" })[h] || h;
      const perDevice = r.perDevice || [];
      const rows = perDevice
        .map((d) => `<tr><td>${esc(d.deviceId)}</td><td>${esc(d.name)}</td><td>${esc(d.address)}</td><td>${esc(d.networkName)}</td><td>${d.points}</td><td>${esc(d.profile || "—")}</td><td>${d.monitored ? "oui" : "non"}</td><td class="${d.health}">${esc(d.commLabel || health(d.health))}</td><td>${d.live ? `${d.live.ok}/${d.live.total}${d.live.avgMs !== null ? ` · ${d.live.avgMs} ms` : ""}` : "—"}</td><td>${d.pilot ? `${d.pilot.ok}/${d.pilot.total}` : "—"}</td></tr>`)
        .join("");
      const sections = perDevice
        .map((d) => {
          const fs = r.findings.filter((f) => f.nodeId === d.id);
          const tests = [
            ...(d.pilot ? d.pilot.rows.map((t) => `<tr><td>Écriture P16</td><td>${esc(t.object)} ${esc(t.name)}</td><td>${esc(t.value === undefined || t.value === null ? "—" : t.value)}</td><td class="${t.status === "failed" ? "crit" : ""}">${t.status === "ok" ? "OK" : t.status === "failed" ? "échec" : "non testé"} — ${esc(t.reason)}</td></tr>`) : []),
            ...(d.live ? d.live.rows.filter((t) => t.error).map((t) => `<tr><td>Lecture directe</td><td>${esc(t.object)} ${esc(t.name)}</td><td>—</td><td class="crit">${esc(t.error)}</td></tr>`) : []),
            ...(d.status ? d.status.rows.map((t) => `<tr><td>État</td><td>${esc(this.typeShort(t))} ${esc(t.name)}</td><td>${esc(t.value)}</td><td class="warn">${esc(t.why)}</td></tr>`) : []),
            ...d.suspicious.map((t) => `<tr><td>Valeur</td><td>${esc(t.object)} ${esc(t.name)}</td><td>${esc(t.value)}</td><td class="warn">suspecte — ${esc(t.why)}</td></tr>`),
          ].join("");
          return `<section class="dev"><h3>${esc(d.label)} <span class="muted">${esc(d.address)} · ${esc(d.networkName)}</span></h3>
            <div class="muted">${d.points} points${d.empty ? `, ${d.empty} sans valeur` : ""} · profil ${esc(d.profile || "—")} (${d.monitored ? "supervisé" : "non supervisé"}) · communication ${esc(d.commLabel || health(d.health))}${d.live ? ` · lecture directe ${d.live.ok}/${d.live.total}` : ""}${d.pilot ? ` · écriture ${d.pilot.ok}/${d.pilot.total} OK` : ""}${d.status ? ` · état des points : ${esc(this.statusText(d.status))}` : ""}</div>
            ${fs.length ? `<ul>${fs.map((f) => `<li class="${f.level}">${esc(f.message)}${f.action ? ` <span class="muted">→ ${esc(f.action)}</span>` : ""}</li>`).join("")}</ul>` : '<p class="muted">Aucun constat.</p>'}
            ${tests ? `<table><tr><th>Test</th><th>Objet</th><th>Valeur</th><th>Résultat</th></tr>${tests}</table>` : ""}</section>`;
        })
        .join("");
      const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(this.title)}</title><style>
        body{font:13px/1.45 system-ui,sans-serif;color:#222;margin:32px}h1{margin:0 0 4px}h2{margin:24px 0 8px;font-size:16px}
        .muted{color:#666}.kpis{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.kpi{border:1px solid #ddd;border-radius:6px;padding:8px 12px;min-width:120px}
        .kpi b{display:block;font-size:20px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e5e5e5;padding:5px 8px;text-align:left}
        th{background:#f5f5f5}.crit{color:#c62828}.warn{color:#e65100}.info{color:#1565c0}ul.check{columns:2;padding-left:18px}
        .bar{display:inline-block;width:120px;height:8px;background:#eee;border-radius:4px;vertical-align:middle;overflow:hidden}.bar span{display:block;height:100%;background:#43a047}
        section.dev{border-top:2px solid #ddd;padding-top:6px;margin-top:14px;break-inside:avoid-page}section.dev h3{margin:4px 0;font-size:14px}section.dev ul{margin:6px 0;padding-left:18px}
        table.sign td{height:90px;vertical-align:top;width:50%;border:1px solid #ddd}h2{break-after:avoid}tr{break-inside:avoid}
        @media print{body{margin:12mm}}</style></head><body>
        <h1>${esc(this.title)}</h1>
        <div class="muted">Organ ${esc(this.state.organ.name)} — ${esc(net)} — ${new Date(r.at).toLocaleString("fr-FR")}${this.author ? " — " + esc(this.author) : ""}</div>
        <div class="kpis">
          <div class="kpi"><b>${r.score}/100</b>score${r.capped ? " (plafonné : critique)" : ""}</div>
          <div class="kpi"><b>${r.s.devicesWithPoints}/${r.s.devices}</b>automates inventoriés</div>
          <div class="kpi"><b>${r.s.pointsWithValue}/${r.s.points}</b>points avec valeur</div>
          <div class="kpi"><b>${r.s.monitored}/${r.s.devices}</b>automates supervisés</div>
          <div class="kpi"><b class="crit">${r.crit}</b>critiques</div><div class="kpi"><b class="warn">${r.warn}</b>avertissements</div>
        </div>
        <h2>Conformité par domaine</h2>
        <table><tr><th>Domaine</th><th>Conformité</th><th>Points</th></tr>${r.domains.map((d) => `<tr><td>${esc(d.label)}</td><td><span class="bar"><span style="width:${Math.round(d.ratio * 100)}%"></span></span> ${Math.round(d.ratio * 100)} %</td><td>${d.points} / ${d.weight}</td></tr>`).join("")}</table>
        <h2>Points de contrôle</h2><ul class="check">${r.checklist.map((c) => `<li class="${c.ok ? "" : "warn"}">${c.ok ? "✔" : "✘"} ${esc(c.label)}</li>`).join("")}</ul>
        <h2>Constats (${r.findings.length})</h2>
        <table><tr><th>Niveau</th><th>Automate</th><th>Constat</th><th>Action conseillée</th></tr>${r.findings.map((f) => `<tr><td class="${f.level}">${LEVELS[f.level]}</td><td>${esc(f.device)}</td><td>${esc(f.message)}</td><td class="muted">${esc(f.action)}</td></tr>`).join("") || '<tr><td colspan="4">Aucun constat</td></tr>'}</table>
        <h2>Automates (${perDevice.length})</h2>
        <table><tr><th>Device ID</th><th>Nom</th><th>Adresse</th><th>Réseau</th><th>Points</th><th>Profil</th><th>Supervisé</th><th>Communication</th><th>Lecture directe</th><th>Écriture</th></tr>${rows}</table>
        <h2>Détail par automate</h2>${sections}
        ${r.unanswered.length ? `<h2>IP de découverte sans réponse (${r.unansweredSilent})</h2>
        <table><tr><th>IP</th><th>Réseau</th><th>Device ID attendu</th><th>Sans réponse depuis</th><th>Essais</th><th>État</th></tr>${r.unanswered.map((e) => `<tr><td>${esc(e.address)}</td><td>${esc(e.network || "—")}</td><td>${esc(e.deviceId === "" || e.deviceId === undefined ? "—" : e.deviceId)}</td><td>${esc(this.fmtDate(e.firstMissedAt))}</td><td>${esc(e.attempts)}</td><td class="${e.status === "silent" ? "warn" : ""}">${e.status === "silent" ? "muette" : e.status === "answered" ? `répond : ${esc(e.answered.name || "(sans nom)")} #${esc(e.answered.deviceId)}` : "créé dans Spinal"}</td></tr>`).join("")}</table>` : ""}
        <h2>Commandes testées (${r.writes.length})</h2>
        <table><tr><th>Heure</th><th>Automate</th><th>Objet</th><th>Valeur</th><th>Priorité</th><th>Résultat</th></tr>${r.writes.map((w) => `<tr><td>${new Date(w.t).toLocaleTimeString("fr-FR")}</td><td>${esc(w.device)} #${esc(w.deviceId)}</td><td>${esc(w.object)} ${esc(w.point)}</td><td>${esc(w.value)}</td><td>P${esc(w.priority)}</td><td class="${w.result === "success" ? "" : "crit"}">${w.result === "success" ? "OK" : esc(w.error || w.result)}</td></tr>`).join("") || '<tr><td colspan="6">Aucune commande testée pendant la session</td></tr>'}</table>
        <h2>Validation</h2>
        <table class="sign"><tr><th>Réalisé par</th><th>Validé par</th></tr><tr><td>${esc(this.author || "")}<br>Date : ${new Date(r.at).toLocaleDateString("fr-FR")}<br>Signature :</td><td>Nom :<br>Date :<br>Signature :</td></tr></table>
        </body></html>`;
      const win = window.open("", "_blank");
      if (!win) return this.store.notify("Fenêtre bloquée par le navigateur : autorisez les pop-ups", true);
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
    },
  },
};
</script>

<style>
.bxa-checklist { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 4px 12px; flex: 0 0 auto; }
.bxa-checklist > div { display: flex; align-items: center; gap: 6px; }
.bxa-checklist > .bxa-check-more { grid-column: 1 / -1; gap: 4px; }
.bxa-checklist .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; margin: 0; }
.bxa-ok { color: var(--bxa-ok) !important; }
.bxa-domains { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 6px 10px; flex: 0 0 auto; }
.bxa-domain-head { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--bxa-muted); }
.bxa-domain-head b { color: #fff; font-weight: 500; font-variant-numeric: tabular-nums; }
.bxa-domain-bar { height: 5px; border-radius: 3px; background: var(--bxa-line); overflow: hidden; margin-top: 3px; }
.bxa-domain-bar > div { height: 100%; border-radius: 3px; }
.bxa-domain-bar .ok { background: var(--bxa-ok); }
.bxa-domain-bar .warn { background: var(--bxa-warn); }
.bxa-domain-bar .crit { background: var(--bxa-crit); }
.bxa-findings td:last-child { font-size: 12px; }
/* l'onglet défile en entier : la table des constats garde toute sa hauteur (en-tête collant) */
.bxa-tab.bxa-report { overflow: auto; }
.bxa-report > .bxa-table-wrap { flex: none; overflow: visible; }
.bxa-filter.crit b { color: var(--bxa-crit); }
.bxa-filter.info b { color: var(--bxa-info); }
.bxa-filter:disabled { opacity: 0.4; cursor: default; }
.bxa-opt { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; cursor: pointer; }
.bxa-opt.off { opacity: 0.5; cursor: default; }
.bxa-saved { display: flex; align-items: center; gap: 6px; color: var(--bxa-ok); flex: 0 0 auto; }
.bxa-saved .md-icon { font-size: 16px !important; width: 16px; min-width: 16px; height: 16px; margin: 0; color: var(--bxa-ok) !important; }
.bxa-seg { display: inline-flex; border: 1px solid var(--bxa-line); border-radius: 6px; overflow: hidden; }
.bxa-seg button { font: inherit; font-size: 12px; padding: 4px 12px; background: none; border: 0; color: var(--bxa-muted); cursor: pointer; }
.bxa-seg button.on { background: rgba(68, 138, 255, 0.18); color: #fff; }
.bxa-perdev { display: flex; flex-direction: column; gap: 8px; flex: none; }
.bxa-devcard { border-left: 3px solid var(--bxa-line); }
.bxa-devcard.ok { border-left-color: var(--bxa-ok); }
.bxa-devcard.warn { border-left-color: var(--bxa-warn); }
.bxa-devcard.crit { border-left-color: var(--bxa-crit); }
.bxa-devname { font-weight: 600; padding-left: 0; }
.bxa-devfacts { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 4px 0 2px; color: var(--bxa-muted); }
.bxa-devfacts b { color: #fff; font-weight: 500; }
.bxa-devfacts b.bxa-ok, .bxa-ok { color: var(--bxa-ok); }
.bxa-crit { color: var(--bxa-crit) !important; }
.bxa-devcard summary { cursor: pointer; color: var(--bxa-info); margin-top: 4px; }
.bxa-warn { color: var(--bxa-warn) !important; }
</style>
