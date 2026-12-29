<template>
  <div class="bxa-card bxa-rules">
    <div class="bxa-row">
      <h4>Règles de supervision du site</h4>
      <span class="bxa-spacer"></span>
      <span class="bxa-small bxa-muted" v-if="loading">Chargement…</span>
    </div>
    <p class="bxa-small bxa-muted">
      Fréquence donnée aux <b>nouveaux</b> points des profils automatiques, à chaque récupération des variables. La première règle qui correspond
      l'emporte ; un point sans règle n'est pas supervisé. Les points déjà réglés ne changent pas : dans l'éditeur de profil, « Règles du site »
      les applique à un profil existant.
    </p>

    <table class="bxa-table bxa-rules-table" v-if="rules.length">
      <thead>
        <tr><th class="num">#</th><th>Le nom contient (séparés par des virgules)</th><th>Types</th><th>Fréquence</th><th></th></tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in rules" :key="r.uid">
          <td class="num bxa-muted">{{ i + 1 }}</td>
          <td><input class="bxa-input" v-model="r.namesText" placeholder="tous les noms" :disabled="saving" /></td>
          <td>
            <select class="bxa-inline" v-model="r.category" :disabled="saving">
              <option value="">Tous les types</option>
              <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
            </select>
          </td>
          <td>
            <select class="bxa-inline" v-model="r.interval" :disabled="saving">
              <option v-for="o in intervalOptions(r.interval)" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </td>
          <td class="bxa-rule-actions">
            <button class="bxa-icon" type="button" title="Monter" :disabled="saving || i === 0" @click="move(i, -1)"><i class="md-icon md-icon-font">arrow_upward</i></button>
            <button class="bxa-icon" type="button" title="Descendre" :disabled="saving || i === rules.length - 1" @click="move(i, 1)"><i class="md-icon md-icon-font">arrow_downward</i></button>
            <button class="bxa-icon" type="button" title="Supprimer la règle" :disabled="saving" @click="rules.splice(i, 1)"><i class="md-icon md-icon-font">delete</i></button>
          </td>
        </tr>
        <tr class="bxa-rule-default"><td class="num bxa-muted">—</td><td colspan="2" class="bxa-muted">Tout le reste</td><td class="bxa-muted">Non supervisé</td><td></td></tr>
      </tbody>
    </table>
    <div class="bxa-empty bxa-small" v-else-if="!loading">
      Aucune règle : les nouveaux points ne sont pas supervisés.
      <button class="bxa-link" type="button" :disabled="saving" @click="suggest">Partir des règles proposées</button>
    </div>

    <div class="bxa-row bxa-mt">
      <md-button class="md-dense" :disabled="saving || loading" @click="add"><md-icon>add</md-icon> Ajouter une règle</md-button>
      <span class="bxa-spacer"></span>
      <span class="bxa-small bxa-muted" v-if="!dirty && !loading">Enregistré.</span>
      <md-button class="md-dense" v-if="dirty" :disabled="saving" @click="load">Annuler</md-button>
      <md-button class="md-raised md-primary md-dense" :disabled="saving || loading || !dirty" @click="save">{{ saving ? "Enregistrement…" : "Enregistrer les règles" }}</md-button>
    </div>
    <div class="bxa-small bxa-error" v-if="error">{{ error }}</div>
  </div>
</template>

<script>
import { PROFILE_CATEGORIES, intervalOptions } from "./profilePlan";
import { SUGGESTED_RULES, cleanRule, serializeRules, splitNames } from "./supervisionRules";

let uid = 0;
/** règle de l'éditeur : textes en une ligne, une seule famille (ou toutes) */
function toRow(rule) {
  const r = cleanRule(rule);
  return { uid: ++uid, namesText: r.names.join(", "), category: r.categories[0] || "", interval: r.interval };
}
function fromRow(row) {
  return { names: splitNames(row.namesText), categories: row.category ? [row.category] : [], interval: row.interval };
}

export default {
  name: "RulesCard",
  props: { store: { type: Object, required: true } },
  data() {
    this.CATEGORIES = PROFILE_CATEGORIES;
    return { rules: [], saved: "", loading: true, saving: false, error: "" };
  },
  computed: {
    dirty() {
      return serializeRules(this.rules.map(fromRow)) !== this.saved;
    },
  },
  created() {
    this.load();
  },
  methods: {
    intervalOptions,
    async load() {
      this.loading = true;
      this.error = "";
      try {
        const rules = await this.store.readSupervisionRules();
        this.rules = rules.map(toRow);
        this.saved = serializeRules(rules);
      } catch (e) {
        this.error = "Lecture des règles impossible : " + (e.message || e);
      } finally {
        this.loading = false;
      }
    },
    add() {
      this.rules.push(toRow({ names: [], categories: [], interval: "60000" }));
    },
    suggest() {
      this.rules = SUGGESTED_RULES.map(toRow);
    },
    move(i, delta) {
      const list = this.rules.slice();
      const [r] = list.splice(i, 1);
      list.splice(i + delta, 0, r);
      this.rules = list;
    },
    async save() {
      this.saving = true;
      this.error = "";
      try {
        const saved = await this.store.saveSupervisionRules(this.rules.map(fromRow));
        this.rules = saved.map(toRow);
        this.saved = serializeRules(saved);
      } catch (e) {
        this.error = "Enregistrement impossible : " + (e.message || e);
      } finally {
        this.saving = false;
      }
    },
  },
};
</script>

<style>
.bxa-rules { grid-column: 1 / -1; }
.bxa-rules h4 { margin: 0; }
.bxa-rules-table td { vertical-align: middle; }
.bxa-rules-table .bxa-input { width: 100%; }
.bxa-rule-actions { white-space: nowrap; text-align: right; }
.bxa-rule-actions .bxa-icon { background: none; border: 0; color: inherit; cursor: pointer; padding: 2px; opacity: 0.75; }
.bxa-rule-actions .bxa-icon:hover:not(:disabled) { opacity: 1; }
.bxa-rule-actions .bxa-icon:disabled { opacity: 0.25; cursor: default; }
.bxa-rule-actions .md-icon { font-size: 18px !important; }
.bxa-rule-default td { font-style: italic; }
</style>
