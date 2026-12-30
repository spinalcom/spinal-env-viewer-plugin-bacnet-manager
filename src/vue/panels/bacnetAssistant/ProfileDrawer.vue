<template>
  <aside :class="inline ? 'bxa-profile-inline' : 'bxa-drawer bxa-drawer-wide'" v-if="device">
    <div class="bxa-drawer-head" v-if="!inline">
      <div>
        <b>Profil de supervision</b>
        <div class="bxa-muted bxa-small">« {{ device.name || "(sans nom)" }} » #{{ device.deviceId }} · {{ rows.length }} objets</div>
      </div>
      <md-button class="md-icon-button md-dense" :disabled="busy" @click="$emit('close')"><md-icon>close</md-icon></md-button>
    </div>

    <div class="bxa-drawer-body bxa-prof-body">
      <div class="bxa-empty" v-if="!loading && !points.length">
        Aucun objet dans le graphe pour cet automate.<br />Récupérez d'abord ses variables (« Récupérer les variables »).
      </div>
      <div class="bxa-empty" v-else-if="loading">Chargement du profil…</div>

      <template v-else-if="!result">
        <!-- profil cible -->
        <div class="bxa-card">
          <label class="bxa-label">Profil
            <select class="bxa-input" v-model="target" :disabled="busy">
              <option value="">Nouveau profil</option>
              <option v-for="p in profiles" :key="p.id" :value="p.id">{{ profileLabel(p) }}</option>
            </select>
          </label>
          <label class="bxa-label" v-if="!target">Nom du nouveau profil
            <input class="bxa-input" v-model.trim="name" :disabled="busy" />
          </label>
          <div class="bxa-small bxa-warn-text" v-if="!target && nameTaken">Un profil porte déjà ce nom : un second profil du même nom sera créé.</div>
          <div class="bxa-small bxa-muted" v-if="!linkedId">L'automate n'a pas de profil : il sera lié au profil enregistré.</div>
          <div class="bxa-small bxa-warn-text" v-else-if="target !== linkedId">Le profil lié actuellement (« {{ linkedName }} ») sera remplacé par celui-ci.</div>
          <div class="bxa-small bxa-warn-text" v-if="targetProfile && sharedWith > 0">Profil partagé avec {{ sharedWith }} autre(s) automate(s) : les fréquences s'appliquent à tous.</div>
          <div class="bxa-small bxa-warn-text" v-if="foreignAuto">Profil automatique d'un autre automate : l'organ ne le complétera pas avec les nouveaux objets de celui-ci.</div>
          <div class="bxa-small bxa-muted" v-else-if="auto">Chaque point a sa propre fréquence. Les objets lus plus tard sur l'automate sont ajoutés au profil par l'organ, sans être supervisés.</div>
          <div class="bxa-small bxa-warn-text" v-if="hadFamilies">Ce profil avait des fréquences par famille : elles sont reprises point par point, et les familles ne seront plus utilisées après l'enregistrement.</div>
        </div>

        <!-- automates identiques : même profil partagé -->
        <div class="bxa-card bxa-twins" v-if="identical.length">
          <div class="bxa-row">
            <h4>{{ identical.length }} automate(s) identique(s)</h4>
            <span class="bxa-small bxa-muted" :title="identical.map((d) => d.name || '#' + d.deviceId).join(', ')">mêmes objets, mêmes noms : {{ twinsPreview }}</span>
          </div>
          <template v-if="linkedId && target === linkedId">
            <div class="bxa-small bxa-warn-text" v-if="unsaved">Modifications non enregistrées : enregistrez-les d'abord, sinon les automates identiques recevront le profil tel qu'il est enregistré.</div>
            <div class="bxa-row bxa-wrap" v-if="!shareOpen">
              <md-button class="md-dense" :disabled="busy || sharing" @click="openShare"><md-icon>call_split</md-icon> Appliquer ce profil à ces automates…</md-button>
            </div>
            <div v-else class="bxa-share">
              <div class="bxa-share-list">
                <label v-for="d in identical" :key="d.id" class="bxa-share-item" :class="{ done: sharesProfile(d) }">
                  <input type="checkbox" :checked="sharesProfile(d) || !!shareSel[d.id]" :disabled="sharing || sharesProfile(d)" @change="$set(shareSel, d.id, $event.target.checked)" />
                  <span>{{ d.name || "(sans nom)" }}</span>
                  <small class="bxa-muted">#{{ d.deviceId }} · {{ d.networkName }}</small>
                  <small v-if="sharesProfile(d)" class="bxa-ok-text">déjà lié</small>
                  <small v-else-if="currentProfileOf(d)" class="bxa-warn-text" :title="'Profil lié actuellement : ' + currentProfileOf(d)">remplace « {{ currentProfileOf(d) }} »</small>
                </label>
              </div>
              <label class="bxa-small"><input type="checkbox" v-model="shareStart" :disabled="sharing" /> Démarrer la supervision (historique « {{ timeSeriesLabel }} »)</label>
              <div class="bxa-row">
                <md-button class="md-raised md-primary md-dense" :disabled="sharing || !shareIds.length" @click="share">{{ sharing ? "Liaison…" : `Lier ${shareIds.length} automate(s)` }}</md-button>
                <md-button class="md-dense" :disabled="sharing" @click="shareOpen = false">Annuler</md-button>
              </div>
            </div>
            <label class="bxa-small bxa-template">
              <input type="checkbox" :checked="isTemplate" :disabled="busy || templateBusy" @change="setTemplate($event.target.checked)" />
              Modèle pour les automates identiques : l'organ liera ce profil à ceux qu'il lira plus tard
            </label>
          </template>
          <div class="bxa-small bxa-muted" v-else>Enregistrez d'abord le profil de cet automate pour l'appliquer aux automates identiques.</div>
        </div>

        <!-- points -->
        <div class="bxa-card">
          <div class="bxa-row bxa-prof-head">
            <h4>Points</h4>
            <span class="bxa-spacer"></span>
            <span class="bxa-small bxa-muted" v-if="!busy && !dirty && target && target === linkedId">Aucune modification.</span>
            <md-button class="md-raised md-primary md-dense" :disabled="busy || !rows.length || (!target && !name)" @click="save(false)">
              <md-icon>save</md-icon> {{ busy ? "Enregistrement…" : saveLabel }}
            </md-button>
          </div>
          <div class="bxa-progress" v-if="busy"><div :style="{ width: progress + '%' }"></div></div>
          <div class="bxa-small bxa-muted" v-if="busy">Enregistrement du profil… {{ done }}/{{ doneTotal }}</div>
          <div class="bxa-small bxa-error" v-if="error">{{ error }}</div>
          <div class="bxa-toolbar bxa-wrap">
            <search-box v-model="filter" placeholder="Filtrer (nom, objet)…" />
            <select class="bxa-inline" v-model="typeFilter">
              <option value="">Tous les types</option>
              <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
            </select>
            <select class="bxa-inline" v-model="stateFilter">
              <option value="">Tous</option>
              <option value="on">Supervisés</option>
              <option value="off">Non supervisés</option>
              <option value="sel">Sélectionnés</option>
            </select>
          </div>

          <!-- actions groupées sur la sélection -->
          <!-- sans sélection, les fréquences s'appliquent à tous les points affichés (filtre compris) -->
          <div class="bxa-bulk" :class="{ empty: !targetKeys.length }">
            <span class="bxa-bulk-count" v-if="selectedCount"><b>{{ selectedCount }}</b> sélectionné(s)</span>
            <span class="bxa-bulk-count" v-else :title="'Aucune sélection : la fréquence s\'applique aux ' + shown.length + ' points affichés'"><b>{{ shown.length }}</b> point(s) affiché(s)</span>
            <button v-for="q in QUICK" :key="q.value" class="bxa-chip" :disabled="busy || !targetKeys.length" @click="applySelected(q.value)">{{ q.label }}</button>
            <select class="bxa-inline" :disabled="busy || !targetKeys.length" value="" @change="applySelected($event.target.value); $event.target.value = ''">
              <option value="">Autre…</option>
              <option v-for="o in OTHER" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <button class="bxa-chip" :disabled="busy || !targetKeys.length || !rules.length" :title="rules.length ? 'Fréquences données par les règles de supervision du site (onglet Organ)' : 'Aucune règle de supervision : définissez-les dans l\'onglet Organ'" @click="applyRules">Règles du site</button>
            <button v-if="template" class="bxa-chip" :disabled="busy || !targetKeys.length" :title="template.help" @click="applyTemplate">Modèle {{ template.label }}</button>
            <span class="bxa-custom">
              <input class="bxa-input" type="number" min="1" step="1" v-model.number="customValue" :disabled="busy || !targetKeys.length" placeholder="ex. 45" @keyup.enter="applyCustom" />
              <select class="bxa-inline" v-model="customUnit" :disabled="busy || !targetKeys.length">
                <option value="1000">s</option>
                <option value="60000">min</option>
                <option value="3600000">h</option>
              </select>
              <button class="bxa-chip" :disabled="busy || !targetKeys.length || !customMs" :title="customMs ? 'Appliquer ' + fmt(customMs) : 'Intervalle personnalisé'" @click="applyCustom">Appliquer</button>
            </span>
            <button class="bxa-link" v-if="selectedCount" :disabled="busy" @click="clearSelection">désélectionner</button>
          </div>

          <div class="bxa-prof-table" ref="scroller" @scroll="onScroll">
            <table class="bxa-table">
              <colgroup><col style="width: 34px" /><col style="width: 96px" /><col /><col style="width: 170px" /></colgroup>
              <thead>
                <tr>
                  <th class="bxa-pcheck"><input type="checkbox" :checked="allShownSelected" :indeterminate.prop="someShownSelected && !allShownSelected" :disabled="busy || !shown.length" :title="'Sélectionner les ' + shown.length + ' points affichés'" @change="selectShown($event.target.checked)" /></th>
                  <th>Objet</th><th>Nom</th><th>Fréquence</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="view.start" :style="{ height: view.start * ROW_H + 'px' }" class="bxa-spacer"><td colspan="4"></td></tr>
                <ProfileRow
                  v-for="(r, i) in view.rows"
                  :key="r.key"
                  :row="r"
                  :index="view.start + i"
                  :value="settings[r.key]"
                  :selected="!!selected[r.key]"
                  :disabled="busy"
                  @select="select"
                  @set="set"
                />
                <tr v-if="view.after" :style="{ height: view.after * ROW_H + 'px' }" class="bxa-spacer"><td colspan="4"></td></tr>
              </tbody>
            </table>
            <div class="bxa-empty" v-if="!shown.length">Aucun point ne correspond au filtre.</div>
          </div>
          <p class="bxa-small bxa-muted">Sans sélection, une fréquence s'applique à tous les points affichés : filtrez (ex. « Entrées ») puis cliquez « 1 min ». Cliquez sur une ligne pour la sélectionner, Maj + clic pour une plage.</p>
          <p class="bxa-small bxa-muted" v-if="counts.unsupported">{{ counts.unsupported }} objet(s) d'un type non géré par les profils ne sont pas repris.</p>
          <p class="bxa-small"><b>{{ summary.on }}</b> point(s) supervisé(s) sur {{ rows.length }}<span v-if="summary.parts.length"> ({{ summary.parts.join(", ") }})</span>.<span class="bxa-muted"> Les points non supervisés restent dans le profil (liaison BIM) sans être lus.</span></p>
        </div>

      </template>

      <div class="bxa-card" v-else>
        <h4>{{ result.created ? "Profil créé" : "Profil enregistré" }}</h4>
        <p>
          {{ result.supervised }} point(s) supervisé(s) sur {{ result.total }}.
          <span v-if="!result.created">{{ result.changed }} point(s) modifié(s)<span v-if="result.added">, {{ result.added }} ajouté(s) au profil</span>.</span>
        </p>
        <p class="bxa-small bxa-muted" v-if="result.linked">Le profil est maintenant lié à l'automate.</p>
        <p class="bxa-small" v-if="start && monitored"><b>Supervision démarrée</b> (historique « {{ timeSeriesLabel }} »).</p>
        <p class="bxa-small bxa-muted" v-else-if="monitored">La supervision est en cours : l'organ applique le nouveau profil sans redémarrer l'automate.</p>
        <p class="bxa-small bxa-muted" v-else>Supervision arrêtée : démarrez-la {{ inline ? "avec ▶ en haut" : "depuis l'onglet Supervision" }}.</p>
        <md-button class="md-dense" @click="$emit('close')">{{ inline ? "Voir les points" : "Fermer" }}</md-button>
        <md-button class="md-dense" v-if="inline" @click="init">Modifier à nouveau</md-button>
        <md-button class="md-dense md-primary" v-if="identical.length" @click="shareAfterSave"><md-icon>call_split</md-icon> Appliquer aux {{ identical.length }} automate(s) identique(s)…</md-button>
      </div>
    </div>
  </aside>
