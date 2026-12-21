/**
 * Magic Item Creation — D&D Rules Cyclopedia (pp. 250-255)
 * Calculation engine + Item document creation + GM chat card.
 */

const MODULE_ID = 'fantastic-depths-dm-screen';
export const MAGIC_FOLDER_NAME = 'Oggetti Magici DM Screen';

const USE_DISCOUNT = { hour: 0.20, day: 0.25, week: 0.30, month: 0.35 };

// Core/verified icon paths per misc subtype and item category
const MISC_ICONS = {
  ring: 'icons/equipment/finger/ring-ball-leaves-green.webp',
  potion: 'icons/consumables/potions/bottle-bulb-corked-glowing-red.webp',
  scroll: 'icons/sundries/scrolls/scroll-runed-brown-blue.webp',
  wand: 'icons/weapons/wands/wand-gem-blue.webp',
  item: 'icons/containers/bags/sack-simple-leather-brown.webp'
};

function iconFor(p) {
  if (p.category === 'misc') {
    if (p.subtype === 'staff' && game.modules.get('fade-compendiums')?.active) {
      return 'modules/fade-compendiums/assets/img/weapon/staff.webp';
    }
    return MISC_ICONS[p.subtype] || MISC_ICONS.item;
  }
  return {
    weapon: 'icons/weapons/swords/sword-guard-brown.webp',
    armor: 'icons/equipment/chest/breastplate-bronze.webp',
    ammo: 'icons/weapons/ammunition/arrow-broadhead-glowing-orange.webp',
    construct: 'icons/creatures/magical/construct-face-stone-pink.webp',
    huge: 'icons/environment/settlement/ship.webp'
  }[p.category] || 'icons/svg/item-bag.svg';
}

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const int = (v) => Math.max(0, Math.trunc(num(v)));

// FaDe "special" vs-groups (name, alignment) carry a free-text detail — mirror
// the system's own write: `special: i.special ? "" : null` (_clickAddVsGroup)
const vsGroupSpecial = (p) => {
  const def = (CONFIG.FADE?.ActorGroups || []).find(g => g.id === p.vsGroup);
  return def?.special ? (p.vsSpecial || '') : null;
};

/** Round up to the next multiple of 10 (RC: "rounded up to the nearest 10 gp"). */
const round10 = (v) => Math.ceil(v / 10) * 10;

/** Base items (weapons/armors) from the world + Item packs, keyed by name. */
const _itemBaseCache = new Map();
export async function getAllItemsOfType(type) {
  if (_itemBaseCache.has(type)) return _itemBaseCache.get(type);
  const map = new Map(); // name -> {name, img, system}
  const push = (doc) => {
    if (!map.has(doc.name)) map.set(doc.name, { name: doc.name, img: doc.img, system: doc.toObject().system });
  };
  game.items.filter(i => i.type === type).forEach(push);
  for (const pack of game.packs.filter(p => p.documentName === 'Item')) {
    try {
      (await pack.getDocuments({ type })).forEach(push);
    } catch (e) {
      console.warn(`${MODULE_ID} | Could not read ${type} items from ${pack.collection}:`, e);
    }
  }
  _itemBaseCache.set(type, map);
  return map;
}

/** Look up a cached base item's system data by name (null if absent/uncached). */
export function getItemBase(type, name) {
  return name ? (_itemBaseCache.get(type)?.get(name) ?? null) : null;
}

const CRAFT_KEYWORDS = [
  'smith', 'fabbro', 'armaio', 'forge', 'craft', 'alch', 'jewel', 'orafo',
  'creare', 'create', 'oggetti magic', 'magic item',
  'weav', 'tessi', 'tailor', 'sarto', 'bowyer', 'fletch', 'freccia',
  'carpent', 'falegn', 'eban', 'mason', 'murat', 'engineer', 'ingegn',
  'shipwright', 'leather', 'tanner', 'conci', 'potter', 'cerami', 'vasai',
  'scribe', 'callig', 'herb', 'erbor', 'brew', 'cucin', 'cook'
];

/** True if the actor has at least one craft-related general skill. */
export function hasCraftSkill(actor) {
  return (actor?.items.filter(i => i.type === 'skill') || [])
    .some(s => CRAFT_KEYWORDS.some(k => (s.name || '').toLowerCase().includes(k)));
}

