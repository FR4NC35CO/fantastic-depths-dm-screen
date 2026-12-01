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
    (sys?.levels ?? []).forEach((lvl, i) => {
      for (const k of RANGE_KEYS) {
        const v = lvl?.range?.[k];
        if (typeof v === 'number') set(`system.levels.${i}.range.${k}`, v, ftToM(v));
      }
    });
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
  (sys?.movement?.modes ?? []).forEach((mode, i) => {
    for (const k of MOVEMENT_KEYS) {
      const v = mode?.[k];
      if (typeof v === 'number') {
        update[`system.movement.modes.${i}.${k}`] = ftToM(v);
        originals[`system.movement.modes.${i}.${k}`] = v;
      }
    }
  });
  return { update, originals };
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
    Object.assign(update, flag);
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
        itemUpdates.push({ _id: item.id, ...iFlag, [`flags.${MODULE_ID}.-=${FLAG_KEY}`]: null });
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
