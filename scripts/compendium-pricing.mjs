/**
 * Compendium Magic Item Pricing — browses the "Oggetti Magici" folder tree of the
 * FaDe item compendium and prices each item with the RC formula (computeMagicItem).
 * Read-only analysis tool: items are never modified.
 */

import { computeMagicItem, getItemBase, getAllItemsOfType } from './magic-items.mjs';

const MODULE_ID = 'fantastic-depths-dm-screen';
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const L = (k) => game.i18n.localize(`MAGIC.${k}`);
const Lf = (k, d) => game.i18n.format(`MAGIC.${k}`, d);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const fmt = (v) => `${Math.round(v).toLocaleString(game.i18n.lang || 'en')} ${L('CurrencyUnit')}`;

const FOLDER_SUBTYPE = {
  'Anelli': 'ring', 'Rings': 'ring',
  'Bacchette': 'wand', 'Wands': 'wand',
  'Bastoni': 'staff', 'Staves': 'staff',
  'Pozioni': 'potion', 'Potions': 'potion',
  'Pergamene': 'scroll', 'Scrolls': 'scroll'
};

/** All "Oggetti Magici" subfolders (root + descendants) of the FaDe item pack. */
function _magicFolderIds(pack) {
  const folders = [...pack.folders.values()];
  const root = folders.find(f => /magic|oggetti/i.test(f.name));
  if (!root) return new Set();
  const ids = new Set([root.id]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (!ids.has(f.id) && ids.has(f.folder?.id ?? f.folder)) { ids.add(f.id); added = true; }
    }
  }
  return ids;
}

/**
 * Map a compendium item to computeMagicItem params.
 * Returns { params, cls, notes[] } — params null when the item has no priceable data.
 */
function _paramsForItem(item, byUuid) {
  const sys = item.system ?? {};
  const notes = [];

  // Resolve embedded spell references to their real documents for the level
  const spells = (sys.spells ?? []).map(x => {
    const ref = byUuid.get(x.uuid);
    return { name: x.name || ref?.name || '?',
             level: ref?.system?.spellLevel ?? ref?.system?.level ?? null,
             action: x.action, cost: num(x.cost) };
  }).filter(s => s.level != null);

  if (['weapon', 'armor', 'ammo'].includes(item.type)) {
    const mod = sys.mod;
    const scalar = typeof mod === 'number' ? mod : null;
    const bonus = scalar ?? Math.max(0,
      ...['toHit', 'dmg', 'toHitRanged', 'dmgRanged', 'bonus'].map(k => Math.abs(num(mod?.[k]))));

    // Mundane base stats: the compendium keeps the base price/weight on the item;
    // when missing, fall back to the un-magical twin (name minus "+N ...")
    const baseName = item.name.replace(/\s*\+\s*\d+.*$/, '').trim();
    const base = getItemBase(item.type, baseName)?.system ?? {};
    const price = num(sys.cost) > 0 ? num(sys.cost) : num(base.cost);
    const enc = num(sys.weight) > 0 ? num(sys.weight) : num(base.weight);
    if (!price && !enc) notes.push(L('PricingNoteNoBase'));

    let vsBonus = 0, vsGroup = '';
    if (mod && typeof mod === 'object' && mod.vsGroup) {
      for (const [k, v] of Object.entries(mod.vsGroup)) {
        const vb = Math.max(num(v?.dmg), num(v?.toHit));
        if (v && vb > vsBonus) { vsBonus = vb; vsGroup = k; }
      }
    }
    // Normal group = 1 restriction; "name" is used for species AND named monsters,
    // there is no way to tell them apart — assume species (2)
    const vsRestrictions = vsGroup === 'name' ? 2 : (vsGroup ? 1 : 0);
    if (vsGroup === 'name') notes.push(L('PricingNoteVsName'));

    const effects = spells.map(s => ({ level: s.level, name: s.name, permanent: s.action === 'none', restrictions: 0 }));
    if (effects.some(e => e.permanent)) notes.push(L('PricingNotePerm'));

    const hasData = bonus > 0 || vsBonus > 0 || effects.length > 0;
    return {
      params: hasData ? {
        category: item.type, casterId: '__DM__', casterLevel: 9, casterAbility: 18,
        bonus, vsBonus, vsRestrictions, vsGroup, effects, price, enc,
        qty: item.type === 'ammo' ? Math.max(1, num(sys.quantity) || 20) : 1
      } : null,
      cls: hasData ? 'bonus' : (effects.length ? 'spell' : 'none'),
      notes
    };
  }

  // Non-weapon items: priced from their embedded spells (misc category)
  if (spells.length) {
    const subtype = FOLDER_SUBTYPE[item.folder?.name] ?? 'item';
    const chargesMax = num(sys.chargesMax);
    const consumable = subtype === 'potion' || subtype === 'scroll'
      || spells.every(s => s.action === 'consume');
    let mode, charges = 0, nonRechargeable = false;
    if (consumable) {
      mode = 'charges'; charges = Math.max(1, chargesMax); nonRechargeable = true;
      notes.push(L('PricingNoteSingleUse'));
    } else if (chargesMax > 1) {
      mode = 'charges'; charges = chargesMax;
    } else if (spells.some(s => s.action === 'none')) {
      mode = 'permanent';
      notes.push(L('PricingNotePerm'));
    } else {
      mode = 'charges'; charges = 20;
      notes.push(L('PricingNoteChargesEst'));
    }
    return {
      params: {
        category: 'misc', subtype, casterId: '__DM__', casterLevel: 9, casterAbility: 18,
        spellLevels: spells.map(s => ({ level: s.level, name: s.name, dmg: 0 })),
        mode, charges, nonRechargeable
      },
      cls: 'spell', notes
    };
  }

  // ActiveEffects only (protection rings etc.): shown but not priced — RC has no
  // formula for raw effect bonuses, the DM prices them by analogy
  const fx = [...(item.effects?.values?.() ?? [])];
  if (fx.length) {
    notes.push(L('PricingNoteFx'));
    for (const e of fx) notes.push(`↳ ${e.name}: ${(e.changes ?? []).map(c => `${c.key} ${c.value}`).join(', ')}`);
    return { params: null, cls: 'fx', notes };
  }
  return { params: null, cls: 'none', notes };
}