/** All spells available in the world + Item compendium packs (for the DM caster). */
let _spellCache = null;
export async function getAllSpells() {
  if (_spellCache) return _spellCache;
  const seen = new Set();
  const spells = [];
  const diceOf = (f) => { const m = /(\d+)\s*d\s*6/i.exec(f || ''); return m ? parseInt(m[1]) : 0; };
  const push = (doc) => {
    const level = doc.system?.spellLevel ?? 0;
    const key = `${doc.name}|${level}`;
    if (seen.has(key)) return;
    seen.add(key);
    spells.push({ name: doc.name, level, dmg: diceOf(doc.system?.dmgFormula), dmgFormula: doc.system?.dmgFormula || '', uuid: doc.uuid });
  };
  game.items.filter(i => i.type === 'spell').forEach(push);
  for (const pack of game.packs.filter(p => p.documentName === 'Item')) {
    try {
      (await pack.getDocuments({ type: 'spell' })).forEach(push);
    } catch (e) {
      console.warn(`${MODULE_ID} | Could not read spells from ${pack.collection}:`, e);
    }
  }
  _spellCache = spells;
  return spells;
}

/**
 * Main calculator. `p` is the plain params object collected from the form.
 * Returns { initial, breakdown:[{label,value}], total, days, rolls:[{label,pct}], warnings:[] }.
 */
