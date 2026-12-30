<!-- Journal des commandes : celui de l'organ (tous les postes, conservé), sinon celui de la session (organ ancien) -->
<template>
  <details class="bxa-card bxa-audit" v-if="rows.length || persistent" @toggle="open = $event.target.open">
    <summary>
      {{ persistent ? "Journal des commandes" : "Journal des commandes de la session" }} ({{ rows.length }})
      <span class="bxa-muted" v-if="state.timed.length"> · {{ state.timed.length }} commande(s) temporaire(s) en cours</span>
    </summary>
    <template v-if="open">
      <div class="bxa-toolbar bxa-mt">
        <search-box v-model="search" placeholder="Filtrer (automate, objet, point, utilisateur)…" />
        <label class="bxa-opt"><input type="checkbox" v-model="failedOnly" /> échecs seulement</label>
        <md-button class="md-icon-button md-dense" title="Exporter le journal affiché en CSV" :disabled="!shown.length" @click="exportCsv"><md-icon>file_download</md-icon></md-button>
      </div>
      <div class="bxa-scroll bxa-audit-list">
        <table class="bxa-table">
          <thead><tr><th>Date</th><th>Utilisateur</th><th>Automate</th><th>Objet</th><th>Action</th><th>Valeur</th><th>Prio.</th><th>Résultat</th></tr></thead>
          <tbody>
            <tr v-for="e in shown" :key="e.key">
              <td class="bxa-nowrap">{{ fmtDate(e.at) }}</td>
              <td>{{ e.user || "système externe" }}</td>
              <td>{{ e.device }} <small>#{{ e.deviceId }}</small></td>
              <td>{{ e.object }} <small>{{ e.point }}</small></td>
              <td class="bxa-nowrap">{{ e.action }}<small v-if="e.until"> jusqu'au {{ fmtDate(e.until) }}</small></td>
              <td>{{ e.value }}</td>
              <td>{{ e.priority ? "P" + e.priority : "" }}</td>
              <td><span class="bxa-tag" :class="e.pending ? 'info' : e.ok ? 'ok' : 'crit'">{{ e.pending ? "en cours" : e.ok ? "OK" : "échec" }}</span> <small>{{ e.error }}</small></td>
            </tr>
          </tbody>
        </table>
        <div class="bxa-empty" v-if="!shown.length">{{ rows.length ? "Aucune commande ne correspond au filtre." : "Aucune commande enregistrée." }}</div>
      </div>
      <p class="bxa-small bxa-muted" v-if="persistent">Tenu par l'organ : les 300 dernières commandes, depuis tous les postes. « Système externe » : commande envoyée sans nom d'utilisateur.</p>
    </template>
  </details>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { downloadCsv } from "./store";

export default {
  name: "CommandLogCard",
  components: { SearchBox },
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, open: false, search: newSearch(), failedOnly: false };
  },
  computed: {
    persistent() {
      return this.store.supportsCommandLog();
    },
    rows() {
      if (this.persistent) return this.state.commandLog;
      return this.state.writes.map((w, i) => ({
        key: `${w.t}-${i}`, at: w.t, user: "cette session", device: w.device, deviceId: w.deviceId, object: w.object, point: w.point,
        action: w.value === "relâchée" ? "relâchement" : "écriture", value: w.value === "relâchée" ? "" : w.value, priority: w.priority, until: w.until || 0,
        ok: w.result !== "error", pending: w.result === "pending", error: w.error,
      }));
    },
    shown() {
      const match = matcher(this.search);
      return this.rows.filter((e) => (!this.failedOnly || !e.ok) && match(e.device, e.deviceId, e.object, e.point, e.user || "système externe", e.action));
    },
  },
  methods: {
    fmtDate(t) {
      return new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    },
    exportCsv() {
      const full = (t) => (t ? new Date(t).toLocaleString("fr-FR") : "");
      downloadCsv(
        "journal_commandes_bacnet.csv",
        [["Date", "Utilisateur", "Automate", "Device ID", "Objet", "Point", "Action", "Valeur", "Priorité", "Jusqu'au", "Résultat", "Erreur"]].concat(
          this.shown.map((e) => [full(e.at), e.user || "système externe", e.device, e.deviceId, e.object, e.point, e.action, e.value, e.priority, full(e.until), e.pending ? "en cours" : e.ok ? "OK" : "échec", e.error])
        )
      );
    },
  },
};
</script>

<style>
.bxa-audit { flex: 0 0 auto; }
.bxa-audit-list { max-height: 240px; margin-top: 6px; }
</style>
