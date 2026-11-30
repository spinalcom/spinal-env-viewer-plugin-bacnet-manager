<!--
Copyright 2021 SpinalCom - www.spinalcom.com

This file is part of SpinalCore.

Please read all of the following terms and conditions
of the Free Software license Agreement ("Agreement")
carefully.

This Agreement is a legally binding contract between
the Licensee (as defined below) and SpinalCom that
sets forth the terms and conditions that govern your
use of the Program. By installing and/or using the
Program, you agree to abide by all the terms and
conditions stated or referenced herein.

If you do not agree to abide by these terms and
conditions, do not demonstrate your acceptance and do
not install or use the Program.
You should have received a copy of the license along
with this file. If not, see
<http://resources.spinalcom.com/licenses.pdf>.
-->

<template>
  <div class="device" :class="stateClass">
    <div class="device-name" v-tooltip="device.getName().get()">
      {{ device.getName().get() }}
    </div>

    <div class="device-state" :class="stateClass" role="status" aria-live="polite">
      <span class="status-dot" aria-hidden="true"></span>
      <span>{{ state }}</span>
    </div>

    <div class="device-actions">
      <md-button class="md-icon-button md-dense md-primary" aria-label="Start monitoring" v-tooltip="'Start monitoring'"
        :disabled="disabledStart()" @click="startMonitoring">
        <md-icon>play_arrow</md-icon>
      </md-button>

      <md-button class="md-icon-button md-dense" aria-label="Restart monitoring" v-tooltip="'Restart monitoring'"
        :disabled="disabledRestart()" @click="restartMonitoring">
        <md-icon>replay</md-icon>
      </md-button>

      <md-button class="md-icon-button md-dense md-accent" aria-label="Stop monitoring" v-tooltip="'Stop monitoring'"
        :disabled="disabledStop()" @click="stopMonitoring">
        <md-icon>stop</md-icon>
      </md-button>
    </div>

    <md-field class="time-series-select" md-inline>
      <label>Time series mode</label>
      <md-select v-model="timeSeriesMode" aria-label="Time series mode" @input="onTimeSeriesInput">
        <md-option v-for="option in TIME_SERIES_OPTIONS" :key="option.value" :value="option.value">
          {{ option.label }}
        </md-option>
      </md-select>
    </md-field>
  </div>
</template>

<script>
import utilities from "../../../js/utilities";
import {
  getTimeSeriesMode,
  TIME_SERIES_MODES,
  TIME_SERIES_OPTIONS,
  TIME_SERIES_VALUES,
} from "../../../js/timeSeriesModes";
import {
  getMonitoringActionState,
  isListenerMonitored,
} from "../../../js/monitoringActionState";

