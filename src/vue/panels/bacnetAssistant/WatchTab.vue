<!--
Onglet « IP surveillées » : IP saisies une par une dans une découverte unicast qui n'ont pas répondu.
L'organ les note ; il ne resonde que celles que l'intégrateur met sous surveillance, et le Studio prévient
quand l'une d'elles répond (automate à créer par une découverte).
-->
<template>
  <div class="bxa-tab bxa-watch">
    <div class="bxa-toolbar">
      <input class="bxa-input bxa-search" type="search" v-model.trim="filter" placeholder="Filtrer (IP, réseau, nom)…" />
      <nav class="bxa-filters">
        <button v-for="f in filters" :key="f.id" type="button" class="bxa-filter" :class="[f.tone, { on: show === f.id }]" :aria-pressed="String(show === f.id)" @click="show = show === f.id && f.id ? '' : f.id">
          <b>{{ f.count }}</b> {{ f.label }}
        </button>
      </nav>
      <span class="bxa-spacer"></span>
      <md-button class="md-dense md-primary" v-if="answered.length" title="Mode unicast avec ces adresses dans l'onglet Découverte : lancez ensuite « Découvrir »" @click="prepare(answered)">
        <md-icon>wifi_tethering</md-icon> Préparer leur découverte ({{ answered.length }})
      </md-button>
      <md-button class="md-dense" v-if="unwatched.length" title="L'organ sondera ces IP toutes les 5 min et vous préviendra quand elles répondent" @click="watch(unwatched, true)">
        <md-icon>hearing</md-icon> Surveiller {{ show || filter ? "les IP affichées" : "tout" }} ({{ unwatched.length }})
      </md-button>
      <md-button class="md-dense" v-if="watchedShown.length" @click="watch(watchedShown, false)"><md-icon>hearing_disabled</md-icon> Arrêter ({{ watchedShown.length }})</md-button>
      <md-button class="md-dense" v-if="created.length" title="Ces automates sont dans Spinal : retire leurs IP de la liste" @click="forget(created)"><md-icon>delete_sweep</md-icon> Retirer les créées ({{ created.length }})</md-button>
    </div>

    <div class="bxa-empty" v-if="!all.length">
      <md-icon>hearing</md-icon>
      <p>Aucune IP sans réponse.</p>
      <p class="bxa-small">Les adresses saisies une par une dans une découverte « Liste d'adresses » qui ne répondent pas apparaissent ici.<br />
        Mettez-les sous surveillance : l'organ les sonde toutes les 5 min et vous êtes prévenu quand elles répondent.</p>
    </div>
    <div class="bxa-empty" v-else-if="!rows.length">Aucune IP ne correspond au filtre.</div>

    <div class="bxa-card bxa-scroll" v-else>
      <table class="bxa-table">
        <thead>
          <tr><th>IP</th><th>Réseau</th><th>Device ID attendu</th><th>Sans réponse depuis</th><th>Dernier essai</th><th class="num">Essais</th><th>État</th><th>Surveillance</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="e in rows" :key="e.address">
            <td class="bxa-mono">{{ e.address }}</td>
            <td>{{ e.network || "—" }}</td>
            <td>{{ e.deviceId === "" || e.deviceId === undefined ? "—" : e.deviceId }}</td>
            <td>{{ fmtDate(e.firstMissedAt) }}</td>
            <td>{{ fmtDate(e.lastProbeAt) }}</td>
            <td class="num">{{ e.attempts }}</td>
            <td>
              <span v-if="e.status === 'silent'" class="bxa-tag warn">muette</span>
              <span v-else-if="e.status === 'answered'" class="bxa-tag ok" :title="'A répondu le ' + fmtDate(e.answered.at)">répond : {{ e.answered.name || "(sans nom)" }} #{{ e.answered.deviceId }}</span>
              <span v-else class="bxa-tag">créé dans Spinal</span>
            </td>
            <td>
              <template v-if="e.status === 'silent'">
                <button v-if="!e.watched" type="button" class="bxa-link" title="L'organ sondera cette IP toutes les 5 min et vous préviendra quand elle répond" @click="watch([e], true)">surveiller</button>
                <span v-else class="bxa-small"><md-icon class="bxa-ok bxa-ico-s">hearing</md-icon>{{ e.probeNow ? "sonde en cours…" : "surveillée" }} · <button type="button" class="bxa-link" title="L'organ arrête de sonder cette IP" @click="watch([e], false)">arrêter</button></span>
              </template>
              <button v-else-if="e.status === 'answered'" type="button" class="bxa-link" title="Mode unicast avec cette adresse dans l'onglet Découverte" @click="prepare([e])">préparer sa découverte</button>
              <span v-else class="bxa-muted">—</span>
            </td>
            <td class="num"><button type="button" class="bxa-link" title="Retirer cette IP de la liste" @click="forget([e])">oublier</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="bxa-small bxa-muted" v-if="all.length">Les IP surveillées sont sondées par l'organ toutes les 5 min (sans rien créer dans le graphe). Une nouvelle découverte retire celles qui répondent.</div>
  </div>
</template>

<script>
export default {
  name: "watchTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, filter: "", show: "" };
  },
  computed: {
    all() {
      return this.store.unansweredList();
    },
    filters() {
      const n = (fn) => this.all.filter(fn).length;
      return [
        { id: "silent", label: "muettes", tone: "warn", count: n((e) => e.status === "silent") },
        { id: "watched", label: "surveillées", tone: "", count: n((e) => e.status === "silent" && e.watched) },
        { id: "answered", label: "répondent", tone: "ok", count: n((e) => e.status === "answered") },
        { id: "created", label: "créées", tone: "", count: n((e) => e.status === "created") },
      ];
    },
    rows() {
      const q = this.filter.toLowerCase();
      return this.all.filter((e) => {
        if (this.show === "watched" ? !(e.status === "silent" && e.watched) : this.show && e.status !== this.show) return false;
        if (!q) return true;
        return [e.address, e.network, e.deviceId, e.answered && e.answered.name].some((v) => String(v === undefined || v === null ? "" : v).toLowerCase().includes(q));
      });
    },
    unwatched() {
      return this.rows.filter((e) => e.status === "silent" && !e.watched);
    },
    watchedShown() {
      return this.rows.filter((e) => e.status === "silent" && e.watched);
    },
    answered() {
      return this.all.filter((e) => e.status === "answered");
    },
    created() {
      return this.all.filter((e) => e.status === "created");
    },
  },
  methods: {
    fmtDate(t) {
      return t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    },
    watch(entries, on) {
      return this.store.run(() => this.store.setUnansweredWatch(entries.map((e) => e.address), on));
    },
    forget(entries) {
      const label = entries.length === 1 ? entries[0].address : `ces ${entries.length} IP`;
      if (!confirm(`Retirer ${label} de la liste ?\n\nElles ne seront plus sondées ni signalées.`)) return;
      return this.store.run(() => this.store.forgetUnanswered(entries.map((e) => e.address)));
    },
    /** l'onglet Découverte reprend ces adresses (mode unicast) */
    prepare(entries) {
      this.store.prepareDiscovery(entries);
      this.$emit("go", "discover");
    },
  },
};
</script>

<style>
.bxa-watch .bxa-empty .md-icon { font-size: 36px !important; width: 36px; height: 36px; opacity: 0.6; }
.bxa-ico-s { font-size: 15px !important; width: 15px; min-width: 15px; height: 15px; vertical-align: -3px; margin-right: 2px; }
</style>
