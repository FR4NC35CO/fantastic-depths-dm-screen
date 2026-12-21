// ==========================================
// PG + PX Manager - Module Entry Point
// For Fantastic Depths - Foundry VTT v13/v14
// By FR4NC35C0
// ==========================================

import { PGPXManagerApp } from './pg-px-app.mjs';
import { PGGenerator } from './pg-generator.mjs';
import { PXManager } from './px-manager.mjs';
import { rollAbilityCheck, rollSavingThrow, rollExploration } from './fade-rolls.mjs';
import { applyMetricConversion } from './metric-converter.mjs';
import { MetricPacksMenu } from './metric-packs-menu.mjs';
import { installRegionAoE, uninstallRegionAoE } from './region-aoe.mjs';
import { installAATemplateBridge, uninstallAATemplateBridge } from './aa-template-bridge.mjs';

const MODULE_ID = 'fantastic-depths-dm-screen';

// Global reference to active app instance for auto-refresh
globalThis.activePGPXApp = null;

// Global combat tracking state
globalThis.combatXP = 0;
globalThis.combatId = null;
globalThis.combatants = new Set();

// ==========================================
// Roll Request Handler - Gestore Richieste Tiro
// Delegates to FaDe registry / item.roll (no invent formulas)
// ==========================================

/**
 * @param {Actor} actor
 * @param {{ type: string, ability?: string, save?: string, skill?: string, roll?: string }} rollType
 * @param {Event|null} sourceEvent
 * @returns {Promise<{ rolled: boolean }>}
 */
async function executeRollRequest(actor, rollType, sourceEvent = null) {
  const { type, ability, save, skill, roll } = rollType;

  try {
    if (type === 'ability' && ability) {
      const ok = await rollAbilityCheck(actor, ability, sourceEvent);
      return { rolled: ok };
    }

    if (type === 'save' && save) {
      const ok = await rollSavingThrow(actor, save, sourceEvent);
      return { rolled: ok };
    }

    if (type === 'exploration' && skill) {
      const ok = await rollExploration(actor, skill, sourceEvent);
      return { rolled: ok };
    }

    if (type === 'roll' && roll) {
      const formula = '1d20';
      const rollResult = new Roll(formula);
      await rollResult.evaluate();
      rollResult.toMessage({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor: `${roll.toUpperCase()} ${formula} - ${rollResult.total}`
      });
      return { rolled: true };
    }

    return { rolled: false };
  } catch (err) {
    console.error('[fantastic-depths-dm-screen] Error executing roll request:', err);
    ui.notifications.error(game.i18n.localize('NOTIFY.RollRequestError'));
    return { rolled: false };
  }
}

// ==========================================
// RollTable Name Translation (English -> Italian)
// ==========================================

const ROLLTABLE_TRANSLATIONS = {
  'Rare Jewelry (50k)': 'Gioello Raro (50k)',
  'Common Jewelry (4k)': 'Gioielli Comuni (4k)',
  'Uncommon Jewelry (15k)': 'Gioiello Non-Comune (15k)',
  'Special Treasure Table': 'Tabella Tesoro Speciale',
  'Gem Value Table': 'Tabella Valore Gemme',
  'Jewelry Value Table': 'Tabella Valore Gioielli',
  'Magical Weapon (Basic)': 'Armi Magiche (Base)',
  'Magical Items (Adv.)': 'Oggetti Magici (Avanzato)',
  'Magical Items (Basic)': 'Oggetti Magici (Base)',
  'Magical Items (No Weapons)': 'Oggetti Magici (No Armi)',
  'Sword, Weapon or Armor(Basic)': 'Spada, Arma o Armatura (Base)',
  'Sword, Weapon or Armor (Basic)': 'Spada, Arma o Armatura (Base)',
  'Wishes Ring': 'Anello dei Desideri',
  'Elemental Adaptation Ring': 'Anello dell\'Adattamento Elementale',
  'Weapon Opponents': 'Arma Avversari',
  'Weapons Add. Mod. 10%': 'Armi con Mod. 10%',
  'Weapons Add. Mod. 15%': 'Armi con Mod. 15%',
  'Weapons Add. Mod. 20%': 'Armi con Mod. 20%',
  'Weapons Add. Mod. 25%': 'Armi con Mod. 25%',
  'Weapons Add. Mod. 30%': 'Armi con Mod. 30%',
  'Weapons Add. Mod. 40%': 'Armi con Mod. 40%',
  'Misc. Weapons (Class B)': 'Armi Varie (Classe B)',
  'Misc. Weapons (Class C)': 'Armi Varie (Classe C)',
  'Misc. Weapons (Class D)': 'Armi Varie (Classe D)',
  'Cursed Weapon Check': 'Controllo Arma Maledetta',
  'Cursed Sword Check': 'Controllo Spada Maledetta',
  'Intelligence of Sword': 'Intelligenza della Spada',
  'Additional Weapon Mods. (Swords)': 'Modificatori Arma Addizionale (Spade)',
  'Additional Weapon Mods (Misc)': 'Modificatori Arma Addizionale (Varia)',
  'Extraordinary Power': 'Potere Straordinario',
  'Extraordinary Power (NoReroll)': 'Potere Straordinario (Non Ri-Tira)',
  'Sword Primary Power': 'Spada Potere Primario',
  'Sword Primary Power (NoReroll)': 'Spada Potere Primario (TiroUnico)',
  'Swords (Class C)': 'Spade (Classe C)',
  'Swords (Class D)': 'Spade (Classe D)',
  'Weapon Talents': 'Talenti Arma',
  'Missile Weapons (Class D)': 'Armi a Distanza (Classe D)',
  'Missile Weapons Range (+1)': 'Gittata Armi a Distanza (+1)',
  'Missile Weapons Range (+2)': 'Gittata Armi a Distanza (+2)',
  'Missile Weapons Range (+3)': 'Gittata Armi a Distanza (+3)',
  'Missile Weapons Range (+4)': 'Gittata Armi a Distanza (+4)',
  'Missile Weapons Range (+5)': 'Gittata Armi a Distanza (+5)',
  'Missiles (Class A)': 'Proiettili (Classe A)',
  'Missile Talents': 'Talenti Proiettile',
  'Missile Talent 10%': 'Talento Proiettile 10%',
  'Missile Talent 15%': 'Talento Proiettile 15%',
  'Missile Talent 20%': 'Talento Proiettile 20%',
  'Missile Talent 25%': 'Talento Proiettile 25%',
  'Missile Talent 30%': 'Talento Proiettile 30%',
  'Cursed Armor Check': 'Controllo Armatura Maledetta',
  'AC Mod (Banded, Scale or Leather)': 'Mod CA (Bande, Scaglie o Pelle)',
  'AC Mod (Chain)': 'Mod CA (Maglia)',
  'AC Mod (Plate or Suit)': 'Mod CA (Piastre o Completa)',
  'AC Mod (Shield)': 'Mod CA (Scudo)',
  'Special Power 10%': 'Potere Speciale 10%',
  'Special Power 15%': 'Potere Speciale 15%',
  'Special Power 20%': 'Potere Speciale 20%',
  'Special Power 25%': 'Potere Speciale 25%',
  'Special Power 30%': 'Potere Speciale 30%',
  'Armor Special Powers': 'Poteri Speciali Armatura',
  'Armor Size Table': 'Tabella Dimensioni Armatura',
  'Staff of Element': 'Bastone Elementale',
  'Rod of the Wyrm': 'Verga del Wyrm',
  'Scrolls': 'Pergamene',
  'Cleric/Druid Scroll Spell Count': 'Conteggio Incantesimi su Pergamena (Chierico/Druido)',
  'Magic-User Scroll Spell Count': 'Incantesimi per pergamena - Mago',
  'Spell Catching': 'Intercetta Incantesimo',
  'Magic-User Scroll Spell Level': 'Livello Incantesimo Pergamena - Mago',
  'Cleric/Druid Scroll Spell Level': 'Livello Incantesimo su pergamena (Chierico/Druido)',
  'Spell Scrolls': 'Pergamene Incantesimi',
  'Dragon Control (gemstone)': 'Controllo del Drago (gemma)',
  'Dragon Control (normal)': 'Controllo del Drago (normale)',
  'Dragon Control (main)': 'Controllo del Drago (principale)',
  'Giant Control': 'Controllo Gigante',
  'Antidote Potion': 'Pozione antidoto',
  'Defense Potion': 'Pozione Difensiva',
  'Magic Rings': 'Anelli Magici',
  'Magic Armor': 'Armatura Magica',
  'Missile Weapons & Missiles (Adv.)': 'Armi a Distanza & Proiettili (Avanzato)',
  'Missile Weapon or Missile (Basic)': 'Armi a Distanza & Proiettili (Base)',
  'Misc.Weapons (Adv.)': 'Armi Varie (Avanzato)',
  'Misc. Weapons (Basic)': 'Armi Varie (Base)',
  'Wands, Staves, and Rods': 'Bacchette, Bastoni e Verghe',
  'Miscellaneous Items': 'Oggetti Vari',
  'Scrolls': 'Pergamene',
  'Potions': 'Pozioni',
  'Swords (Advanced)': 'Spade (Avanzato)',
  'Swords (Basic)': 'Spade (Base)',
  'Talisman of Elemental Travel': 'Talismano del Viaggio Elementale',
  'Ointment Type': 'Unguenti',
  'Egg of Wonder Creature Type': 'Uovo delle Meraviglie (Tipo Creatura)',
};

