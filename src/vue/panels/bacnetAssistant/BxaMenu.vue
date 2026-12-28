<!-- Petit menu déroulant : bouton + liste flottante (position fixe : jamais coupée par un tableau qui défile). -->
<template>
  <span class="bxa-menu" @click.stop>
    <button ref="trigger" type="button" class="bxa-menu-btn" :class="btnClass" :title="title" :aria-expanded="String(open)" :disabled="disabled" @click="toggle">
      <slot name="trigger"><i class="md-icon md-icon-font md-theme-default">more_horiz</i></slot>
    </button>
    <div v-if="open" class="bxa-menu-pop" :style="pos" role="menu" @click="onPick">
      <slot></slot>
    </div>
  </span>
</template>

<script>
export default {
  name: "BxaMenu",
  props: {
    title: { type: String, default: "" },
    btnClass: { type: [String, Object, Array], default: "" },
    disabled: { type: Boolean, default: false },
    keepOpen: { type: Boolean, default: false }, // menu à cases à cocher : reste ouvert après un choix
  },
  data() {
    return { open: false, pos: {} };
  },
  methods: {
    toggle() {
      if (this.open) return this.close();
      const r = this.$refs.trigger.getBoundingClientRect();
      const below = window.innerHeight - r.bottom > 260;
      this.pos = Object.assign({ right: Math.max(4, window.innerWidth - r.right) + "px" }, below ? { top: r.bottom + 4 + "px" } : { bottom: window.innerHeight - r.top + 4 + "px" });
      this.open = true;
      document.addEventListener("mousedown", this.onOutside, true);
      document.addEventListener("keydown", this.onKey, true);
      window.addEventListener("scroll", this.close, true);
    },
    close() {
      if (!this.open) return;
      this.open = false;
      document.removeEventListener("mousedown", this.onOutside, true);
      document.removeEventListener("keydown", this.onKey, true);
      window.removeEventListener("scroll", this.close, true);
    },
    onOutside(e) {
      if (!this.$el.contains(e.target)) this.close();
    },
    onKey(e) {
      if (e.key === "Escape") this.close();
    },
    onPick(e) {
      if (!this.keepOpen && e.target.closest("button")) this.close();
    },
  },
  beforeDestroy() {
    this.close();
  },
};
</script>

<style>
.bxa-menu { position: relative; display: inline-flex; }
.bxa-menu-btn { display: inline-flex; align-items: center; gap: 4px; background: none; border: 0; border-radius: 4px; padding: 3px 5px; color: inherit; font: inherit; cursor: pointer; }
.bxa-menu-btn:hover, .bxa-menu-btn[aria-expanded="true"] { background: var(--bxa-hover, rgba(255, 255, 255, 0.08)); }
.bxa-menu-btn:disabled { opacity: 0.4; cursor: default; }
.bxa-menu-btn .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; color: inherit !important; margin: 0; }
.bxa-menu-pop {
  position: fixed; z-index: 1000; min-width: 210px; max-height: 60vh; overflow: auto; padding: 4px 0;
  background: #383838; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 6px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  font-size: 13px; color: #fff; text-align: left;
}
.bxa-menu-pop > button, .bxa-menu-pop > label {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 14px; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; white-space: nowrap;
}
.bxa-menu-pop > button:hover, .bxa-menu-pop > label:hover { background: rgba(255, 255, 255, 0.08); }
.bxa-menu-pop > button:disabled { opacity: 0.4; cursor: default; }
.bxa-menu-pop > button.on::after { content: "✓"; margin-left: auto; color: var(--bxa-accent, #448aff); }
.bxa-menu-pop .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; color: rgba(255, 255, 255, 0.7) !important; margin: 0; }
.bxa-menu-pop hr { border: 0; border-top: 1px solid rgba(255, 255, 255, 0.12); margin: 4px 0; }
.bxa-menu-head { padding: 6px 14px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: rgba(255, 255, 255, 0.55); }
</style>