let _cache = null;
/** Collect and price every item under the compendium "Oggetti Magici" folder. */
export async function collectCompendiumPricing() {
  if (_cache) return _cache;
  const pack = game.packs.get('fade-compendiums.item-compendium')
    ?? [...game.packs].find(p => p.documentName === 'Item' && p.folders?.size);
  if (!pack) return [];

  const ids = _magicFolderIds(pack);
  const all = await pack.getDocuments();
  const byUuid = new Map(all.map(i => [i.uuid, i]));
  const items = all.filter(i => i.folder && ids.has(i.folder.id));

  // Warm the base-item caches so mundane price/weight fallbacks resolve
  await Promise.all(['weapon', 'armor', 'ammo'].map(t => getAllItemsOfType(t)));

  const rows = items.map((item) => {
    const { params, cls, notes } = _paramsForItem(item, byUuid);
    const calc = params ? computeMagicItem(params) : null;
    return {
      idx: 0, item, name: item.name, img: item.img, folder: item.folder.name, type: item.type,
      cls, calc, notes, params,
      // The compendium cost field holds the market price (creation × 2)
      priceLabel: calc ? fmt(calc.total * 2) : '—'
    };
  });
  rows.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
  rows.forEach((r, i) => r.idx = i);
  _cache = rows;
  return rows;
}