// Helper function to translate roll table names - Funzione helper per tradurre nomi delle tabelle di tiro
function translateRollTableName(englishName) {
  return ROLLTABLE_TRANSLATIONS[englishName] || englishName;
}

// ==========================================
// Hooks & Initialization
// ==========================================

Hooks.once('init', () => {
  console.log(`${MODULE_ID} | Initializing PG + PX Manager...`);
  
  // Register module settings
  registerSettings();
  
  // Preload templates
  preloadTemplates();

});

// Helper: mark roll-request row as completed (FaDe chat carries pass/fail)
async function updateRollRequestMessage(requestId, actorId, rolled) {
  const resultIcon = rolled
    ? '<span class="roll-result-icon" style="color: #ffd93d; font-weight: bold; font-size: 1.2em; margin-left: 10px;" title="Rolled">●</span>'
    : '<span class="roll-result-icon" style="color: #F44336; font-weight: bold; font-size: 1.2em; margin-left: 10px;">✗</span>';

  const chatMessage = game.messages.contents.find(m => m.content?.includes(requestId));
  if (chatMessage) {
    const $content = $(`<div>${chatMessage.content}</div>`);
    const $char = $content.find(`.roll-request-character[data-request-id="${requestId}"][data-actor-id="${actorId}"]`);
    if ($char.length > 0) {
      $char.find('.roll-request-icon').remove();
      $char.find('.roll-result-icon').remove();
      $char.append(resultIcon);
      await chatMessage.update({ content: $content.html() });
    }
  }
}

// Import roll tables from compendium into world using English (original) names
// FaDe looks up sub-tables by English name; Babele renames them in the compendium, breaking lookups.
// Solution: keep a copy in the world under the original English name.
async function ensureRollTablesInWorld() {
  if (!game.user.isGM) return;
  const pack = game.packs.get('fade-compendiums.roll-table-compendium');
  if (!pack) return;

  // Build reverse map: Italian name → English name
  const italianToEnglish = {};
  for (const [en, it] of Object.entries(ROLLTABLE_TRANSLATIONS)) {
    italianToEnglish[it] = en;
  }

  const index = await pack.getIndex({ fields: ['name'] });

  // Find folder or create it
  let folder = game.folders.find(f => f.type === 'RollTable' && f.name === 'FaDe-EN-Tables');
  if (!folder) {
    folder = await Folder.create({ name: 'FaDe-EN-Tables', type: 'RollTable', parent: null });
  }

  let imported = 0;
  for (const entry of index) {
    const italianName = entry.name;
    const englishName = italianToEnglish[italianName];
    if (!englishName) continue; // not in our translation map, skip

    // Import from compendium using translated (live) data - Babele translates doc.results in-memory
    const doc = await pack.getDocument(entry._id);
    if (!doc) continue;
    const rawData = doc.toObject();
    // Use translated text from live document results
    const translatedResults = doc.results.map(r => {
      const rObj = r.toObject();
      rObj.text = r.name ?? r.description ?? rObj.text;
      return rObj;
    });

    const existing = game.tables.getName(englishName);
    if (existing) {
      // Update existing table with freshly translated results
      await existing.update({ results: translatedResults });
    } else {
      await RollTable.create({
        ...rawData,
        results: translatedResults,
        name: englishName,
        folder: folder.id,
        _id: undefined
      });
      imported++;
    }
  }
  if (imported > 0) {
    console.log(`[fantastic-depths-dm-screen] Imported ${imported} roll tables to world under English names`);
  }
}