</template>

<script>
import SearchBox from "./SearchBox.vue";
import { matcher, newSearch } from "./search";
import { countByCategory, defaultProfileName, intervalKey, intervalLabel, usesFamilies, NO_FAMILY_INTERVALS, PROFILE_CATEGORIES, PROFILE_INTERVALS, PROFILE_OBJECT_TYPES } from "./profilePlan";
import { objectType } from "./store";
import ProfileRow from "./ProfileRow.vue";
import { ruleIntervalFor } from "./supervisionRules";
import { templateFor, templateIntervalFor } from "./profileTemplates";
import { savedTimeSeries, timeSeriesLabel } from "./prefs";

const ROW_H = 30; // hauteur fixe d'une ligne (px) : seules les lignes visibles sont dessinées
const OVERSCAN = 12; // lignes dessinées en plus au-dessus et au-dessous de la zone visible
const QUICK = [
  { value: "60000", label: "1 min" },
  { value: "300000", label: "5 min" },
  { value: "COV", label: "COV" },
  { value: "0", label: "Non supervisé" },
];
const OTHER = PROFILE_INTERVALS.map((i) => ({ value: intervalKey(i.value), label: i.label })).filter((o) => !QUICK.some((q) => q.value === o.value));

export default {
  name: "ProfileDrawer",
  components: { SearchBox, ProfileRow },
  props: {
    store: { type: Object, required: true },
    deviceId: { type: String, default: "" },
    inline: { type: Boolean, default: false }, // affiché dans l'onglet « Profil » de l'automate, et non en tiroir
  },
  data() {
    this.CATEGORIES = PROFILE_CATEGORIES;
    this.QUICK = QUICK;
    this.OTHER = OTHER;
    this.ROW_H = ROW_H;
    return {
      loading: false,
      profiles: [],
      linkedId: "",
      target: "",
      name: "",
      settings: {}, // clé `${typeId}_${instance}` -> clé d'intervalle : "0", "COV" ou ms (texte)
      selected: {}, // clé -> true
      lastIndex: -1, // dernière ligne cliquée (sélection par plage)
      saved: "", // état enregistré (pour « aucune modification »)
      present: {}, // clés présentes dans le profil cible
      hadFamilies: false, // profil cible avec fréquences par famille (converties point par point)
      appliedFor: null, // profil cible dont l'éditeur affiche les réglages
      filter: newSearch(),
      typeFilter: "",
      stateFilter: "",
      customValue: null,
      customUnit: "60000",
      scrollTop: 0,
      viewHeight: 480,
      start: false,
      busy: false,
      done: 0,
      doneTotal: 0,
      error: "",
      result: null,
      rules: [], // règles de supervision du site
      shareOpen: false,
      shareSel: {}, // automates identiques cochés
      shareStart: true,
      sharing: false,
      templateBusy: false,
    };
  },
  computed: {
    device() {
      return this.store.device(this.deviceId);
    },
    points() {
      return this.store.state.points[this.deviceId] || [];
    },
    counts() {
      return countByCategory(this.points);
    },
    /** points repris dans un profil (type géré, instance valide), sans doublon */
    rows() {
      const seen = new Set();
      const rows = [];
      for (const p of this.points) {
        const typeId = Number(p.typeId);
        const instance = Number(p.instance);
        const def = PROFILE_OBJECT_TYPES[typeId];
        if (!def || !Number.isInteger(instance) || instance < 0) continue;
        const key = `${typeId}_${instance}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(Object.freeze({ key, typeId, instance, name: p.name || "", category: def.category, short: objectType(typeId).short, isNew: !!this.target && !this.present[key] }));
      }
      return Object.freeze(rows);
    },
    shown() {
      const match = matcher(this.filter);
      const settings = this.settings;
      const selected = this.selected;
      return this.rows.filter(
        (r) =>
          (!this.typeFilter || r.category === this.typeFilter) &&
          (!this.stateFilter ||
            (this.stateFilter === "sel" ? !!selected[r.key] : (this.stateFilter === "on") === (settings[r.key] !== "0"))) &&
          match(r.name, `${r.short}${r.instance}`),
      );
    },
    /** lignes visibles (et une marge) ; espaces vides au-dessus et au-dessous pour garder la hauteur de défilement */
    view() {
      const total = this.shown.length;
      const first = Math.max(0, Math.floor(this.scrollTop / ROW_H) - OVERSCAN);
      const last = Math.min(total, Math.ceil((this.scrollTop + this.viewHeight) / ROW_H) + OVERSCAN);
      return { start: first, after: Math.max(0, total - last), rows: this.shown.slice(first, last) };
    },
    selectedCount() {
      return Object.keys(this.selected).length;
    },
    /** points visés par les actions groupées : la sélection, sinon tous les points affichés */
    targetKeys() {
      return this.selectedCount ? Object.keys(this.selected) : this.shown.map((r) => r.key);
    },
    timeSeriesLabel() {
      return timeSeriesLabel(savedTimeSeries());
    },
    monitored() {
      return !!(this.store.state.monitoring[this.deviceId] || {}).monitored;
    },
    allShownSelected() {
      return this.shown.length > 0 && this.shown.every((r) => this.selected[r.key]);
    },
    someShownSelected() {
      return this.shown.some((r) => this.selected[r.key]);
    },
    customMs() {
      const v = Number(this.customValue);
      return Number.isFinite(v) && v > 0 ? Math.round(v * Number(this.customUnit)) : 0;
    },
    targetProfile() {
      return this.profiles.find((p) => p.id === this.target);
    },
    linkedName() {
      const p = this.profiles.find((x) => x.id === this.linkedId);
      return p ? p.name : "";
    },
    /** profil automatique (nouveau profil compris) : tenu à jour par l'organ */
    auto() {
      return !this.target || !!(this.targetProfile && this.targetProfile.auto);
    },
    foreignAuto() {
      const p = this.targetProfile;
      return !!(p && p.auto && p.owner && p.owner !== this.deviceId);
    },
    /** autres automates liés au profil cible */
    sharedWith() {
      if (!this.targetProfile) return 0;
      return this.targetProfile.shared - (this.target === this.linkedId ? 1 : 0);
    },
    nameTaken() {
      return this.profiles.some((p) => p.name === this.name);
    },
    summary() {
      const counts = new Map();
      let on = 0;
      for (const r of this.rows) {
        const key = this.settings[r.key];
        if (!key || key === "0") continue;
        on++;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      const order = (k) => (k === "COV" ? -1 : Number(k));
      const parts = Array.from(counts.entries())
        .sort((a, b) => order(a[0]) - order(b[0]))
        .map(([k, n]) => `${n} à ${this.fmt(k)}`);
      return { on, parts };
    },
    /** réglages modifiés depuis la lecture du profil */
    unsaved() {
      return !!this.saved && this.snapshot() !== this.saved;
    },
    dirty() {
      return this.hadFamilies || this.snapshot() !== this.saved;
    },
    saveLabel() {
      if (!this.target) return "Créer et lier le profil";
      return this.target === this.linkedId ? "Enregistrer" : "Enregistrer et lier";
    },
    /** automates de l'organ ayant exactement les mêmes objets */
    identical() {
      return this.store.identicalDevices(this.deviceId);
    },
    /** modèle de fréquences pour cette famille d'automates */
    template() {
      return templateFor(this.device, this.points);
    },
    twinsPreview() {
      const names = this.identical.map((d) => d.name || "#" + d.deviceId);
      return names.slice(0, 4).join(", ") + (names.length > 4 ? ` +${names.length - 4}` : "");
    },
    shareIds() {
      return this.identical.filter((d) => this.shareSel[d.id] && !this.sharesProfile(d)).map((d) => d.id);
    },
    isTemplate() {
      const p = this.profiles.find((x) => x.id === this.linkedId);
      return !!(p && p.template);
    },
    progress() {
      return this.doneTotal ? Math.round((100 * this.done) / this.doneTotal) : 0;
    },
  },
  watch: {
    deviceId: {
      immediate: true,
      handler() {
        this.init();
      },
    },
    target(id) {
      if (id === this.appliedFor) return; // déjà chargé (ouverture du tiroir)
      this.loadTarget(id);
    },
    // nouveau filtre : retour en haut de la liste
    filter() {
      this.scrollToTop();
    },
    typeFilter() {
      this.scrollToTop();
    },
    stateFilter() {
      this.scrollToTop();
    },
    loading(now) {
      if (!now) this.$nextTick(this.measure);
    },
  },
  mounted() {
    window.addEventListener("resize", this.measure);
  },
  beforeDestroy() {
    window.removeEventListener("resize", this.measure);
  },
  methods: {
    fmt(value) {
      return intervalLabel(value);
    },
    profileLabel(p) {
      const others = p.shared - (p.id === this.linkedId ? 1 : 0);
      return `${p.name}${p.id === this.linkedId ? " (lié)" : ""}${p.auto ? " · auto" : ""}${others > 0 ? ` · ${others} autre(s) automate(s)` : ""}`;
    },
    measure() {
      const el = this.$refs.scroller;
      if (el) this.viewHeight = el.clientHeight || this.viewHeight;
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
    set(key, value) {
      this.$set(this.settings, key, intervalKey(value));
    },
    /** sélection d'une ligne (index dans la liste filtrée) ; Maj : toute la plage depuis la ligne précédente */
    select(index, on, range) {
      const rows = this.shown;
      const from = range && this.lastIndex >= 0 ? Math.min(this.lastIndex, index) : index;
      const to = range && this.lastIndex >= 0 ? Math.max(this.lastIndex, index) : index;
      const next = Object.assign({}, this.selected);
      for (let i = from; i <= to && i < rows.length; i++) {
        if (on) next[rows[i].key] = true;
        else delete next[rows[i].key];
      }
      this.selected = next;
      this.lastIndex = index;
    },
    selectShown(on) {
      const next = Object.assign({}, this.selected);
      for (const r of this.shown) {
        if (on) next[r.key] = true;
        else delete next[r.key];
      }
      this.selected = next;
      this.lastIndex = -1;
    },
    clearSelection() {
      this.selected = {};
      this.lastIndex = -1;
    },
    /** fréquence donnée à tous les points sélectionnés (une seule mise à jour de l'affichage) */
    applySelected(value) {
      if (value === "" || value === undefined || value === null) return;
      const key = intervalKey(value);
      const next = Object.assign({}, this.settings);
      for (const k of this.targetKeys) next[k] = key;
      this.settings = next;
    },
    /** fréquences des règles du site pour les points visés (sélection, sinon points affichés) */
    applyRules() {
      if (this.rules.length) this.applyByName((r) => ruleIntervalFor(this.rules, r));
    },
    applyTemplate() {
      this.applyByName((r) => templateIntervalFor(this.template, r));
    },
    applyByName(intervalFor) {
      const byKey = new Map(this.rows.map((r) => [r.key, r]));
      const next = Object.assign({}, this.settings);
      for (const k of this.targetKeys) {
        const r = byKey.get(k);
        if (r) next[k] = intervalFor(r);
      }
      this.settings = next;
    },
    /** profil lié à un automate identique (connu si l'automate est affiché) */
    currentProfileOf(d) {
      const m = this.store.state.monitoring[d.id];
      return m ? m.profile : "";
    },
    sharesProfile(d) {
      return !!this.linkedName && this.currentProfileOf(d) === this.linkedName;
    },
    async shareAfterSave() {
      await this.init();
      if (this.linkedId) this.openShare();
    },
    openShare() {
      const sel = {};
      this.identical.forEach((d) => (sel[d.id] = !this.sharesProfile(d)));
      this.shareSel = sel;
      this.shareOpen = true;
    },
    async share() {
      this.sharing = true;
      try {
        await this.store.shareProfile(this.linkedId, this.shareIds, { start: this.shareStart, timeSeries: savedTimeSeries() });
        this.profiles = await this.store.listProfiles().catch(() => this.profiles);
        this.shareOpen = false;
      } catch (e) {
        console.error(e);
        this.error = "Liaison impossible : " + (e.message || e);
      } finally {
        this.sharing = false;
      }
    },
    async setTemplate(enabled) {
      this.templateBusy = true;
      try {
        this.store.setProfileTemplate(this.linkedId, enabled, this.store.signatureOf(this.deviceId));
        const p = this.profiles.find((x) => x.id === this.linkedId);
        if (p) p.template = enabled;
      } catch (e) {
        this.error = e.message || String(e);
      } finally {
        this.templateBusy = false;
      }
    },
    applyCustom() {
      if (this.customMs && this.targetKeys.length) this.applySelected(this.customMs);
    },
    snapshot() {
      return JSON.stringify([this.target, this.rows.map((r) => this.settings[r.key])]);
    },
    async init() {
      Object.assign(this, { shareOpen: false, loading: true, appliedFor: "", profiles: [], linkedId: "", target: "", name: defaultProfileName(this.device), result: null, error: "", busy: false, done: 0, filter: newSearch(), selected: {}, lastIndex: -1 });
      const id = this.deviceId;
      if (!id) return;
      try {
        if (!this.store.state.points[id]) await this.store.loadPoints(id);
        const [profiles, current, rules] = await Promise.all([this.store.listProfiles().catch(() => []), this.store.readProfileSupervision(id), this.store.readSupervisionRules().catch(() => [])]);
        this.rules = rules;
        // profil des automates identiques affichés (« déjà lié », « remplace … »)
        const twins = this.store.identicalDevices(id).map((d) => d.id).filter((x) => this.store.device(x) && !this.store.state.monitoring[x]);
        if (twins.length) this.store.loadMonitoring(twins);
        if (id !== this.deviceId) return;
        this.profiles = profiles;
        this.linkedId = current.profile ? current.profile.id : "";
        this.target = this.linkedId;
        this.apply(current);
      } catch (e) {
        console.error(e);
        this.error = "Lecture du profil impossible : " + (e.message || e);
      } finally {
        this.loading = false;
      }
    },
    async loadTarget(profileId) {
      this.error = "";
      if (!profileId) return this.apply({ profile: null, points: {} });
      this.loading = true;
      try {
        const data = await this.store.readProfileSupervision(this.deviceId, profileId);
        if (profileId === this.target) this.apply(data);
      } catch (e) {
        console.error(e);
        this.error = "Lecture du profil impossible : " + (e.message || e);
      } finally {
        this.loading = false;
      }
    },
    /**
     * Pré-remplit l'éditeur depuis la supervision d'un profil ({ profile, points }). Pas de notion de famille :
     * chaque point reçoit sa fréquence réelle ; un nouveau profil part de « non supervisé » partout.
     */
    apply({ profile, points }) {
      const present = {};
      Object.keys(points || {}).forEach((k) => (present[k] = true));
      this.present = present;
      this.hadFamilies = usesFamilies(profile);
      const settings = {};
      for (const r of this.rows) {
        const sup = points[r.key];
        settings[r.key] = !profile || !sup ? "0" : intervalKey(sup.override || sup.interval);
      }
      this.settings = settings;
      this.selected = {};
      this.lastIndex = -1;
      this.appliedFor = this.target;
      this.saved = profile ? this.snapshot() : "";
      this.scrollToTop();
    },
    async save(start) {
      this.start = !!start;
      this.busy = true;
      this.error = "";
      this.done = 0;
      this.doneTotal = this.rows.length;
      try {
        const settings = {};
        for (const r of this.rows) settings[r.key] = intervalKey(this.settings[r.key]);
        // profil automatique (nouveau compris) : plus de famille, les objets découverts plus tard ne sont pas supervisés
        const intervals = this.auto ? { ...NO_FAMILY_INTERVALS } : undefined;
        this.result = await this.store.saveProfile(this.deviceId, {
          profileId: this.target || undefined,
          name: this.name,
          settings,
          intervals,
          startMonitoring: this.start,
          timeSeries: savedTimeSeries(),
          onProgress: (done, total) => Object.assign(this, { done, doneTotal: total || this.doneTotal }),
        });
      } catch (e) {
        console.error(e);
        this.error = "Enregistrement impossible : " + (e.message || e);
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style>
.bxa-drawer.bxa-drawer-wide { width: min(720px, 100%); }
.bxa-profile-inline { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.bxa-profile-inline > .bxa-drawer-body { padding: 0 2px 0 0; }
.bxa-drawer-body .bxa-card h4 { margin: 0 0 6px; }
.bxa-drawer-body .bxa-card { margin-bottom: 10px; }
.bxa-prof-head { margin-bottom: 6px; }
.bxa-prof-head h4 { margin: 0 !important; }
.bxa-toolbar.bxa-wrap { flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.bxa-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 8px; margin-bottom: 6px; border: 1px solid var(--bxa-line); border-radius: 4px; background: rgba(68, 138, 255, 0.08); }
.bxa-bulk.empty { background: none; opacity: 0.75; }
.bxa-bulk-count { margin-right: 4px; }
.bxa-chip { font: inherit; font-size: 12px; padding: 3px 9px; border-radius: 12px; border: 1px solid var(--bxa-line); background: rgba(255, 255, 255, 0.04); color: inherit; cursor: pointer; }
.bxa-chip:hover:not(:disabled) { border-color: var(--bxa-accent, #448aff); }
.bxa-chip:disabled { opacity: 0.45; cursor: default; }
.bxa-twins h4 { margin: 0 8px 0 0; }
.bxa-share { margin: 6px 0; }
.bxa-share-list { max-height: 180px; overflow: auto; border: 1px solid var(--bxa-line); border-radius: 4px; padding: 4px 6px; margin-bottom: 6px; }
.bxa-share-item { display: flex; align-items: center; gap: 8px; padding: 2px 0; cursor: pointer; }
.bxa-share-item.done { opacity: 0.7; cursor: default; }
.bxa-template { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.bxa-custom { display: inline-flex; align-items: center; gap: 4px; }
.bxa-custom input.bxa-input { width: 68px; }
.bxa-prof-table { height: 50vh; min-height: 240px; overflow: auto; border: 1px solid var(--bxa-line); border-radius: 4px; contain: strict; }
.bxa-prof-table .bxa-table { table-layout: fixed; width: 100%; }
.bxa-prof-table .bxa-table thead th { position: sticky; top: 0; z-index: 1; background: #2b2b2b; }
.bxa-prof-table .bxa-table td { padding: 0 6px; }
.bxa-prof-table .bxa-table th { padding: 0 6px; height: 30px; }
.bxa-prof-table tr.bxa-prow { height: 30px; cursor: pointer; }
.bxa-prof-table tr.bxa-prow td { height: 30px; }
.bxa-prof-table tr.bxa-spacer td { padding: 0; border: 0; }
.bxa-prof-table tr.bxa-sel td { background: rgba(68, 138, 255, 0.14); }
.bxa-prof-table tr.bxa-off td:nth-child(2), .bxa-prof-table tr.bxa-off td:nth-child(3) { opacity: 0.6; }
.bxa-prof-table .bxa-pcheck { text-align: center; }
.bxa-prof-table .bxa-sup { width: 100%; }
.bxa-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