export function computeMagicItem(p) {
  const level = int(p.casterLevel);
  const ability = int(p.casterAbility);
  const base = (ability + level) * 2; // (Int|Wis + level) x 2
  const out = { initial: 0, breakdown: [], total: 0, days: 0, rolls: [], warnings: [], violations: [], locked: false, xp: 0 };
  const L = (k) => game.i18n.localize(`MAGIC.${k}`);
  // Hard RC rule violations — shown as warnings AND they disable the action buttons
  const V = (k) => { const t = L(k); out.warnings.push(t); out.violations.push(t); };

  if (p.casterId !== '__DM__') {
    if (level < 9) V('WarnLevel9');
    if (!p.hasCraftSkill) out.warnings.push(L('WarnNoSkill'));
  }
  out.locked = p.casterId !== '__DM__' && level < 9;

  switch (p.category) {
    case 'weapon':
    case 'armor':
    case 'ammo': {
      // Ammo uses the weapon formula per piece (each piece is a tiny weapon)
      const isWeapon = p.category !== 'armor';
      const price = num(p.price), enc = num(p.enc);
      const bonus = Math.max(-5, Math.min(5, Math.trunc(num(p.bonus)) || 0));
      const vsBonus = int(p.vsBonus);
      const vsRestrictions = int(p.vsRestrictions);
      const effects = (p.effects || [])
        .map(e => ({ level: int(e.level), name: e.name || '', permanent: !!e.permanent, restrictions: int(e.restrictions) }))
        .filter(e => e.level > 0);

      let initial = isWeapon ? price * enc * 5 : (price * enc) / 3;
      initial = Math.max(round10(initial), isWeapon ? 100 : 3000);
      out.initial = initial;
      // Info-only row: already included inside the bonus cost (initial x |bonus|)
      out.breakdown.push({ label: L('BreakInitial'), value: initial, info: true });

      if (bonus === 0) out.warnings.push(L('WarnNoBonus'));
      if (bonus < 0) out.warnings.push(L('WarnCursed'));
      if (p.suspectPrice) out.warnings.push(L('WarnSuspectPrice'));

      const bonusCost = initial * Math.abs(bonus);
      out.breakdown.push({ label: `${L('BreakBonus')} ${bonus > 0 ? '+' : ''}${bonus}`, value: bonusCost });

      let vsCost = 0;
      if (vsBonus > 0) {
        // 2+ restrictions mean species/named target — in FaDe those go through
        // the "name" group (startsWith match), a normal group can't express them
        if (vsRestrictions >= 2 && p.vsGroup !== 'name') out.warnings.push(L('WarnVsNameGroup'));
        vsCost = (initial / 2) * vsBonus;
        if (vsRestrictions > 0) vsCost *= (1 - 0.10 * vsRestrictions);
        vsCost = round10(vsCost);
        out.breakdown.push({ label: `${L('BreakVsBonus')} (+${vsBonus})`, value: vsCost });
      }

      let effectsCost = 0;
      for (const e of effects) {
        let c = e.level * 1000;
        if (e.permanent) c += c * 5; // permanency = +5x spell effect cost
        if (e.restrictions > 0) c *= (1 - 0.10 * e.restrictions);
        effectsCost += round10(c);
      }
      if (effectsCost > 0) out.breakdown.push({ label: L('BreakEffects'), value: effectsCost });

      const perPiece = round10(bonusCost + vsCost + effectsCost);
      const qty = p.category === 'ammo' ? Math.max(1, int(p.qty)) : 1;
      if (qty > 1) out.breakdown.push({ label: `${L('BreakQty')} x${qty}`, value: perPiece * qty });
      out.total = perPiece * qty;
      const bonusCount = Math.abs(bonus) + vsBonus;
      out.rolls.push({ label: L('RollEnchant'), pct: base - 3 * bonusCount });
      for (const e of effects) {
        const label = e.name ? `${e.name} (${e.level})` : `${L('RollEffect')} ${e.level}`;
        out.rolls.push({ label, pct: base - 3 * e.level });
      }
      break;
    }

    case 'misc': {
      const spells = (p.spellLevels || []).map(s => ({
        level: int(s.level ?? s), name: s.name || '', dmg: int(s.dmg)
      })).filter(s => s.level > 0);
      if (spells.length === 0) { V('WarnNoSpells'); break; }
      const levels = spells.map(s => s.level);
      const initial = levels.reduce((a, b) => a + b, 0) * 1000;
      out.initial = initial;
      out.breakdown.push({ label: L('BreakInitial'), value: initial });

      // RC subtype limits: wands max 6d6, staves max 8d6, rings/others no damage spells
      const maxDmg = spells.reduce((m, s) => Math.max(m, s.dmg), 0);
      const subtype = p.subtype || 'item';
      if ((subtype === 'ring' || subtype === 'item' || subtype === 'potion') && maxDmg > 0) {
        V('WarnNoDmgSpell');
      } else if (subtype === 'wand' && maxDmg > 6) {
        V('WarnWandDice');
      } else if (subtype === 'staff' && maxDmg > 8) {
        V('WarnStaffDice');
      }

      let total = initial;
      if (p.mode === 'permanent') {
        const c = initial * 5;
        total += c;
        out.breakdown.push({ label: L('BreakPermanent'), value: c });
      } else if (p.mode === 'uses') {
        const disc = USE_DISCOUNT[p.period] ?? 0.25;
        const discounted = initial * (1 - disc);
        const chargeCount = 30 + int(p.usesPerPeriod);
        const c = discounted * 0.10 * chargeCount;
        total = round10(discounted + c);
        out.breakdown.push({ label: `${L('BreakDiscount')} -${Math.round(disc * 100)}%`, value: round10(discounted) - initial });
        out.breakdown.push({ label: `${L('BreakCharges')} (${chargeCount})`, value: round10(c) });
      } else { // charges
        let base2 = initial;
        if (p.nonRechargeable) {
          base2 = initial * 0.8;
          out.breakdown.push({ label: L('BreakNonRech'), value: -Math.round(initial * 0.2) });
        }
        const c = base2 * 0.10 * int(p.charges);
        total = round10(base2 + c);
        out.breakdown.push({ label: `${L('BreakCharges')} (${int(p.charges)})`, value: round10(c) });
      }
      out.total = total;
      for (const s of spells) {
        const label = s.name ? `${s.name} (${s.level})` : `${L('RollSpell')} ${s.level}`;
        out.rolls.push({ label, pct: base - 3 * s.level });
      }
      break;
    }

    case 'construct': {
      const hd = Math.min(36, int(p.hd));
      const ast = int(p.asterisks);
      if (hd <= 0) { V('WarnNoHD'); break; }
      if (level < 18) V('WarnLevel18');
      if (level < hd) V('WarnLevelHD');
      if (ast >= 3) out.warnings.push(L('WarnCreateAnyMonster'));
      else out.warnings.push(L('WarnCreateMagicalMonsters'));

      const c = 2000 * hd + 5000 * ast;
      out.initial = c;
      out.breakdown.push({ label: `2.000 x ${hd} DV + 5.000 x ${ast}*`, value: c });
      out.total = c;
      out.rolls.push({ label: L('RollConstruct'), pct: base - (hd + ast) });
      break;
    }

    case 'huge': {
      if (level < 18) V('WarnLevel18');
      const frameLevels = int(p.frameLevels);
      const extra = int(p.extraCost);
      const frameCost = frameLevels * 3000;
      out.initial = frameCost;
      out.breakdown.push({ label: `${L('BreakFrame')} (${frameLevels})`, value: frameCost });
      if (extra > 0) out.breakdown.push({ label: L('BreakExtra'), value: extra });
      out.total = frameCost + extra;
      const maxSpell = int(p.maxSpellLevel);
      if (maxSpell > 0) out.rolls.push({ label: `${L('RollSpell')} ${maxSpell}`, pct: base - 3 * maxSpell });
      else V('WarnNoSpells');
      break;
    }
  }

  // Huge items: the hired engineer makes Int checks 3x/day; 3 failures = hidden flaw
  if (p.category === 'huge' && out.total > 0) {
    const engChecks = (7 + Math.ceil(out.total / 1000)) * 3;
    out.breakdown.push({ label: L('EngineerChecks'), value: engChecks, info: true });
    out.warnings.push(L('WarnEngineer'));
  }

  // Owner's funds check (hard RC requirement): creation cost must be covered
  if (p.ownerFunds != null) {
    out.breakdown.push({ label: `${L('OwnerFunds')}${p.ownerName ? ` (${p.ownerName})` : ''}`, value: p.ownerFunds, info: true });
    if (out.total > p.ownerFunds) V('WarnNoFunds');
  }

  out.days = 7 + Math.ceil(out.total / 1000);
  // XP reward: gp spent for items, 1/3 gp for vessels (first-of-type only)
  out.xp = p.category === 'huge' ? Math.round(out.total / 3) : out.total;
  return out;
}

