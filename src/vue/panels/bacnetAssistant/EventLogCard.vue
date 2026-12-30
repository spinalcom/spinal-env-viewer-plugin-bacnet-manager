<!-- Journal des événements tenu par l'organ : alarmes apparues ou disparues, automates perdus ou revenus -->
<template>
  <details class="bxa-card bxa-events" v-if="supported" @toggle="open = $event.target.open">
    <summary>
      Journal des événements ({{ rows.length }})
      <span class="bxa-muted" v-if="rows.length"> · dernier : {{ rows[0].label }}, {{ rows[0].device || "#" + rows[0].deviceId }}, {{ ago(rows[0].at) }}</span>
    </summary>
    <template v-if="open">
      <div class="bxa-toolbar bxa-mt">
        <search-box v-model="search" placeholder="Filtrer (automate, alarme, objet)…" />
        <select class="bxa-inline" v-model="group">
          <option value="">Tous les événements</option>
          <option value="alarm">Alarmes</option>
          <option value="device">Automates</option>
        </select>
        <md-button class="md-icon-button md-dense" title="Exporter le journal affiché en CSV" :disabled="!shown.length" @click="exportCsv"><md-icon>file_download</md-icon></md-button>
      </div>
      <div class="bxa-scroll bxa-events-list">
        <table class="bxa-table" v-if="shown.length">
          <thead><tr><th>Date</th><th>Événement</th><th>Automate</th><th>Alarme</th><th title="Temps écoulé depuis le début de l'alarme ou de la perte">Durée</th></tr></thead>
          <tbody>
            <tr v-for="e in shown" :key="e.key">
              <td class="bxa-nowrap">{{ fmtDate(e.at) }}</td>
              <td class="bxa-nowrap"><span class="bxa-tag" :class="e.tone" :title="e.error">{{ e.label }}</span></td>
              <td>{{ e.device }} <small>#{{ e.deviceId }}</small></td>
              <td>{{ e.point }} <small>{{ e.object }}</small> <span class="bxa-tag" v-if="e.summary">synthèse</span></td>
              <td class="bxa-nowrap">{{ e.duration }}</td>
            </tr>
          </tbody>
        </table>
        <div class="bxa-empty" v-else>{{ rows.length ? "Aucun événement ne correspond au filtre." : "Aucun événement enregistré." }}</div>
      </div>
      <p class="bxa-small bxa-muted">Tenu par l'organ quand il tourne : les 300 derniers événements. Seules les alarmes supervisées y figurent, à leur fréquence de lecture près. Un automate est « perdu » après 3 lectures de suite sans réponse.</p>
    </template>
  </details>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { downloadCsv } from "./store";
import { agoSince } from "./format";

export default {
  name: "EventLogCard",
  components: { SearchBox },
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, open: false, search: newSearch(), group: "" };
  },
  computed: {
    supported() {
      return this.store.supportsEventLog();
    },
    rows() {
      return this.state.events;
    },
    shown() {
      const match = matcher(this.search);
      return this.rows.filter((e) => (!this.group || e.group === this.group) && match(e.device, e.deviceId, e.point, e.object, e.label));
    },
  },
  methods: {
    ago: agoSince,
    fmtDate(t) {
      return new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    },
    exportCsv() {
      downloadCsv("evenements_bacnet.csv", [["Date", "Événement", "Automate", "Device ID", "Objet", "Alarme", "Durée", "Détail"]].concat(this.shown.map((e) => [new Date(e.at).toLocaleString("fr-FR"), e.label, e.device, e.deviceId, e.object, e.point, e.duration, e.error])));
    },
  },
};
</script>

<style>
.bxa-events { flex: 0 0 auto; }
.bxa-events-list { max-height: 200px; margin-top: 6px; }
</style>
