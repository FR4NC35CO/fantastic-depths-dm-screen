// ==========================================
// Metric Converter - Converte piedi in metri
// nei pack di fade-compendiums (persistente, reversibile)
// I valori originali sono salvati in flag per il ripristino
// ==========================================

const MODULE_ID = 'fantastic-depths-dm-screen';
const FLAG_KEY = 'imperialValues';

const FT_TO_M = 0.3;
const YD_TO_M = 0.9144;
const MI_TO_KM = 1.60934;

// Template keys holding distances. direction/angle are degrees - NOT converted.
const TEMPLATE_KEYS = ['distance', 'width', 'maxRange'];
const RANGE_KEYS = ['short', 'medium', 'long'];
const MOVEMENT_KEYS = ['base', 'turn', 'round', 'day', 'run'];

/** Feet -> meters: x0.3 rounded; sub-meter values keep decimals (1' -> 0.3m). */
function ftToM(n) {
  const raw = Number(n) * FT_TO_M;
  const rounded = Math.round(raw);
  if (rounded === 0 && raw > 0) return Math.round(raw * 100) / 100;
  return rounded;
}

/** Converts a template field value (plain number or roll formula) feet -> meters. */
function convertTemplateValue(v) {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'number') return ftToM(v);
  const s = String(v).trim();
  if (!s) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(s)) return String(ftToM(parseFloat(s)));
  if (s.includes('@') || /[+\-*/()]/.test(s)) return `round((${s})*${FT_TO_M})`;
  return undefined;
}