const _isCurrencyItem = (i) => {
  // FaDe currency = treasure-type items with a unit cost (coins, gems);
  // the compendium also tags them "currency" but actor copies may lack the tag
  if (i.type === 'treasure' && (Number(i.system?.cost) || 0) > 0) return true;
  const t = i.system?.tags;
  if (t == null) return false;
  if (t instanceof Set) return t.has('currency');
  if (Array.isArray(t)) return t.includes('currency');
  return String(t).split(/[\s,]+/).includes('currency');
};

/** Total gp value of an actor's possessions — equipment + treasure (the
 *  same "Tesoro" total the character sheet shows). */
export function actorFunds(actor) {
  if (!actor) return 0;
  return actor.items.reduce((s, i) => {
    const v = Number(i.system?.totalCost);
    return s + (Number.isFinite(v) && v > 0 ? v : (Number(i.system?.cost) || 0) * (Number(i.system?.quantity) || 0));
  }, 0);
}

/** Deduct `amount` gp worth of currency items from the actor. Carried first. */
export async function deductFunds(actor, amount) {
  let remaining = Math.max(0, Number(amount) || 0);
  const coins = actor.items.filter(_isCurrencyItem)
    .sort((a, b) => ((a.system.isDropped || a.system.isCarried === false) ? 1 : 0) - ((b.system.isDropped || b.system.isCarried === false) ? 1 : 0)
      || (Number(a.system.cost) || 0) - (Number(b.system.cost) || 0)); // RC denominations ascending: cp(.01)→sp(.1)→ep(.5)→gp(1)→pp(5)→gems
  for (const coin of coins) {
    if (remaining <= 0) break;
    const unit = Math.max(0.01, Number(coin.system.cost) || 0);
    const qty = Number(coin.system.quantity) || 0;
    const take = Math.min(qty, Math.ceil(remaining / unit));
    remaining -= take * unit;
    await coin.update({ 'system.quantity': qty - take });
  }
  return (Number(amount) || 0) - Math.max(0, remaining);
}

/** Perform the required d100 success rolls, stopping at the first failure. */
export async function rollSuccessChecks(rolls) {
  const results = [];
  for (const r of rolls) {
    const roll = await new Roll('1d100').evaluate();
    const pass = roll.total <= r.pct;
    results.push({ label: r.label, pct: r.pct, roll: roll.total, pass });
    if (!pass) break; // first failure ruins the item (or ends partial creation)
  }
  return results;
}

