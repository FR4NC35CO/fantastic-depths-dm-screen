// ==========================================
// AA Template Bridge
// FaDe piazza i "template" AoE come Regioni (flags.core.MeasuredTemplate)
// tramite il bottone "Place Template" delle chat card: AA non riceve
// nessun trigger perche' le card specialAbility non emettono hook.
// Questo bridge inoltra la regione creata ad Automated Animations
// (playAnimation -> autorec "Templates" per nome item).
// ==========================================

let hookId = null;

/** Item dalla chat card che ha generato il template (messageId -> itemuuid). */
async function resolveItem(region) {
  const messageId = region.getFlag(game.system.id, 'messageId');
  const msg = messageId ? game.messages.get(messageId) : null;
  const itemUuid = msg?.getFlag(game.system.id, 'itemuuid');
  if (itemUuid) {
    const item = await fromUuid(itemUuid).catch(() => null);
    if (item) return item;
  }
  return { name: region.name ?? 'Area Template' };
}

/** Token sorgente dall'owneruuid della chat card. */
async function resolveToken(region, item) {
  const messageId = region.getFlag(game.system.id, 'messageId');
  const msg = messageId ? game.messages.get(messageId) : null;
  const ownerUuid = msg?.getFlag(game.system.id, 'owneruuid');
  const owner = ownerUuid ? await fromUuid(ownerUuid).catch(() => null) : null;
  const actorId = owner?.actor?.id ?? owner?.actorId ?? owner?.id ?? item?.actor?.id ?? null;
  if (actorId) {
    const t = owner?.object ?? canvas.tokens.placeables.find(
      tok => (tok.actor?.id ?? tok.document?.actorId) === actorId);
    if (t) return t;
  }
  return canvas.tokens.controlled?.[0] ?? null;
}

async function onCreateRegion(region, options, userId) {
  try {
    if (userId !== game.user.id) return;
    if (!region?.flags?.core?.MeasuredTemplate) return;
    const AA = window.AutomatedAnimations;
    if (typeof AA?.playAnimation !== 'function') return;

    const item = await resolveItem(region);
    const token = await resolveToken(region, item);

    await AA.playAnimation(token, item, {
      templateData: region,
      isTemplate: true,
      workflow: region
    });
  } catch (err) {
    console.warn('fantastic-depths-dm-screen | AA template bridge:', err);
  }
}

/** Attiva il bridge verso Automated Animations (idempotente). */
export function installAATemplateBridge() {
  if (hookId !== null) return;
  hookId = Hooks.on('createRegion', onCreateRegion);
  console.log('fantastic-depths-dm-screen | AA template bridge attivo');
}

/** Disattiva il bridge. */
export function uninstallAATemplateBridge() {
  if (hookId === null) return;
  Hooks.off('createRegion', hookId);
  hookId = null;
  console.log('fantastic-depths-dm-screen | AA template bridge disattivato');
}
