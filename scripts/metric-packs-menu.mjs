// ==========================================
// Metric Packs Menu - Selezione dei compendi
// compatibili FaDe da convertire in metri
// ==========================================

import { getCompatiblePacks, getSelectedPackIds, applyMetricConversion } from './metric-converter.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = 'fantastic-depths-dm-screen';

export class MetricPacksMenu extends HandlebarsApplicationMixin(ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: 'fade-metric-packs-menu',
    classes: ['fantastic-depths-dm-screen', 'fade-app', 'dialog'],
    tag: 'div',
    window: {
      title: 'SETTINGS.MetricPacksMenu',
      icon: 'fas fa-list-check',
      resizable: true
    },
    position: {
      width: 460,
      height: 400
    },
    actions: {
      savePacks: this._onSavePacks,
      selectAll: this._onSelectAll,
      clearAll: this._onClearAll
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/metric-packs-menu.html`
    }
  };

  async _prepareContext() {
    const selected = new Set(getSelectedPackIds());
    const packs = getCompatiblePacks()
      .map(p => ({
        id: p.collection,
        label: p.metadata.label,
        package: p.metadata.packageName,
        type: p.documentName,
        count: p.index.size,
        selected: selected.has(p.collection)
      }))
      .sort((a, b) => a.package.localeCompare(b.package) || a.label.localeCompare(b.label));
    return { packs };
  }

  static async _onSavePacks() {
    const ids = [...this.element.querySelectorAll('input[name="pack"]:checked')].map(i => i.value);
    const prev = new Set(game.settings.get(MODULE_ID, 'metricPacks') ?? getSelectedPackIds());
    await game.settings.set(MODULE_ID, 'metricPacks', ids);

    // If metric is active, convert newly added packs and revert deselected ones
    if (game.settings.get(MODULE_ID, 'useMetric')) {
      const next = new Set(ids);
      const added = ids.filter(id => !prev.has(id));
      const removed = [...prev].filter(id => !next.has(id));
      if (added.length) await applyMetricConversion(true, added);
      if (removed.length) await applyMetricConversion(false, removed);
      if (added.length || removed.length) {
        ui.notifications.info(game.i18n.localize('SETTINGS.MetricReloading'));
        setTimeout(() => window.location.reload(), 1500);
        return;
      }
    }
    this.close();
  }

  static _onSelectAll() {
    this.element.querySelectorAll('input[name="pack"]').forEach(i => { i.checked = true; });
  }

  static _onClearAll() {
    this.element.querySelectorAll('input[name="pack"]').forEach(i => { i.checked = false; });
  }
}