/** Ensure the world Item folder exists; create it if missing. */
export async function ensureMagicFolder() {
  let folder = game.folders.find(f => f.type === 'Item' && f.name === MAGIC_FOLDER_NAME);
  if (!folder) {
    folder = await Folder.create({ name: MAGIC_FOLDER_NAME, type: 'Item', color: '#7a2ea0' });
  }
  return folder;
}

/** Build the Item document data for the computed project. */
export async function buildItemData(p, calc, rollResults) {
  const L = (k) => game.i18n.localize(`MAGIC.${k}`);
  const summary = buildSummaryHtml(p, calc, rollResults);
  const folder = game.folders.find(f => f.type === 'Item' && f.name === MAGIC_FOLDER_NAME);
  const name = `${p.name?.trim() || L('DefaultItemName')} ${L('NameSuffix')}`;

  // Resolve the selected spells into FaDe item-spell entries — same shape the
  // system writes when a spell is dropped on a scroll ({action, castAs, uuid, name, cost})
  const sel = (p.category === 'misc' ? p.spellLevels || [] : p.effects || []).filter(s => s.name && s.uuid);
  const spellEntries = [];
  const spellDescs = [];
  const classNames = [];
  for (const s of sel) {
    const doc = await fromUuid(s.uuid).catch(() => null);
    let castAs = '';
    if (doc) {
      const classDocs = (await Promise.all((doc.system?.classes ?? []).map(c => fromUuid(c.uuid).catch(() => null))))
        .filter(d => d?.type === 'class');
      if (classDocs.length) {
        const cd = classDocs.length === 1 ? classDocs[0]
          : (classDocs.find(d => d.system.key === 'M') ?? classDocs.find(d => d.system.key === 'C') ?? classDocs[0]);
        castAs = `${cd.system.key}${doc.system?.spellLevel ?? ''}`;
      }
      for (const c of doc.system?.classes ?? []) if (c.name && !classNames.includes(c.name)) classNames.push(c.name);
      if (doc.system?.description) spellDescs.push(doc.system.description);
    }
    spellEntries.push({ action: 'cast', castAs, uuid: s.uuid, name: s.name, cost: 1 });
  }

  const subjKey = p.category === 'misc' ? `Subj_${p.subtype || 'item'}` : `Subj_${p.category}`;
  const spellWord = sel.length > 1 ? L('DescSpells') : L('DescSpell');
  const spellNames = sel.map(s => `"${s.name}"`).join(', ');
  const header = sel.length
    ? `<p>${L(subjKey)} ${L('DescContains')} ${spellWord} ${spellNames}${classNames.length ? ` ${L('DescFor')} ${classNames.join(', ')}` : ''}.</p>`
    : '';
  const description = header + spellDescs.map(d => `<p>${d}</p>`).join('') + summary;

  const common = {
    name,
    folder: folder?.id,
    img: iconFor(p),
    system: {
      cost: calc.total * 2, // market price ~2x creation cost (RC p.250)
      isIdentified: !!p.identified,
      isTreasure: true,
      description,
      gm: { notes: `${L('Enchanter')}: ${p.casterName} (${L('Lvl')} ${p.casterLevel}) — ${L('TotalCost')}: ${calc.total} ${L('CurrencyUnit')}` }
    }
  };

  if (p.category === 'weapon') {
    const bonus = Math.trunc(num(p.bonus)) || 0;
    const vsBonus = int(p.vsBonus);
    const base = getItemBase('weapon', p.weaponBase);
    // Ranged mods apply only if the base weapon can actually be used at range
    // (RC melee weapons like a mace must keep them at 0)
    const canMelee = base?.system?.canMelee !== false;
    const canRanged = !!base?.system?.canRanged;
    const mod = {
      dmg: canMelee ? bonus : 0, toHit: canMelee ? bonus : 0,
      dmgRanged: canRanged ? bonus : 0, toHitRanged: canRanged ? bonus : 0,
      vsGroup: {}
    };
    if (vsBonus > 0) mod.vsGroup[p.vsGroup || 'opponent'] = { dmg: vsBonus, toHit: vsBonus, special: vsGroupSpecial(p) };
    const sysOverride = { weight: num(p.enc), equippable: true, mod, cost: calc.total * 2 };
    if (spellEntries.length) sysOverride.spells = spellEntries;
    if (p.damageRoll?.trim()) sysOverride.damageRoll = p.damageRoll.trim();
    return foundry.utils.mergeObject(common, {
      type: 'weapon',
      img: base?.img || common.img,
      system: foundry.utils.mergeObject(foundry.utils.deepClone(base?.system || {}), sysOverride)
    });
  }
  if (p.category === 'ammo') {
    const bonus = Math.trunc(num(p.bonus)) || 0;
    const vsBonus = int(p.vsBonus);
    const base = getItemBase('ammo', p.ammoBase);
    const mod = { dmgRanged: bonus, toHitRanged: bonus, vsGroup: {} };
    if (vsBonus > 0) mod.vsGroup[p.vsGroup || 'opponent'] = { dmg: vsBonus, toHit: vsBonus, special: vsGroupSpecial(p) };
    const qty = Math.max(1, int(p.qty));
    return foundry.utils.mergeObject(common, {
      type: 'ammo',
      img: base?.img || common.img,
      system: foundry.utils.mergeObject(foundry.utils.deepClone(base?.system || {}), {
        weight: num(p.enc), quantity: qty, quantityMax: qty, mod, cost: calc.total * 2,
        ...(spellEntries.length ? { spells: spellEntries } : {})
      })
    });
  }
  if (p.category === 'armor') {
    const base = getItemBase('armor', p.armorBase);
    const sysOverride = { weight: num(p.enc), equippable: true, mod: Math.trunc(num(p.bonus)) || 0, cost: calc.total * 2 };
    if (spellEntries.length) sysOverride.spells = spellEntries;
    if (num(p.ac) > 0) sysOverride.ac = num(p.ac);
    return foundry.utils.mergeObject(common, {
      type: 'armor',
      img: base?.img || common.img,
      system: foundry.utils.mergeObject(foundry.utils.deepClone(base?.system || {}), sysOverride)
    });
  }
  // misc / construct / huge -> generic item
  const sys = { weight: num(p.category === 'huge' ? p.hugeWeight : p.weight) || 0 };
  if (p.category === 'misc') {
    sys.isUsable = true;
    // Equippable per FaDe compendium conventions (rings/worn items/wands & staves yes, consumables no)
    sys.equippable = !['potion', 'scroll'].includes(p.subtype || 'item');
    if (p.subtype === 'scroll') sys.unidentifiedName = L('Unidentified_scroll');
    if (spellEntries.length) sys.spells = spellEntries;
    if (p.mode === 'charges') {
      sys.charges = int(p.charges);
      sys.chargesMax = int(p.charges);
    }
    if (p.dmgFormula?.trim()) sys.dmgFormula = p.dmgFormula.trim();
  }
  return foundry.utils.mergeObject(common, { type: 'item', system: sys });
}