// Patch PlayerCombatForm._updateTrackedActor to add missing null-check (FaDe bug workaround).
// _updateTrackedActor is a class field arrow function (defined per-instance in constructor).
// FaDe registers it as a hook in _onFirstRender — so we patch _onFirstRender on the prototype
// to wrap _updateTrackedActor with a try/catch BEFORE it gets registered as a Foundry hook.
// game.fade.PlayerCombatForm is available after the 'init' hook (FaDe sets game.fade in init).
Hooks.once('afterFadeInit', () => {
  try {
    const PCF = game.fade?.PlayerCombatForm;
    if (!PCF?.prototype?._onFirstRender) {
      console.warn(`${MODULE_ID} | PlayerCombatForm not found, skipping patch`);
      return;
    }
    const origOnFirstRender = PCF.prototype._onFirstRender;
    PCF.prototype._onFirstRender = function(context, options) {
      // Wrap _updateTrackedActor with try/catch before FaDe registers it as a hook
      if (typeof this._updateTrackedActor === 'function' && !this._updateTrackedActor._patched) {
        const origFn = this._updateTrackedActor;
        this._updateTrackedActor = (actor, changes, opts, userId) => {
          try { origFn(actor, changes, opts, userId); } catch(e) { /* FaDe null-check bug - silently ignore */ }
        };
        this._updateTrackedActor._patched = true;
      }
      return origOnFirstRender.call(this, context, options);
    };
    console.log(`${MODULE_ID} | Patched PlayerCombatForm._onFirstRender to wrap _updateTrackedActor`);
  } catch(e) {
    console.warn(`${MODULE_ID} | Could not patch PlayerCombatForm:`, e);
  }
});

Hooks.once('ready', () => {
  console.log(`${MODULE_ID} | Module ready`);

  // Import roll tables with English names so FaDe sub-table lookups work with Babele active
  ensureRollTablesInWorld();

  // GM intercepts whisper messages from players containing roll result data
  Hooks.on('createChatMessage', async (chatMessage, options, userId) => {
    if (!game.user.isGM) return;
    const flagData = chatMessage.getFlag(MODULE_ID, 'rollResult');
    if (!flagData) return;
    
    const { requestId, actorId, rolled, success } = chatMessage.flags[MODULE_ID];
    // rolled preferred; legacy whispers used success
    await updateRollRequestMessage(requestId, actorId, rolled ?? success);

    // Delete the whisper message to keep chat clean
    await chatMessage.delete();
  });

  // Helper to escape regex special characters
  function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Use event delegation for roll request icons to ensure they work even after chat reload
  $(document).on('click', '.roll-request-icon', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    const $icon = $(e.currentTarget);
    const actorId = $icon.data('actor-id');
    const actor = game.actors.get(actorId);
    
    // Check if user is owner or GM
    const isOwner = actor?.testUserPermission(game.user, 'OWNER');
    const isGM = game.user.isGM;
    
    if (!isOwner && !isGM) {
      return;
    }
    
    const requestId = $icon.data('request-id');
    let rollTypes = $icon.data('roll-types');
    // Handle both string JSON and object
    if (typeof rollTypes === 'string') {
      rollTypes = JSON.parse(rollTypes || '[]');
    } else {
      rollTypes = rollTypes || [];
    }

    if (!actor) {
      ui.notifications.error(game.i18n.localize('NOTIFY.ActorNotFound'));
      return;
    }

    // FaDe systems own difficulty / formulas / chat; Ctrl skips FaDe dialogs
    let anyRolled = false;
    for (const rollType of rollTypes) {
      const result = await executeRollRequest(actor, rollType, e.originalEvent || e);
      if (result.rolled) anyRolled = true;
    }

    // Mark request row as completed (pass/fail lives in FaDe chat messages)
    if (requestId) {
      if (game.user.isGM) {
        await updateRollRequestMessage(requestId, actorId, anyRolled);
      } else {
        const gmUsers = game.users.filter(u => u.isGM).map(u => u.id);
        await ChatMessage.create({
          content: `<div class="fd-ds-roll-result" data-request-id="${requestId}" data-actor-id="${actorId}" data-rolled="${anyRolled}" style="display:none;"></div>`,
          whisper: gmUsers,
          flags: { [MODULE_ID]: { rollResult: true, requestId, actorId, rolled: anyRolled } }
        });
      }
    }
  });

  // Hide d20 roll icons for characters not owned by the current player
  Hooks.on('renderChatMessageHTML', (message, html, data) => {
    if (game.user.isGM) return; // GM sees all icons
    const $html = $(html);
    $html.find('.roll-request-character .roll-request-icon').each((i, icon) => {
      const $char = $(icon).closest('.roll-request-character');
      const actorId = $char.data('actor-id');
      if (actorId) {
        const actor = game.actors.get(actorId);
        if (!actor || !actor.isOwner) {
          $(icon).css('display', 'none');
        }
      }
    });
  });

  // Unified event delegation for treasure links and roll-table execute links
  // V14 fix: use document-level event delegation for reliability with dynamic chat content
  function registerTreasureLinkDelegation() {
    console.log(`[${MODULE_ID}] DEBUG: Registering treasure link event delegation`);
    // Use document as target to catch clicks anywhere, filter by class
    document.addEventListener('click', async (e) => {
      // Handle treasure macro links - check if click was on or inside a treasure link
      const treasureLink = e.target.closest('.pg-px-treasure-link');
      if (treasureLink) {
        e.preventDefault();
        e.stopPropagation();
        const uuid = treasureLink.dataset.uuid;
        if (!uuid) return;
        
        console.log(`[${MODULE_ID}] Treasure link clicked: ${uuid}`);
        
        try {
          const doc = await fromUuid(uuid);
          if (doc) {
            await doc.execute();
            console.log(`[${MODULE_ID}] Macro executed successfully`);
          } else {
            console.error(`[${MODULE_ID}] Could not find document with UUID: ${uuid}`);
            ui.notifications.error(game.i18n.localize('NOTIFY.MacroNotFound'));
          }
        } catch (err) {
          console.error('[fantastic-depths-dm-screen] Error executing macro:', err);
          ui.notifications.error(game.i18n.localize('NOTIFY.MacroError'));
        }
        return;
      }
      
      // Handle roll-table execute links
      const rollTableLink = e.target.closest('.roll-table-execute-link');
      if (rollTableLink) {
        e.preventDefault();
        e.stopPropagation();
        
        // Prevent multiple executions
        if (rollTableLink.dataset.processing === 'true') {
          return;
        }
        
        rollTableLink.dataset.processing = 'true';
        const uuid = rollTableLink.dataset.uuid;
        
        console.log(`[${MODULE_ID}] RollTable link clicked: ${uuid}`);
        
        try {
          const table = await fromUuid(uuid);
          if (table) {
            const drawOptions = CONFIG.ChatMessage?.modes?.gmRoll ? { messageMode: 'gmRoll' } : { rollMode: 'gmroll' };
            await table.draw(drawOptions);
            console.log(`[${MODULE_ID}] RollTable drawn successfully`);
          } else {
            console.error(`[${MODULE_ID}] Could not find table with UUID: ${uuid}`);
            ui.notifications.error(game.i18n.localize('NOTIFY.RollTableNotFound'));
          }
        } catch (err) {
          console.error('[fantastic-depths-dm-screen] Error executing roll-table:', err);
          ui.notifications.error(game.i18n.localize('NOTIFY.RollTableError'));
        } finally {
          // Reset processing flag after a short delay
          setTimeout(() => {
            rollTableLink.dataset.processing = 'false';
          }, 1000);
        }
      }
    });
    
    console.log(`[${MODULE_ID}] Event delegation for treasure/rolltable links registered`);
  }
  
  // Register immediately if game is already ready, otherwise wait for ready hook
  if (game.ready) {
    console.log(`[${MODULE_ID}] DEBUG: Game already ready, registering immediately`);
    registerTreasureLinkDelegation();
  } else {
    console.log(`[${MODULE_ID}] DEBUG: Waiting for ready hook`);
    Hooks.once('ready', registerTreasureLinkDelegation);
  }

  // Note: treasure links and roll-table execute links use event delegation for V14 compatibility
  // Le icone roll request usano event delegation globale per funzionare anche dopo il ricaricamento della chat

  // Setup combat tracking hooks
  setupCombatHooks();

  // Restore combat tracking state if a combat is already active (e.g. after GM page reload)
  if (game.user.isGM) {
    const activeCombat = game.combats.find(c => c.started) ?? game.combats.contents[0];
    if (activeCombat && !globalThis.combatId) {
      globalThis.combatId = activeCombat.id;
      globalThis.combatStarted = activeCombat.round > 0;
      globalThis.combatXP = 0;
      globalThis.combatants.clear();
      for (const combatant of activeCombat.combatants) {
        const token = combatant.token;
        const actor = combatant.actor;
        if (token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE) {
          const xp = actor?.system?.details?.xpAward || 0;
          globalThis.combatXP += xp;
          if (actor?.id) globalThis.combatants.add(actor.id);
        }
      }
      console.log(`[${MODULE_ID}] ready | Restored combat tracking | id=${globalThis.combatId} started=${globalThis.combatStarted} xp=${globalThis.combatXP}`);
    }
  }

  // Sync fade-compendiums packs with the metric setting (idempotent)
  applyMetricConversion(game.settings.get(MODULE_ID, 'useMetric'));

  // AoE on Regions chat interceptor (enabled by default)
  if (game.settings.get(MODULE_ID, 'useRegionAoE')) installRegionAoE();

  // AA template bridge: forward placed AoE regions to Automated Animations
  if (game.settings.get(MODULE_ID, 'useAATemplateBridge')) installAATemplateBridge();

  // Create Party/Seguaci folders if missing
  ensureFolders();
});

