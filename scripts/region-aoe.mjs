// ==========================================
// AoE on Regions - Aree di Effetto su Regioni
// Intercetta i pulsanti chat "Applica" e "Tiro Salvezza":
// se nessun token e' selezionato/targhettato, applica l'effetto
// a tutti i token nella regione omonima dell'item.
// ==========================================

const NS = 'FADE_REGION_AOE';
const SAVE_TTL = 30 * 60 * 1000;

const OPS = {
  lt: (a, b) => a < b, '<': (a, b) => a < b,
  lte: (a, b) => a <= b, '<=': (a, b) => a <= b,
  gt: (a, b) => a > b, '>': (a, b) => a > b,
  gte: (a, b) => a >= b, '>=': (a, b) => a >= b
};

/** Esiti dei TS: actorUuid -> { passed, ts } */
const saveResults = new Map();
let listener = null;

const norm = (s) => (s ?? '').toString().trim().toLowerCase();
const L = (key, data) => data
  ? game.i18n.format(`AoE.${key}`, data)
  : game.i18n.localize(`AoE.${key}`);

/** Stesso lookup di SavingThrowSystem.#getSavingThrow. */
function findSaveItem(actor, saveType) {
  return actor.items.find(i => i.type === 'specialAbility'
    && i.system.category === 'save'
    && i.system.customCode === saveType);
}

/** Replica la logica di ChatBuilder.getBoolRollResultType. */
function evaluateSaveRoll(roll, saveItem) {
  const target = Number(saveItem.system.target);
  const op = OPS[saveItem.system.operator] ?? ((a, b) => a >= b);
  const natural = (roll.dice ?? []).reduce((s, d) => s + (d.total ?? 0), 0);
  const autosuccess = parseInt(saveItem.system.autosuccess, 10);
  const autofail = parseInt(saveItem.system.autofail, 10);
  if (!isNaN(autosuccess) && natural === autosuccess) return true;
  if (!isNaN(autofail) && natural === autofail) return false;
  return op(roll.total, target);
}

/** Esegue il TS e cattura la chat card creata per leggerne il risultato. */
async function executeSaveCapture(sys, payload, saveItem) {
  let captured = null;
  const hookId = Hooks.on('createChatMessage', (msg) => {
    const f = msg.flags?.[game.system.id];
    if (f?.owneruuid === payload.actor.uuid && f?.itemuuid === saveItem.uuid) {
      captured = msg;
    }
  });
  try {
    await sys.execute(payload);
  } finally {
    Hooks.off('createChatMessage', hookId);
  }
  return captured?.rolls?.[0] ?? null;
}

/** Token placeables dentro una RegionDocument (con fallback geometrico). */
function tokensInRegion(regionDoc) {
  const out = new Set();

  if (regionDoc.tokens instanceof Set) {
    for (const td of regionDoc.tokens) {
      const obj = td.object ?? canvas.tokens.get(td.id);
      if (obj) out.add(obj);
    }
  }

  if (out.size === 0 && typeof regionDoc.testPoint === 'function') {
    for (const tok of canvas.tokens.placeables) {
      try {
        if (regionDoc.testPoint(tok.center)) out.add(tok);
      } catch { /* ignore */ }
    }
  }
  return [...out];
}

/** Regioni candidate, in ordine di preferenza. */
function resolveRegions(preferredNames) {
  const all = [...(canvas.scene?.regions ?? [])];
  if (all.length === 0) return [];

  const wanted = new Set([preferredNames].flat().filter(Boolean).map(norm));
  const byName = all.filter(r => wanted.has(norm(r.name)));
  if (byName.length > 0) return byName;

  const controlled = (canvas.regions?.controlled ?? []).map(r => r.document);
  if (controlled.length > 0) return controlled;

  if (all.length === 1) return all;

  return null; // ambiguo: chiedere
}

/** Dialog di scelta quando ci sono più regioni e nessuna corrisponde al nome. */
async function pickRegion(regions) {
  const buttons = regions.map(r => ({
    action: r.id,
    label: r.name || r.id,
    icon: 'fa-solid fa-draw-polygon'
  }));
  buttons.push({ action: 'all', label: L('AllRegions'), icon: 'fa-solid fa-layer-group' });
  buttons.push({ action: 'cancel', label: L('Cancel'), icon: 'fa-solid fa-xmark' });

  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L('PickRegion') },
    content: `<p>${L('PickRegionText')}</p>`,
    buttons,
    rejectClose: false
  });

  if (!choice || choice === 'cancel') return [];
  if (choice === 'all') return regions;
  const doc = canvas.scene.regions.get(choice);
  return doc ? [doc] : [];
}

/**
 * Colleziona i token bersaglio per l'effetto.
 * @returns {Token[]|null} array (anche vuoto), oppure null se l'utente ha annullato.
 */