export class CompendiumPricingApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'fd-ds-compendium-pricing',
    classes: ['fantastic-depths-dm-screen', 'fade-app', 'dialog', 'fd-ds-pricing'],
    tag: 'div',
    window: {
      title: 'MAGIC.PricingTitle',
      icon: 'fas fa-coins',
      resizable: true,
      minimizable: true
    },
    position: { width: 840, height: 580 }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/compendium-pricing.html` }
  };

  constructor(options = {}) {
    super(options);
    this._rows = null;
    this._selIdx = null;
  }

  async _prepareContext(options) {
    if (!this._rows) this._rows = await collectCompendiumPricing();
    const groups = [];
    for (const r of this._rows) {
      let g = groups[groups.length - 1];
      if (!g || g.name !== r.folder) { g = { name: r.folder, items: [] }; groups.push(g); }
      g.items.push(r);
    }
    return {
      groups,
      total: this._rows.length,
      priced: this._rows.filter(r => r.calc).length
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const el = this.element;

    el.querySelector('.cp-search')?.addEventListener('input', (e) => this._applyFilter());
    el.querySelector('.cp-only-unpriced')?.addEventListener('change', () => this._applyFilter());
    el.querySelector('.cp-apply')?.addEventListener('click', () => this._applyPrices());
    el.querySelector('.cp-list')?.addEventListener('click', (e) => {
      const row = e.target.closest('.cp-row');
      if (!row) return;
      el.querySelectorAll('.cp-row.selected').forEach(r => r.classList.remove('selected'));
      row.classList.add('selected');
      this._selIdx = parseInt(row.dataset.idx);
      this._showDetail(this._rows[this._selIdx]);
    });
  }

  _applyFilter() {
    const el = this.element;
    const q = (el.querySelector('.cp-search')?.value || '').toLowerCase();
    const onlyUnpriced = el.querySelector('.cp-only-unpriced')?.checked;
    el.querySelectorAll('.cp-row').forEach(row => {
      const d = this._rows[parseInt(row.dataset.idx)];
      const hide = (q && !d.name.toLowerCase().includes(q)) || (onlyUnpriced && d.calc);
      row.style.display = hide ? 'none' : '';
    });
    el.querySelectorAll('.cp-group').forEach(g => {
      let n = g.nextElementSibling;
      let any = false;
      while (n && !n.classList.contains('cp-group')) { if (n.style.display !== 'none') any = true; n = n.nextElementSibling; }
      g.style.display = any ? '' : 'none';
    });
  }

  /** Write market value (creation × 2) into system.cost of every priceable item. */
  async _applyPrices() {
    const rows = this._rows.filter(r => r.calc);
    if (!rows.length) return;
    const pack = game.packs.get(rows[0].item.pack);
    if (!pack) return;
    if (pack.locked) {
      try { await pack.configure({ locked: false }); }
      catch (e) { ui.notifications.warn(L('PricingLocked')); return; }
    }
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: L('PricingTitle') },
      content: `<p>${Lf('PricingConfirmApply', { n: rows.length })}</p>`
    });
    if (!ok) return;
    try {
      // Backup of the original costs — allows restoring after the apply
      const backup = rows.map(r => ({ _id: r.item.id, name: r.name, cost: r.item.system?.cost ?? null }));
      foundry.utils.saveDataToFile(JSON.stringify(backup), 'text/json', `fade-cost-backup-${Date.now()}.json`);
      const updates = rows.map(r => ({ _id: r.item.id, 'system.cost': Math.round(r.calc.total * 2) }));
      await Item.updateDocuments(updates, { pack: pack.collection });
      rows.forEach(r => r.applied = true);
      this.element.querySelectorAll('.cp-row .cp-price').forEach(el => {
        const d = this._rows[parseInt(el.closest('.cp-row')?.dataset.idx)];
        if (d?.applied) el.classList.add('cp-applied');
      });
      ui.notifications.info(Lf('PricingApplied', { n: updates.length }));
    } catch (e) {
      console.error(`${MODULE_ID} | Pricing apply failed:`, e);
      ui.notifications.error(L('PricingApplyError'));
    }
  }

  _showDetail(d) {
    const pane = this.element.querySelector('.cp-detail');
    if (!pane || !d) return;
    const clsLabel = L(`PricingCls_${d.cls}`);
    let html = `<header class="cp-det-head">
      <img src="${d.img}" alt="">
      <div class="cp-det-title">
        <h3>${d.name}</h3>
        <span class="cp-det-meta">${d.folder} · ${d.type} · <b class="cp-cls-${d.cls}">${clsLabel}</b></span>
      </div>
      <button type="button" class="cp-open-sheet" title="${L('PricingOpenSheet')}"><i class="fas fa-book-open"></i></button>
    </header>`;

    if (d.calc) {
      html += '<div class="cp-rows">';
      for (const r of d.calc.breakdown) {
        html += `<div class="cp-brow${r.info ? ' cp-brow-info' : ''}"><span>${r.label}</span><span>${fmt(r.value)}</span></div>`;
      }
      html += `</div>
        <div class="cp-total"><span>${L('PricingCreation')}</span><b>${fmt(d.calc.total)}</b></div>
        <div class="cp-market"><span>${L('PricingMarket')}</span><b>${fmt(d.calc.total * 2)}</b></div>`;
      if (d.calc.rolls?.length) {
        html += `<div class="cp-rolls">${d.calc.rolls.map(r => `<span>${r.label}: <b>${r.pct}%</b></span>`).join('')}</div>`;
      }
      if (d.calc.warnings?.length) {
        html += `<div class="cp-warns">${d.calc.warnings.map(w => `<div><i class="fas fa-exclamation-triangle"></i> ${w}</div>`).join('')}</div>`;
      }
    } else {
      html += `<p class="cp-no-price">${L('PricingNoCalc')}</p>`;
    }
    if (d.notes.length) {
      html += `<div class="cp-notes">${d.notes.map(n => `<div><i class="fas fa-circle-info"></i> ${n}</div>`).join('')}</div>`;
    }
    pane.innerHTML = html;
    pane.querySelector('.cp-open-sheet')?.addEventListener('click', () => d.item.sheet?.render(true));
  }
}

export function openCompendiumPricing() {
  if (!globalThis._fdDsPricingApp?.rendered) {
    globalThis._fdDsPricingApp = new CompendiumPricingApp();
    globalThis._fdDsPricingApp.render(true);
  } else {
    globalThis._fdDsPricingApp.bringToFront();
  }
}