// Add button to Actor sidebar (GM only)
Hooks.on('renderActorDirectory', (app, html, data) => {
  if (!game.user.isGM) return;
  // V14: html is DOM element, wrap in jQuery
  const $html = $(html);
  const header = $html.find('.directory-header');
  if (!header.length) return;
  
  const button = $(`
    <button class="fd-ds-sidebar-btn" data-tooltip="${game.i18n.localize('BUTTON.Title')}">
      <i class="fas fa-book-open"></i> ${game.i18n.localize('BUTTON.Label')}
    </button>
  `);
  
  button.on('click', () => {
    if (!globalThis.activePGPXApp || !globalThis.activePGPXApp.rendered) {
      globalThis.activePGPXApp = new PGPXManagerApp();
      globalThis.activePGPXApp.render(true);
    } else {
      globalThis.activePGPXApp.bringToFront();
    }
  });
  
  header.append(button);
});

// Add star button to Scene Controls (left sidebar) - positioned after ghost control
Hooks.on('getSceneControlButtons', (controls) => {
  // V14: controls might be a Collection, convert to array
  const controlsArray = Array.isArray(controls) ? controls : Array.from(controls || []);
  
  const tokenGroup = controlsArray.find(c => c.name === 'token');
  
  if (tokenGroup && tokenGroup.tools) {
    // Ensure tools is array
    if (!Array.isArray(tokenGroup.tools)) {
      tokenGroup.tools = Array.from(tokenGroup.tools);
    }
    
    // Find the ghost/hidden tokens control index
    const ghostIndex = tokenGroup.tools.findIndex(t => 
      t?.name === 'invisibleToken' || t?.name === 'hidden' || t?.icon?.includes?.('ghost')
    );
    
    const buttonData = {
      name: 'fantastic-depths-dm-screen',
      title: 'PG+PX Manager',
      icon: 'fas fa-star',
      visible: game.user.isGM,
      onClick: () => {
        if (!globalThis.activePGPXApp || !globalThis.activePGPXApp.rendered) {
          globalThis.activePGPXApp = new PGPXManagerApp();
          globalThis.activePGPXApp.render(true);
        } else {
          globalThis.activePGPXApp.bringToFront();
        }
      },
      button: true
    };
    
    // Insert after ghost button if found, otherwise append
    if (ghostIndex >= 0) {
      tokenGroup.tools.splice(ghostIndex + 1, 0, buttonData);
    } else {
      tokenGroup.tools.push(buttonData);
    }
  }
});

/** Remove the on-screen DM Screen book icon from the action bar. */
function removeActionBarButton() {
  $('#ui-bottom .fd-ds-action-btn').remove();
}

/** Add the on-screen DM Screen book icon to the action bar (GM only, if setting enabled). */
function addActionBarButton(attempts = 0) {
  if (!game.user.isGM) return;
  if (!game.settings.get(MODULE_ID, 'showActionBarButton')) return;

  try {
    const $uiBottom = $('#ui-bottom');
    if (!$uiBottom.length) return;
    if ($uiBottom.find('.fd-ds-action-btn').length > 0) return;

    // The button only belongs inside the hotbar; if it is not rendered yet,
    // retry rather than appending to #ui-bottom (a flex column → it would
    // land on its own row above the bar).
    const $hotbar = $uiBottom.children('#hotbar').first().length
      ? $uiBottom.children('#hotbar').first()
      : $uiBottom.find('#hotbar, .hotbar').first();
    if (!$hotbar.length) {
      if (attempts < 20) setTimeout(() => addActionBarButton(attempts + 1), 500);
      return;
    }

    const button = $(`
      <div class="macro-slot fd-ds-action-btn" 
           style="margin: 4px 6px 4px 4px; flex: 0 0 auto; pointer-events: auto;">
        <button class="flexcol fd-ds-btn"
                data-tooltip="${game.i18n.localize('BUTTON.Title')}"
                style="width: 50px; height: 50px; pointer-events: auto; border-radius: 24px 24px 5px 5px; background-color: rgba(11, 10, 19, 0.4);"
                onmouseover="this.style.backgroundColor='#5b4f17'; this.querySelector('i').style.color='#FFD700'"
                onmouseout="this.style.backgroundColor='rgba(11, 10, 19, 0.4)'; this.querySelector('i').style.color=''">
          <i class="fas fa-book-open" style="font-size: 24px;"></i>
        </button>
      </div>
    `);

    button.find('.fd-ds-btn').on('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!globalThis.activePGPXApp || !globalThis.activePGPXApp.rendered) {
        globalThis.activePGPXApp = new PGPXManagerApp();
        globalThis.activePGPXApp.render(true);
      } else {
        globalThis.activePGPXApp.bringToFront();
      }
    });

    // Inside the hotbar as first child: the bar is flexrow, so it lands leftmost (left of slot 1)
    $hotbar.prepend(button);
  } catch (err) {
    console.error('[fantastic-depths-dm-screen] Error adding action bar button:', err);
  }
}