/** HTML summary embedded in the item description and the chat card. */
export function buildSummaryHtml(p, calc, rollResults) {
  const L = (k) => game.i18n.localize(`MAGIC.${k}`);
  let catLabel = L(`Cat_${p.category}`);
  if (p.category === 'misc' && p.subtype && p.subtype !== 'item') {
    catLabel += ` — ${L(`Subtype_${p.subtype}`)}`;
  }
  const rows = calc.breakdown
    .map(b => `<tr${b.info ? ' style="opacity:.55;font-style:italic"' : ''}><td>${b.label}${b.info ? ' *' : ''}</td><td style="text-align:right">${b.value.toLocaleString()} ${L('CurrencyUnit')}</td></tr>`)
    .join('');
  const rolls = calc.rolls
    .map(r => `<li>${r.label}: <b>${r.pct}%</b></li>`)
    .join('');
  const rollHtml = (rollResults || [])
    .map(r => `<li>${r.label} (${r.pct}%): <b>${r.roll}</b> — ${r.pass ? '&#10004;' : '&#10008;'}</li>`)
    .join('');

  return `
    <h3>${catLabel}</h3>
    <p><b>${L('Enchanter')}:</b> ${p.casterName} — ${L('Lvl')} ${p.casterLevel}, ${p.abilityKey?.toUpperCase() || 'INT'} ${p.casterAbility}</p>
    <table style="width:100%">${rows}
      <tr><td><b>${L('TotalCost')}</b></td><td style="text-align:right"><b>${calc.total.toLocaleString()} ${L('CurrencyUnit')}</b></td></tr>
      <tr><td>${L('MarketPrice')}</td><td style="text-align:right">${(calc.total * 2).toLocaleString()} ${L('CurrencyUnit')}</td></tr>
      <tr><td><b>${L('Days')}</b></td><td style="text-align:right"><b>${calc.days}</b></td></tr>
      <tr><td>${L('XPGain')} *</td><td style="text-align:right">${calc.xp.toLocaleString()} px</td></tr>
    </table>
    ${rolls ? `<p><b>${L('SuccessRolls')}:</b></p><ul>${rolls}</ul>` : ''}
    ${rollHtml ? `<p><b>${L('RollResults')}:</b></p><ul>${rollHtml}</ul>` : ''}`;
}