export default {
  name: "deviceMonitoring",
  props: {
    device: { required: true },
    context: { required: true },
    graph: { required: true },
    profile: { required: true },
    network: { required: true },
    organ: { required: true },
  },
  data() {
    this.TIME_SERIES_OPTIONS = TIME_SERIES_OPTIONS;

    return {
      timeSeriesMode: TIME_SERIES_MODES.none,
      listenerModel: undefined,
      activeProfile: this.profile,
    };
  },
  async created() {
    this.listenerModel = await utilities.getListenerModel(this.device);

    // Monitoring without a profile is invalid: stop any existing listener and
    // keep the missing-profile state visible instead of using a stale pointer.
    if (this.profileMissing) this.stopMonitoring();

    if (this.listenerModel && this.listenerModel.saveTimeSeries) {
      this.timeSeriesMode = getTimeSeriesMode(
        this.listenerModel.saveTimeSeries.get()
      );
    }
  },

  methods: {
    async startMonitoring() {
      if (this.profileMissing) {
        this.stopMonitoring();
        return this.listenerModel;
      }

      const model = await utilities.createOrModifyListenerModel(this.graph, this.context, this.network, this.listenerModel, this.activeProfile, this.organ, this.device);
      this.listenerModel = model;
      this.saveTimeSeriesMode();
      this.listenerModel.monitored.set(true);
      this.$forceUpdate();
      return this.listenerModel;
    },

    stopMonitoring() {
      if (this.listenerModel && this.listenerModel.monitored) {
        this.listenerModel.monitored.set(false);
        this.$forceUpdate();
      }
      return this.listenerModel;
    },

    async restartMonitoring() {
      if (this.profileMissing) {
        this.stopMonitoring();
        return this.listenerModel;
      }

      // stop the listener
      await this.stopMonitoring();

      // wait for the listener to stop and clean the model
      await this.wait(1500);

      // start the listener
      this.listenerModel = await this.startMonitoring();
      return this.listenerModel;
    },

    updateTimeSeries(value) {
      this.timeSeriesMode = getTimeSeriesMode(value);
    },

    onTimeSeriesInput() {
      this.$emit("time-series-change");
    },

    saveTimeSeriesMode() {
      if (!this.listenerModel || this.listenerModel === -1) return;

      const value = TIME_SERIES_VALUES[this.timeSeriesMode];

      if (this.listenerModel.saveTimeSeries) {
        this.listenerModel.saveTimeSeries.set(value);
        return;
      }

      this.listenerModel.add_attr({ saveTimeSeries: value });
    },

    wait(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    },


    disabledRestart() {
      return getMonitoringActionState(this.listenerModel, this.activeProfile)
        .restartDisabled;
    },

    disabledStart() {
      return getMonitoringActionState(this.listenerModel, this.activeProfile)
        .startDisabled;
    },

    disabledStop() {
      return getMonitoringActionState(this.listenerModel, this.activeProfile)
        .stopDisabled;
    },

  },
  computed: {
    profileMissing() {
      return !this.profile || this.profile === -1;
    },
    state() {
      if (this.profileMissing) return "Profile missing";
      return isListenerMonitored(this.listenerModel) ? "Running" : "Stopped";
    },
    stateClass() {
      if (this.profileMissing) return "profile-missing";
      return isListenerMonitored(this.listenerModel) ? "running" : "stopped";
    },
  },
  watch: {
    profile(value) {
      if (!value || value === -1) {
        this.activeProfile = undefined;
        this.stopMonitoring();
        return;
      }

      this.activeProfile = value;
    },
    timeSeriesMode() {
      this.saveTimeSeriesMode();
    },
  },
};
</script>

<style scoped>
.device {
  width: 100%;
  min-height: 56px;
  display: grid;
  grid-template-columns: minmax(120px, 1.3fr) minmax(76px, 0.72fr) 132px minmax(170px, 1.35fr);
  column-gap: 12px;
  align-items: center;
  padding: 0 16px;
  box-sizing: border-box;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  transition: background-color 160ms ease;
}

.device:hover {
  background-color: rgba(255, 255, 255, 0.055);
}

.device .device-name,
.device .device-state {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.device .device-name {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.device .device-state {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
}

.device .status-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 7px;
  border-radius: 50%;
  background-color: currentColor;
}

.device .device-state.running {
  color: #64dd17;
}

.device .device-state.running .status-dot {
  box-shadow: 0 0 0 3px rgba(100, 221, 23, 0.14);
}

.device .device-state.stopped {
  color: #ff6b6b;
}

.device .device-state.stopped .status-dot {
  box-shadow: 0 0 0 3px rgba(255, 107, 107, 0.14);
}

.device .device-state.profile-missing {
  color: #ffb74d;
}

.device .device-state.profile-missing .status-dot {
  box-shadow: 0 0 0 3px rgba(255, 183, 77, 0.16);
}

.device .device-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.device .device-actions .md-button {
  width: 36px;
  min-width: 36px;
  height: 36px;
  margin: 0;
}

.device .time-series-select {
  width: 100%;
  min-height: 40px;
  margin: 0;
  padding-top: 8px;
}

.device .time-series-select .md-select {
  min-width: 0;
}

@media (max-width: 560px) {
  .device {
    grid-template-columns: minmax(105px, 1.1fr) 72px 112px minmax(140px, 1.2fr);
    column-gap: 8px;
    padding: 0 10px;
  }

  .device .device-actions {
    gap: 0;
  }
}
</style>

<style>
.device .md-field {
  min-height: unset !important;
}
</style>