/** Apply show/hide for the on-screen book icon from the client setting. */
function refreshActionBarButton() {
  removeActionBarButton();
  addActionBarButton();
}

// Add DM Screen button to main action bar (top center) - Aggiunge pulsante DM Screen alla action-bar principale (in alto al centro)
Hooks.on('ready', () => {
  if (!game.user.isGM) return;
  // Wait for UI to be fully loaded
  setTimeout(() => addActionBarButton(), 1000);
});

// Re-insert the button whenever the hotbar re-renders (ApplicationV2 wipes custom children on re-render)
Hooks.on('renderHotbar', () => {
  if (!game.user.isGM) return;
  const btn = document.querySelector('.fd-ds-action-btn');
  const hotbar = document.querySelector('#ui-bottom #hotbar');
  if (!hotbar) return;
  if (btn) {
    // Exists but misplaced (e.g. appended before the hotbar first rendered) — move it in
    if (btn.parentElement !== hotbar) hotbar.prepend(btn);
  } else {
    addActionBarButton();
  }
});

// Debounce timer per evitare render multipli ravvicinati
let _updateActorDebounceTimer = null;

// Schedula render del DM Screen nel prossimo frame disponibile dopo un delay
function scheduleDMScreenRender() {
  if (_updateActorDebounceTimer) {
    clearTimeout(_updateActorDebounceTimer);
  }
  _updateActorDebounceTimer = setTimeout(() => {
    requestAnimationFrame(() => {
      if (globalThis.activePGPXApp?.rendered && !isCombatActive() && !isPlayerCombatFormOpen()) {
        globalThis.activePGPXApp.render(true);
      }
    });
  }, 300);
}

// Controlla se la PlayerCombatForm di FaDe è aperta
function isPlayerCombatFormOpen() {
  // V13: ui.windows è un oggetto {id: app}
  if (ui.windows) {
    for (const app of Object.values(ui.windows)) {
      if (app?.constructor?.name === 'PlayerCombatForm' && app.rendered) return true;
    }
  }
  // V14: foundry.applications.instances è una Map
  if (foundry?.applications?.instances) {
    for (const app of foundry.applications.instances.values()) {
      if (app?.constructor?.name === 'PlayerCombatForm' && app.rendered) return true;
    }
  }
  return false;
}

// Controlla se c'è un combattimento attivo
function isCombatActive() {
  return game.combat !== null && game.combat !== undefined;
}

// Auto-refresh when actors are updated (moved between folders, HP changes, etc.)
Hooks.on('updateActor', (actor, changes, options, userId) => {
  if (!globalThis.activePGPXApp || !globalThis.activePGPXApp.rendered) {
    return;
  }

  // Ignora sempre aggiornamenti di declaredAction (PlayerCombatForm di FaDe)
  if (changes.system?.combat?.declaredAction !== undefined ||
      changes.system?.declaredAction !== undefined ||
      changes.flags?.['fantastic-depths']?.declaredAction !== undefined) {
    return;
  }

  // Non fare render se c'è un combat attivo o la Player Combat Form è aperta
  if (isCombatActive() || isPlayerCombatFormOpen()) {
    return;
  }

  // Refresh on folder change
  if (changes.folder !== undefined) {
    scheduleDMScreenRender();
    return;
  }

  // Refresh on HP, level, or XP changes (stats shown in the manager)
  if (changes.system !== undefined) {
    // Check multiple possible HP paths (different systems use different paths)
    const hasHPChange = changes.system.attributes?.hp !== undefined ||
                        changes.system.hp?.value !== undefined ||
                        changes.system.health?.value !== undefined ||
                        changes.system.hitPoints?.value !== undefined;
    const hasLevelChange = changes.system.details?.level !== undefined;
    const hasXPChange = changes.system.details?.xp !== undefined;

    if (hasHPChange || hasLevelChange || hasXPChange) {
      scheduleDMScreenRender();
    }
  }
});

// Also refresh when actors are deleted
Hooks.on('deleteActor', (actor, options, userId) => {
  if (globalThis.activePGPXApp) {
    globalThis.activePGPXApp.render();
  }
});

// Track when app is closed to clear reference
Hooks.on('closeApplication', (app, html) => {
  if (app instanceof PGPXManagerApp) {
    globalThis.activePGPXApp = null;
  }
});

// Replace pause image with custom image using MutationObserver
Hooks.once('ready', () => {
  const pauseObserver = new MutationObserver(() => {
    const figure = document.querySelector('figure#pause');
    if (!figure) return;
    const img = figure.querySelector('img');
    if (img && !img.src.includes('blessed.webp')) {
      img.src = 'systems/fantastic-depths/assets/img/ui/blessed.webp';
    }
  });
  pauseObserver.observe(document.body, { childList: true, subtree: true, attributes: true });
});

// ==========================================
// Combat Tracking Hooks
// ==========================================