/** Create the Item (or upgrade an existing one) and whisper a summary card to GMs. */
export async function createMagicItem(p, calc, rollResults) {
  const L = (k) => game.i18n.localize(`MAGIC.${k}`);
  await ensureMagicFolder();
  const data = await buildItemData(p, calc, rollResults);
  const owner = p.ownerId ? game.actors.get(p.ownerId) : null;
  const target = (p.itemId && owner) ? owner.items.get(p.itemId) : null;
  let item, upgraded = false;
  if (target) {
    // Upgrade in place: merge the enchanted fields into the existing item
    const sys = foundry.utils.deepClone(data.system || {});
    if (sys.description) sys.description = `${target.system.description || ''}<hr>${sys.description}`;
    const update = { name: data.name, system: sys };
    // Drop vsGroup entries no longer present so the update fully replaces them
    for (const k of Object.keys(target.system?.mod?.vsGroup || {})) {
      if (!sys.mod?.vsGroup?.[k]) foundry.utils.setProperty(update, `system.mod.vsGroup.-=${k}`, null);
    }
    await target.update(update);
    item = target;
    upgraded = true;
  } else if (owner) {
    // The owner pays for it — the new item lands straight in their inventory
    delete data.folder;
    [item] = await owner.createEmbeddedDocuments('Item', [data]);
  } else {
    item = await Item.create(data);
  }
  if (owner) await deductFunds(owner, calc.total);
  const gmIds = game.users.filter(u => u.isGM).map(u => u.id);

  let catLabel = L(`Cat_${p.category}`);
  if (p.category === 'misc' && p.subtype && p.subtype !== 'item') {
    catLabel += ` — ${L(`Subtype_${p.subtype}`)}`;
  }
  const rows = calc.breakdown
    .map(b => `<tr${b.info ? ' style="opacity:.55;font-style:italic"' : ''}><td style="padding: 2px 0;">${b.label}${b.info ? ' *' : ''}</td><td style="text-align:right;padding: 2px 0;">${b.value.toLocaleString()} ${L('CurrencyUnit')}</td></tr>`)
    .join('');
  const rolls = calc.rolls
    .map(r => `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid rgba(176,106,224,0.25);"><span>${r.label}</span><b style="color:#ffd93d;">${r.pct}%</b></div>`)
    .join('');
  const rollHtml = (rollResults || [])
    .map(r => `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid rgba(176,106,224,0.25);"><span>${r.label} (${r.pct}%)</span><b style="color:${r.pass ? '#7fd77f' : '#ff6b6b'};">${r.roll} ${r.pass ? '&#10004;' : '&#10008;'}</b></div>`)
    .join('');
  const spellChips = (p.category === 'misc' ? p.spellLevels : p.effects || [])
    .filter(s => s.name)
    .map(s => `<span style="display:inline-block;background:rgba(176,106,224,0.15);border:1px solid rgba(176,106,224,0.4);border-radius:10px;padding:1px 8px;margin:2px;font-size:0.85em;">${s.name} (${s.level})</span>`)
    .join('');

  // Render the "(nuovo)" suffix as a small pill so long names stay readable
  const suffix = L('NameSuffix');
  const hasSuffix = item.name.endsWith(` ${suffix}`);
  const titleName = hasSuffix ? item.name.slice(0, -(suffix.length + 1)) : item.name;
  const suffixPill = hasSuffix ? `<span style="font-size:0.62em;background:rgba(176,106,224,0.18);border:1px solid rgba(176,106,224,0.5);border-radius:8px;padding:0 7px;vertical-align:middle;white-space:nowrap;">${suffix}</span>` : '';

  const content = `
<div class="magic-item-summary" style="background: linear-gradient(rgba(30, 30, 30, 0.95), rgba(30, 30, 30, 0.95)), url('systems/fantastic-depths/assets/cover.webp'); background-size: cover; background-position: center; border: 2px solid #7a4ab0; border-radius: 8px; padding: 12px; margin: 8px 0; color: #e0e0e0;">
  <h2 style="color: #c79aff; margin: 0 0 6px 0; border-bottom: 1px solid #7a4ab0; padding-bottom: 5px; text-shadow: 1px 1px 2px rgba(0,0,0,0.8); display:flex; align-items:center; gap:6px; font-size:1.4em; line-height:1.3;">
    <img src="${item.img}" style="width:30px;height:30px;border:none;flex:0 0 auto;"> <span>${titleName} ${suffixPill}</span>
  </h2>
  <div style="font-size:0.9em;color:#bbb;margin-bottom:8px;">${catLabel}${p.identified ? '' : ` · <span style="color:#b06ae0;">${L('Unidentified')}</span>`}${upgraded ? ` · <span style="color:#ffd93d;">${L('Upgraded')}</span>` : ''}</div>
  <div style="background: #1a1a1a; padding: 8px; border-radius: 4px; margin-bottom: 10px;">
    <strong style="color: #c79aff;">${L('Enchanter')}:</strong> ${p.casterName} — ${L('Lvl')} ${p.casterLevel}, ${(p.abilityKey || 'int').toUpperCase()} ${p.casterAbility}
  </div>
  ${spellChips ? `<div style="margin-bottom:10px;">${spellChips}</div>` : ''}
  <div style="background: #1a1a1a; padding: 8px; border-radius: 4px; margin-bottom: 10px;">
    <table style="width:100%;background:transparent;border:none;font-size:0.95em;margin:0;"><tbody>${rows}
      <tr style="border-top:1px solid rgba(176,106,224,0.4);"><td style="padding:4px 0;"><b>${L('TotalCost')}</b></td><td style="text-align:right;padding:4px 0;"><b style="color:#ffd93d;">${calc.total.toLocaleString()} ${L('CurrencyUnit')}</b></td></tr>
      <tr><td style="padding:2px 0;">${L('MarketPrice')}</td><td style="text-align:right;padding:2px 0;">${(calc.total * 2).toLocaleString()} ${L('CurrencyUnit')}</td></tr>
      <tr><td style="padding:2px 0;">${L('Days')}</td><td style="text-align:right;padding:2px 0;"><b>${calc.days}</b></td></tr>
      <tr><td style="padding:2px 0;">${L('XPGain')} *</td><td style="text-align:right;padding:2px 0;">${calc.xp.toLocaleString()} px</td></tr>
    </tbody></table>
  </div>
  ${rolls ? `<div style="background: #1a1a1a; padding: 8px; border-radius: 4px; margin-bottom: 10px;"><strong style="color:#c79aff;">${L('SuccessRolls')}:</strong>${rolls}</div>` : ''}
  ${rollHtml ? `<div style="background: #1a1a1a; padding: 8px; border-radius: 4px; margin-bottom: 10px;"><strong style="color:#c79aff;">${L('RollResults')}:</strong>${rollHtml}</div>` : ''}
  <div style="margin-top: 10px; padding-top: 8px; border-top: 1px dashed #666; font-size: 0.8em; color: #999; text-align: center;">
    <div><em>${owner ? `${L('ChargedTo')} ${owner.name} — ${calc.total.toLocaleString()} ${L('CurrencyUnit')}` : `${L('ItemCreatedIn')} "${MAGIC_FOLDER_NAME}"`}</em></div>
    <div>Mystara ${new Date().toLocaleString()}</div>
  </div>
</div>`;
  await ChatMessage.create({
    content,
    whisper: gmIds,
    speaker: { alias: game.i18n.localize('MAGIC.ChatSpeaker') }
  });
  return item;
}