/** Converts a spell range string, preserving non-numeric text. */
function convertRangeString(s) {
  if (typeof s !== 'string' || !s.trim()) return undefined;
  if (!/\d/.test(s)) return undefined;
  let out = s;
  out = out.replace(/(\d+(?:\.\d+)?)(\s*\+?)\s*miles?\b/gi, (_, n, p) => `${Math.round(n * MI_TO_KM)}${p} km`);
  out = out.replace(/(\d+(?:\.\d+)?)\s*(?:yards?|yds?)\b/gi, (_, n) => `${Math.round(n * YD_TO_M)}m`);
  out = out.replace(/(\d+(?:\.\d+)?)\s*'/g, (_, n) => `${ftToM(n)}m`);
  // Plain leading number (whole string is "N" or "N (...)"): treat as feet
  out = out.replace(/^(\d+)(\s*\(.*)?$/, (_, n, rest = '') => `${ftToM(n)}m${rest}`);
  return out === s ? undefined : out;
}

// Array-of-schema paths that must be updated wholesale: index-path updates
// ("system.levels.0.range.short") replace each element with schema-cleaned
// defaults, wiping sibling fields (name, pDmgFormula, special...).
const ARRAY_FIELD_PATHS = ['system.levels', 'system.movement.modes'];

/**
 * Builds {update, originals} for one item's system data.
 * @param {object} sys  The item's system data
 * @param {string} type The item type
 */
function buildItemChange(sys, type) {
  const update = {}, originals = {};
  const set = (path, oldV, newV) => {
    if (newV === undefined) return;
    update[path] = newV;
    originals[path] = oldV;
  };

  if (type === 'weapon') {
    for (const k of RANGE_KEYS) {
      const v = sys?.range?.[k];
      if (typeof v === 'number') set(`system.range.${k}`, v, ftToM(v));
    }
  } else if (type === 'weaponMastery') {
    const levels = sys?.levels;
    if (Array.isArray(levels) && levels.length) {
      let changed = false;
      const converted = levels.map(lvl => {
        const l = foundry.utils.deepClone(lvl ?? {});
        l.range = { ...(lvl?.range ?? {}) };
        for (const k of RANGE_KEYS) {
          const v = lvl?.range?.[k];
          if (typeof v !== 'number') continue;
          const nv = ftToM(v);
          if (nv !== v) changed = true;
          l.range[k] = nv;
        }
        return l;
      });
      if (changed) {
        update['system.levels'] = converted;
        originals['system.levels'] = foundry.utils.deepClone(levels);
      }
    }
  } else if (type === 'spell') {
    const conv = convertRangeString(sys?.range);
    if (conv !== undefined) set('system.range', sys.range, conv);
  }

  const tpl = sys?.template;
  if (tpl && (type === 'weapon' || type === 'spell')) {
    for (const k of TEMPLATE_KEYS) {
      const conv = convertTemplateValue(tpl[k]);
      if (conv !== undefined) set(`system.template.${k}`, tpl[k], conv);
    }
  }
  return { update, originals };
}

/** Builds {update, originals} for an actor's movement modes. */
function buildActorChange(sys) {
  const update = {}, originals = {};
  const modes = sys?.movement?.modes;
  if (!Array.isArray(modes) || !modes.length) return { update, originals };
  let changed = false;
  const converted = modes.map(mode => {
    const m = foundry.utils.deepClone(mode ?? {});
    for (const k of MOVEMENT_KEYS) {
      const v = mode?.[k];
      if (typeof v !== 'number') continue;
      const nv = ftToM(v);
      if (nv !== v) changed = true;
      m[k] = nv;
    }
    return m;
  });
  if (changed) {
    update['system.movement.modes'] = converted;
    originals['system.movement.modes'] = foundry.utils.deepClone(modes);
  }
  return { update, originals };
}

/**
 * Builds an update restoring stored originals. Leaf paths under array fields
 * (old flag shape) are merged into a whole-array update built on the CURRENT
 * data, so unrelated fields are never wiped.
 */
function buildRestore(sys, flag) {
  const update = {};
  const arrCache = {};
  for (const [path, v] of Object.entries(flag)) {
    const base = ARRAY_FIELD_PATHS.find(b => path === b || path.startsWith(`${b}.`));
    if (!base || path === base) { update[path] = v; continue; }
    if (!(base in arrCache)) {
      const cur = foundry.utils.getProperty(sys, base);
      arrCache[base] = Array.isArray(cur) ? foundry.utils.deepClone(cur) : undefined;
    }
    if (arrCache[base]) {
      foundry.utils.setProperty(arrCache[base], path.slice(base.length + 1), v);
    }
  }
  for (const [base, arr] of Object.entries(arrCache)) {
    if (arr !== undefined) update[base] = arr;
  }
  return update;
}

/**
 * Collects batched updates for one document.
 * @returns {number} count of modified entities (doc + embedded items)
 */
function collectDocChanges(doc, toMetric, docUpdates) {
  let count = 0;
  const flag = doc.getFlag(MODULE_ID, FLAG_KEY);
  const update = {};
  let originalItems = null;
  const isActor = doc.documentName === 'Actor';

  // Actors may already be flagged (movement converted) while embedded items are not
  if (toMetric && flag && !isActor) return 0;
  if (!toMetric && !flag) {
    if (!isActor) return 0;
    const hasFlaggedItems = [...doc.items].some(i => i.getFlag(MODULE_ID, FLAG_KEY));
    if (!hasFlaggedItems) return 0;
  }

  if (toMetric) {
    if (!flag) {
      const { update: sysUpd, originals } = isActor
        ? buildActorChange(doc.system)
        : buildItemChange(doc.system, doc.type);
      Object.assign(update, sysUpd);
      originalItems = originals;
    }
  } else if (flag) {
    Object.assign(update, buildRestore(doc.system, flag));
  }

  // Embedded items (weapon/spell/etc.) - merged into the actor's update
  if (isActor) {
    const itemUpdates = [];
    for (const item of doc.items) {
      const iFlag = item.getFlag(MODULE_ID, FLAG_KEY);
      if (toMetric) {
        if (iFlag) continue;
        const { update: iUpd, originals: iOrig } = buildItemChange(item.system, item.type);
        if (!Object.keys(iUpd).length) continue;
        itemUpdates.push({ _id: item.id, ...iUpd, [`flags.${MODULE_ID}.${FLAG_KEY}`]: iOrig });
        count++;
      } else {
        if (!iFlag) continue;
        itemUpdates.push({ _id: item.id, ...buildRestore(item.system, iFlag), [`flags.${MODULE_ID}.-=${FLAG_KEY}`]: null });
        count++;
      }
    }
    if (itemUpdates.length) update.items = itemUpdates;
  }

  if (!Object.keys(update).length) return 0;
  if (toMetric) {
    if (!flag) update[`flags.${MODULE_ID}.${FLAG_KEY}`] = originalItems ?? {};
  } else if (flag) {
    update[`flags.${MODULE_ID}.-=${FLAG_KEY}`] = null;
  }
  docUpdates.push({ _id: doc.id, ...update });
  return count + 1;
}

/**
 * Applies or reverts metric conversion on all fade-compendiums Item/Actor packs.
 * Idempotent: original values are stored in a flag for exact restore.
 */
export async function applyMetricConversion(toMetric) {
  if (!game.user.isGM || game.user !== game.users.activeGM) return;

  const packs = game.packs.filter(p =>
    p.metadata.packageName === 'fade-compendiums' &&
    ['Item', 'Actor'].includes(p.documentName));

  let total = 0;
  for (const pack of packs) {
    await pack.configure({ locked: false });
    try {
      const docs = await pack.getDocuments();
      const docUpdates = [];
      for (const doc of docs) {
        try {
          total += collectDocChanges(doc, toMetric, docUpdates);
        } catch (e) {
          console.warn(`${MODULE_ID} | Metric converter: ${doc.documentName} ${doc.name} failed`, e);
        }
      }
      if (docUpdates.length) {
        const docClass = pack.documentName === 'Item' ? Item : Actor;
        await docClass.updateDocuments(docUpdates, { pack: pack.collection });
      }
    } finally {
      await pack.configure({ locked: true });
    }
  }

  if (total > 0) {
    const msg = toMetric
      ? `Converted ${total} entries feet->meters in fade-compendiums`
      : `Restored ${total} entries to feet in fade-compendiums`;
    ui.notifications.info(`${MODULE_ID} | ${msg}`);
    console.log(`${MODULE_ID} | ${msg}`);
  }
}