function setupCombatHooks() {
  
  // When combat is created, initialize tracking
  Hooks.on('createCombat', async (combat) => {
    if (!game.user.isGM) return;
    globalThis.combatXP = 0;
    globalThis.combatId = combat.id;
    globalThis.combatStarted = false;
    globalThis.combatants.clear();
  });
  
  // When combat is updated, track round progression
  Hooks.on('updateCombat', async (combat, changes) => {
    if (!game.user.isGM) return;
    // Track when combat actually starts (round advances beyond 0)
    if (combat.round > 0 && globalThis.combatId === combat.id) {
      globalThis.combatStarted = true;
    }
  });
  
  // When combat is deleted (End Combat in FaDe goes directly to delete)
  Hooks.on('deleteCombat', async (combat) => {
    if (!game.user.isGM) return;
    console.log(`[fantastic-depths-dm-screen] deleteCombat | combatId: ${globalThis.combatId}, combat.id: ${combat.id}, combatXP: ${globalThis.combatXP}, combatStarted: ${globalThis.combatStarted}`);
    if (globalThis.combatId === combat.id && globalThis.combatXP > 0 && globalThis.combatStarted) {
      // Wait a tick for FaDe's end-combat chat message to appear
      await new Promise(r => setTimeout(r, 300));
      // Check if FaDe posted an "end combat" chat message (only End Combat does this, not Delete Encounter)
      const recentMessages = game.messages.contents.slice(-10);
      const hasEndCombatMessage = recentMessages.some(m => {
        const content = m.content?.toLowerCase() || '';
        return content.includes('combat end') || content.includes('combattimento terminato') ||
               content.includes('end combat') || content.includes('fine combattimento') ||
               content.includes('combat has ended') || content.includes('il combattimento è terminato') ||
               content.includes('combat encounter has ended');
      });
      console.log(`[fantastic-depths-dm-screen] deleteCombat | hasEndCombatMessage: ${hasEndCombatMessage}, last msg: "${recentMessages.at(-1)?.content?.substring(0,80)}"`);
      if (hasEndCombatMessage) {
        await processCombatEnd(combat);
      } else {
        // Delete Encounter - reset without processing
        globalThis.combatXP = 0;
        globalThis.combatId = null;
        globalThis.combatStarted = false;
        globalThis.combatants.clear();
      }
    } else if (globalThis.combatId === combat.id) {
      // Reset tracking without processing (encounter deleted before starting)
      globalThis.combatXP = 0;
      globalThis.combatId = null;
      globalThis.combatStarted = false;
      globalThis.combatants.clear();
    }
  });
  
  // When combatant is added, accumulate XP if hostile
  Hooks.on('createCombatant', async (combatant, options, userId) => {
    if (!game.user.isGM) return;
    const combat = combatant.combat;
    
    // Initialize if this is our first combatant
    if (!globalThis.combatId && combat) {
      globalThis.combatId = combat.id;
      globalThis.combatXP = 0;
      globalThis.combatants.clear();
    }
    
    // Skip if not our tracked combat
    if (combat && combat.id !== globalThis.combatId) {
      return;
    }
    
    const token = combatant.token;
    const actor = combatant.actor;
    
    // Check if token is hostile (disposition -1)
    if (token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE) {
      const xpAward = actor?.system?.details?.xpAward || 0;
      if (xpAward > 0) {
        globalThis.combatXP += xpAward;
      }
      // Track combatant for treasure lookup (store actor ID)
      if (actor?.id) {
        globalThis.combatants.add(actor.id);
      }
    }
  });
  
}

async function processCombatEnd(combat) {
  // Prevent double execution from async race conditions
  if (globalThis._processingCombatEnd) return;
  globalThis._processingCombatEnd = true;
  
  // Process treasure tables from defeated monsters - Elabora le tabelle tesoro dai mostri sconfitti
  await processCombatTreasure(combat);
  
  // Save combat XP before resetting - Salva i PX di combattimento prima del reset
  const combatXPToApply = globalThis.combatXP;
  
  // Reset tracking - Resetta il tracciamento
  globalThis.combatXP = 0;
  globalThis.combatId = null;
  globalThis.combatStarted = false;
  globalThis.combatants.clear();
  globalThis._processingCombatEnd = false;
  
  // If no XP to apply, do nothing - Se non ci sono PX da applicare, non fare nulla
  if (combatXPToApply <= 0) {
    console.log(`[${MODULE_ID}] processCombatEnd | No XP to apply (combatXPToApply: ${combatXPToApply}), returning.`);
    return;
  }

  // Setting: show XP UI when combat ends (default true)
  if (!game.settings.get(MODULE_ID, 'showXPOnCombatEnd')) {
    console.log(`[${MODULE_ID}] processCombatEnd | showXPOnCombatEnd disabled, skipping XP UI (xp=${combatXPToApply})`);
    return;
  }
  
  console.log(`[${MODULE_ID}] processCombatEnd | combatXPToApply: ${combatXPToApply}, appOpen: ${!!(globalThis.activePGPXApp && globalThis.activePGPXApp.rendered)}, currentTab: ${globalThis.activePGPXApp?.currentTab}`);
  
  // If app is open, apply XP - Se l'app è aperta, applica i PX
  if (globalThis.activePGPXApp && globalThis.activePGPXApp.rendered) {
    const isOnAwardTab = globalThis.activePGPXApp.currentTab === 'award';
    console.log(`[${MODULE_ID}] processCombatEnd | App OPEN, isOnAwardTab: ${isOnAwardTab}`);
    
    if (!isOnAwardTab) {
      globalThis.activePGPXApp.currentTab = 'award';
      await globalThis.activePGPXApp.render(true);
      setTimeout(() => {
        console.log(`[${MODULE_ID}] processCombatEnd | setTimeout fired, calling _applyCombatXP(${combatXPToApply})`);
        globalThis.activePGPXApp?._applyCombatXP(combatXPToApply);
      }, 600);
    } else {
      console.log(`[${MODULE_ID}] processCombatEnd | Calling _applyCombatXP directly with ${combatXPToApply}`);
      globalThis.activePGPXApp._applyCombatXP(combatXPToApply);
    }
  } else {
    // App is closed - save XP to globalXP setting and open app - App chiusa: salva XP in globalXP e apri l'app
    console.log(`[${MODULE_ID}] processCombatEnd | App CLOSED, saving to settings and opening`);
    
    // Get current saved XP and accumulate - Ottieni XP salvati e accumula
    const currentSavedXP = game.settings.get(MODULE_ID, 'globalXP') || 0;
    const totalXP = currentSavedXP + combatXPToApply;
    
    // Save accumulated XP - Salva XP accumulati
    await game.settings.set(MODULE_ID, 'globalXP', totalXP);
    console.log(`[${MODULE_ID}] processCombatEnd | Saved totalXP: ${totalXP} to settings (current: ${currentSavedXP} + combat: ${combatXPToApply})`);
    
    // Open app automatically - Apri l'app automaticamente
    const app = new PGPXManagerApp();
    app.currentTab = 'award'; // Switch to award tab - Passa alla tab Assegna PX
    await app.render(true);
    ui.notifications.info(game.i18n.format('NOTIFY.CombatXPReady', { xp: combatXPToApply, total: totalXP }));
  }
}

// Process combat treasure from defeated monsters - Elabora il tesoro di combattimento dai mostri sconfitti
async function processCombatTreasure(combat) {
  // Read hostile combatants directly from the combat object for reliability
  // Build a list of unique actors by base actor ID, collecting names per treasure type
  const hostileCombatants = [];
  const seenActorIds = new Set();
  
  if (combat?.combatants) {
    for (const combatant of combat.combatants) {
      const token = combatant.token;
      const actor = combatant.actor;
      if (token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && actor) {
        // Use actor.id to avoid duplicates for same monster type (unlinked tokens share actor.id)
        if (!seenActorIds.has(actor.id)) {
          seenActorIds.add(actor.id);
          hostileCombatants.push(actor);
        }
      }
    }
  }
  
  // Fallback to tracked combatants if combat object didn't have data
  if (hostileCombatants.length === 0 && globalThis.combatants.size > 0) {
    for (const actorId of globalThis.combatants) {
      const actor = game.actors.get(actorId);
      if (actor) hostileCombatants.push(actor);
    }
  }
  
  if (hostileCombatants.length === 0) {
    return;
  }
  
  // Always use clickable treasure links (removed Italian module restriction)
  await processTreasureWithLinks(hostileCombatants);
}