async function collectRegionTokens(itemNames) {
  let regions = resolveRegions(itemNames);
  if (regions === null) {
    regions = await pickRegion([...canvas.scene.regions]);
    if (regions.length === 0) return null; // annullato
  }
  if (!regions || regions.length === 0) return [];

  const tokens = new Set();
  for (const r of regions) {
    for (const t of tokensInRegion(r)) tokens.add(t);
  }
  return [...tokens].filter(t => t.actor?.isOwner === true);
}

// ------------------------------------------------------------------
// Handler
// ------------------------------------------------------------------

/** Applica danno/cura ai token della regione (replica clickApplyDamage). */
async function applyDamageToRegion(dataset) {
  const weapon = dataset.weaponuuid ? await fromUuid(dataset.weaponuuid) : null;
  const itemName = weapon?.name ?? dataset.label ?? dataset.desc;
  const targets = await collectRegionTokens([itemName, weapon?.knownName]);

  if (targets === null) return; // annullato dall'utente
  if (targets.length === 0) {
    ui.notifications.warn(L('NoTokens', { name: itemName ?? '' }));
    return;
  }

  const dmgSys = game.fade.registry.getSystem('damageSystem');
  const base = parseInt(dataset.amount, 10) || 0;
  const isHeal = dataset.damagetype === 'heal';
  const full = [];
  const halved = [];
  const now = Date.now();

  for (const target of targets) {
    const save = saveResults.get(target.actor.uuid);
    const savedOk = !isHeal && save?.passed === true && (now - save.ts) < SAVE_TTL;
    const amount = savedOk ? Math.floor(Math.abs(base) / 2) : Math.abs(base);
    const delta = isHeal ? amount : -amount;
    dmgSys.ApplyDamage(target.actor, delta, dataset.damagetype, dataset.attacktype, weapon);
    (savedOk ? halved : full).push(target.name);
  }
  const parts = [];
  if (full.length) parts.push(`${full.join(', ')} (${Math.abs(base)})`);
  if (halved.length) parts.push(`${halved.join(', ')} (${Math.floor(Math.abs(base) / 2)}, TS ok)`);
  ui.notifications.info(L('Applied', {
    kind: isHeal ? L('Heal') : L('Damage'),
    targets: parts.join(' — ')
  }));
}

/** Tiro salvezza per i token della regione (replica handleSavingThrowRequest). */
async function savingThrowForRegion(dataset, event) {
  const item = dataset.weaponuuid ? await fromUuid(dataset.weaponuuid) : null;
  const targets = await collectRegionTokens([item?.name, item?.knownName]);

  if (targets === null) return; // annullato dall'utente
  if (targets.length === 0) {
    ui.notifications.warn(L('NoTokens', { name: item?.name ?? '' }));
    return;
  }

  const savingThrowSys = game.fade.registry.getSystem('savingThrowSystem');
  for (const target of targets) saveResults.delete(target.actor.uuid);

  for (const target of targets) {
    const saveItem = findSaveItem(target.actor, dataset.type);
    const roll = saveItem
      ? await executeSaveCapture(savingThrowSys, { actor: target.actor, type: dataset.type, event }, saveItem)
      : (await savingThrowSys.execute({ actor: target.actor, type: dataset.type, event }), null);
    if (roll && saveItem) {
      saveResults.set(target.actor.uuid, { passed: evaluateSaveRoll(roll, saveItem), ts: Date.now() });
    }
  }
  ui.notifications.info(L('Saves', { names: targets.map(t => t.name).join(', ') }));
}

// ------------------------------------------------------------------
// Install / Uninstall
// ------------------------------------------------------------------

/** Attiva l'intercettore sui pulsanti chat AoE (idempotente). */
export function installRegionAoE() {
  if (window[NS]?.installed || listener) return;

  listener = async (ev) => {
    const btn = ev.target.closest?.('.apply-damage, .apply-heal, .saving-roll');
    if (!btn) return;

    // Comportamento vanilla se l'utente ha selezionato/targhettato token
    if (canvas.tokens.controlled.length > 0 || game.user.targets.size > 0) return;

    // Nessuna regione nella scena -> lascia il warning standard di FaDe
    if (!canvas.scene?.regions?.size) return;

    ev.preventDefault();
    ev.stopPropagation();

    const dataset = btn.dataset;
    try {
      if (btn.classList.contains('saving-roll')) {
        await savingThrowForRegion(dataset, ev);
      } else {
        await applyDamageToRegion(dataset);
      }
    } catch (err) {
      console.error(`${NS} | errore:`, err);
      ui.notifications.error(`${NS}: ${err.message}`);
    }
  };

  document.addEventListener('click', listener, { capture: true });
  window[NS] = { installed: true, uninstall: uninstallRegionAoE };
  console.log(`fantastic-depths-dm-screen | ${L('Active')} (window.${NS}.uninstall())`);
}

/** Disattiva l'intercettore. */
export function uninstallRegionAoE() {
  if (listener) {
    document.removeEventListener('click', listener, { capture: true });
    listener = null;
  }
  if (window[NS]) window[NS].installed = false;
  console.log(`fantastic-depths-dm-screen | ${L('Disabled')}`);
}