// Process treasure with clickable links for English mode (no Babele translation issues)
async function processTreasureWithLinks(hostileCombatants) {
  const treasureTypes = new Set();
  const monsterNames = new Map();
  
  for (const actor of hostileCombatants) {
    const treasureText = (actor.system?.treasure || '').trim();
    if (!treasureText || treasureText.toLowerCase() === 'nil') continue;
    
    // Extract individual treasure type letters from various formats
    const individualTypes = treasureText.match(/[A-Z]/g) || [];
    for (const type of individualTypes) {
      treasureTypes.add(type);
      if (!monsterNames.has(type)) {
        monsterNames.set(type, []);
      }
      if (!monsterNames.get(type).includes(actor.name)) {
        monsterNames.get(type).push(actor.name);
      }
    }
  }
  
  if (treasureTypes.size === 0) return;
  
  // Build clickable links to compendium macros
  const compendium = game.packs.get('fade-compendiums.macro-compendium');
  if (!compendium) return;
  const index = await compendium.getIndex({ fields: ['name'] });

  const treasureLinks = [];
  for (const treasureLetter of treasureTypes) {
    const macroName = `Treasure Type ${treasureLetter}`;
    const entry = index.find(e => e.name === macroName);
    if (entry) {
      treasureLinks.push({
        letter: treasureLetter,
        name: game.i18n.format('TREASURE.Type', { type: treasureLetter }),
        uuid: `Compendium.fade-compendiums.macro-compendium.${entry._id}`
      });
    }
  }

  if (treasureLinks.length > 0) {
    await createTreasureLinksChatMessage(treasureLinks, monsterNames);
  }
}

async function createTreasureChatMessage(monsterTreasures) {
  const title = game.i18n.localize('TREASURE.Available');
  
  let content = `<h3>${title}</h3><ul>`;
  for (const { name, treasure } of monsterTreasures) {
    content += `<li><strong>${name}</strong>: ${treasure}</li>`;
  }
  content += `</ul>`;

  await ChatMessage.create({
    content: content,
    whisper: [game.users.activeGM.id],
    blind: false
  });
}

// Create clickable treasure links message
async function createTreasureLinksChatMessage(treasureLinks, monsterNames) {
  const title = game.i18n.localize('TREASURE.Available');
  const instruction = game.i18n.localize('TREASURE.ClickInstruction');
  
  // Reduced font size (h4 instead of h3) and added CSS for clickable links
  let content = `<h4 style="font-size: 1.1em; margin-bottom: 0.5em;">${title}</h4>`;
  content += `<p style="font-size: 0.9em; margin-bottom: 0.5em;">${instruction}</p>`;
  content += `<ul style="font-size: 0.9em;">`;
  
  for (const link of treasureLinks) {
    const names = monsterNames.get(link.letter) || ['Unknown'];
    const monsterName = Array.isArray(names) ? names.join(', ') : names;
    const uuid = link.uuid;
    // Added inline styles to make links look clickable
    content += `<li><strong>${monsterName}</strong> (${link.letter}): <a class="pg-px-treasure-link" data-uuid="${uuid}" style="cursor: pointer; text-decoration: underline; color: #ff6400; font-weight: bold;">${link.name}</a></li>`;
  }
  
  content += `</ul>`;

  console.log(`[${MODULE_ID}] DEBUG: Creating treasure message with content:`, content);
  
  await ChatMessage.create({
    content: content,
    whisper: [game.users.activeGM.id],
    blind: false
  });
}

// ==========================================
// Utility Functions
// ==========================================

// Register module settings - Registra le impostazioni del modulo
function registerSettings() {
  // Pending XP storage (per character) - Archiviazione PX in attesa (per personaggio)
  game.settings.register(MODULE_ID, 'pendingXP', {
    name: 'SETTINGS.PendingXP.Name',
    hint: 'SETTINGS.PendingXP.Hint',
    scope: 'world',
    config: false,
    type: Object,
    default: {}
  });
  
  // Global XP storage (total XP from combat) - Archiviazione PX globale (PX totali dal combattimento)
  game.settings.register(MODULE_ID, 'globalXP', {
    name: 'SETTINGS.GlobalXP.Name',
    hint: 'SETTINGS.GlobalXP.Hint',
    scope: 'world',
    config: false,
    type: Number,
    default: 0
  });
  
  // Default tab - Tab predefinita
  game.settings.register(MODULE_ID, 'defaultTab', {
    name: 'SETTINGS.DefaultTab.Name',
    hint: 'SETTINGS.DefaultTab.Hint',
    scope: 'client',
    config: true,
    restricted: true,
    type: String,
    choices: {
      party: 'SETTINGS.DefaultTab.Party',
      award: 'SETTINGS.DefaultTab.Award',
      pending: 'SETTINGS.DefaultTab.Pending',
      request: 'TABS.Request',
      generator: 'SETTINGS.DefaultTab.Generator',
      encounter: 'TABS.Encounter',
      magic: 'TABS.Magic'
    },
    default: 'party'
  });

  // Party membership source: Actor folder vs Fantastic Depths Party Tracker
  game.settings.register(MODULE_ID, 'partySource', {
    name: 'SETTINGS.PartySource.Name',
    hint: 'SETTINGS.PartySource.Hint',
    scope: 'world',
    config: true,
    restricted: true,
    type: String,
    choices: {
      folder: 'SETTINGS.PartySource.Folder',
      tracker: 'SETTINGS.PartySource.Tracker'
    },
    default: 'folder',
    requiresReload: true
  });

  // Show/hide the on-screen DM Screen book icon (per client, GM-only config)
  game.settings.register(MODULE_ID, 'showActionBarButton', {
    name: 'SETTINGS.ShowActionBarButton.Name',
    hint: 'SETTINGS.ShowActionBarButton.Hint',
    scope: 'client',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: () => refreshActionBarButton()
  });

  // Open/apply Award XP when combat ends with XP to award
  game.settings.register(MODULE_ID, 'showXPOnCombatEnd', {
    name: 'SETTINGS.ShowXPOnCombatEnd.Name',
    hint: 'SETTINGS.ShowXPOnCombatEnd.Hint',
    scope: 'client',
    config: true,
    restricted: true,
    type: Boolean,
    default: true
  });
  
  // Unit system setting (Metric vs Imperial) - Impostazione sistema unità (Metrico vs Imperiale)
  game.settings.register(MODULE_ID, 'useMetric', {
    name: game.i18n.localize('SETTINGS.UseMetric'),
    hint: game.i18n.localize('SETTINGS.UseMetricHint'),
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: false,
    onChange: async (value) => {
      await applyMetricConversion(value);
      ui.notifications.info(game.i18n.localize('SETTINGS.MetricReloading'));
      setTimeout(() => window.location.reload(), 1500);
    }
  });

  // Compendium packs selected for metric conversion (null = fade-compendiums default)
  game.settings.register(MODULE_ID, 'metricPacks', {
    name: 'Metric Packs',
    hint: 'Compendium pack collection IDs selected for metric conversion',
    scope: 'world',
    config: false,
    type: Array,
    default: null
  });

  game.settings.registerMenu(MODULE_ID, 'metricPacksMenu', {
    name: 'SETTINGS.MetricPacksMenu',
    label: 'SETTINGS.MetricPacksMenuLabel',
    hint: 'SETTINGS.MetricPacksMenuButtonHint',
    icon: 'fas fa-list-check',
    type: MetricPacksMenu,
    restricted: true
  });

  // AoE on Regions: chat Apply/Save buttons target all tokens in the named region (GM)
  game.settings.register(MODULE_ID, 'useRegionAoE', {
    name: 'SETTINGS.RegionAoE',
    hint: 'SETTINGS.RegionAoEHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: (value) => value ? installRegionAoE() : uninstallRegionAoE()
  });

  // AA template bridge: placed AoE regions trigger the matching AA Templates animation
  game.settings.register(MODULE_ID, 'useAATemplateBridge', {
    name: 'SETTINGS.AATemplateBridge',
    hint: 'SETTINGS.AATemplateBridgeHint',
    scope: 'world',
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
    onChange: (value) => value ? installAATemplateBridge() : uninstallAATemplateBridge()
  });

  // Foundry renders menus before settings - move the menu below the useMetric setting
  Hooks.on('renderSettingsConfig', (app, element) => {
    const root = element instanceof HTMLElement ? element : element?.[0];
    const menuGroup = root?.querySelector(`button[data-key="${MODULE_ID}.metricPacksMenu"]`)?.closest('.form-group');
    const metricGroup = root?.querySelector(`[name="${MODULE_ID}.useMetric"]`)?.closest('.form-group');
    if (menuGroup && metricGroup && menuGroup !== metricGroup) metricGroup.after(menuGroup);
  });

  // Internal flag to track if metric default has been set based on language - Flag interno per tracciare se il default metrico è stato impostato in base alla lingua
  game.settings.register(MODULE_ID, 'metricDefaultSet', {
    name: 'Metric Default Set',
    hint: 'Internal flag to track if metric system default has been set based on language',
    scope: 'world',
    config: false, // Hidden from user
    type: Boolean,
    default: false
  });

  // Pending XP chat message visibility (public or hidden) - Visibilità messaggio chat PX in attesa (pubblico o nascosto)
  game.settings.register(MODULE_ID, 'pendingChatPublic', {
    name: 'Pending Chat Public',
    hint: 'Whether the pending XP award chat message is public or GM-only',
    scope: 'world',
    config: false,
    type: Boolean,
    default: true
  });

  // Internal flag to track if macros have been copied for Italian language - Flag interno per tracciare se le macro sono state copiate per la lingua italiana
  game.settings.register(MODULE_ID, 'macrosCopiedForItalian', {
    name: 'Macros Copied for Italian',
    hint: 'Internal flag to track if treasure macros have been copied and translated for Italian language',
    scope: 'world',
    config: false, // Hidden from user
    type: Boolean,
    default: false
  });

  // Encounter state persistence - Persistenza stato generatore incontri
  game.settings.register(MODULE_ID, 'encounterState', {
    name: 'Encounter State',
    hint: 'Storage for encounter generator form values and last generated monsters',
    scope: 'client',
    config: false, // Hidden from user
    type: Object,
    default: {}
  });

  game.settings.register(MODULE_ID, 'generatorState', {
    name: 'Generator State',
    hint: 'Storage for character generator form values',
    scope: 'client',
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register(MODULE_ID, 'magicState', {
    name: 'Magic State',
    hint: 'Storage for magic item creation form values',
    scope: 'client',
    config: false,
    type: Object,
    default: {}
  });
}

// Preload Handlebars templates - Precarica i template Handlebars
async function preloadTemplates() {
  const templatePaths = [
    `modules/${MODULE_ID}/templates/main.html`,
    `modules/${MODULE_ID}/templates/party-tab.html`,
    `modules/${MODULE_ID}/templates/award-tab.html`,
    `modules/${MODULE_ID}/templates/pending-tab.html`,
    `modules/${MODULE_ID}/templates/generator-tab.html`,
    `modules/${MODULE_ID}/templates/encounter-tab.html`
  ];
  
  // V14: loadTemplates is namespaced under foundry.applications.handlebars
  const loadFn = foundry.applications?.handlebars?.loadTemplates || loadTemplates;
  return loadFn(templatePaths);
}

// Ensure Party and Seguaci/Retainers folders exist - Assicura che le cartelle Party e Seguaci/Retainers esistano
async function ensureFolders() {
  const partyFolderName = game.i18n.localize('FOLDER.Party');
  const retainerFolderName = game.i18n.localize('FOLDER.Retainers');

  // Party folder (match either localized or English name)
  let partyFolder = game.folders?.find(f =>
    f.type === 'Actor' && /^(party)$/i.test(f.name)
  );

  if (!partyFolder && game.user.isGM) {
    partyFolder = await Folder.create({
      name: partyFolderName,
      type: 'Actor',
      parent: null
    });
    ui.notifications.info(game.i18n.format('NOTIFY.FolderCreated', { name: partyFolderName }));
  }

  // Retainers/Seguaci folder
  let seguaciFolder = game.folders?.find(f =>
    f.type === 'Actor' && /^(seguaci|retainers)$/i.test(f.name)
  );

  console.log(`[fantastic-depths-dm-screen] ensureFolders | lang=${game.i18n.lang} | targetName=${retainerFolderName} | found=${seguaciFolder?.name ?? 'NONE'} | isGM=${game.user.isGM}`);

  if (!seguaciFolder && game.user.isGM) {
    seguaciFolder = await Folder.create({
      name: retainerFolderName,
      type: 'Actor',
      parent: null
    });
    ui.notifications.info(game.i18n.format('NOTIFY.FolderCreated', { name: retainerFolderName }));
  } else if (seguaciFolder && game.user.isGM && seguaciFolder.name !== retainerFolderName) {
    console.log(`[fantastic-depths-dm-screen] Renaming "${seguaciFolder.name}" → "${retainerFolderName}"`);
    await seguaciFolder.update({ name: retainerFolderName });
  }
}

// ==========================================
// Global Exports
// ==========================================

window.PGPXManager = {
  app: PGPXManagerApp,
  generator: PGGenerator,
  pxManager: PXManager,
  MODULE_ID
};

console.log(`${MODULE_ID} | Module loaded successfully`);
