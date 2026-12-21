# DEVLOG — Diario di progettazione

Log dei progressi di sviluppo del modulo. Aggiornare a ogni sessione di lavoro
e SEMPRE prima di una release (le note di release restano in inglese su GitHub).

## 2026-12-21 — Release 1.4.5 · Tab "Crea Oggetti Magici" + Prezzatura compendio

### Tab Crea Oggetti Magici (`magic-tab.html`, `scripts/magic-items.mjs`)
- Calcolatore completo costi di creazione da Rules Cyclopedia (pp. 250-255):
  incantamento iniziale `prezzo × ingombro × 5` (armi, min 100) / `÷3` (armature, min 3000),
  bonus ±N = `iniziale × |bonus|`, bonus vs avversario = `iniziale/2 × N` con
  restrizioni −10% cad. (classe/specie/nominato), effetti incantesimo
  `livello × 1.000`, permanenza +5×, restrizioni effetto −10% cad.
- Categorie: arma, armatura, munizioni, misc (bacchetta/bastone/pozione/pergamena/anello),
  costrutto, veicolo enorme.
- Potenziamento oggetto esistente: dropdown OGGETTO sull'inventario del
  proprietario, autofill bonus a N+1. Costo sempre pieno RC (il potenziamento
  graduale homebrew è stato implementato e poi RIMOSSO — spaccava l'equilibrio).
- Fix: il prezzo base viene dal tipo mundano risolto per nome ("Mazza +2" → "Mazza"),
  NON da `system.cost` dell'oggetto (che è il valore magico). Warning
  `WarnSuspectPrice` se il match fallisce su oggetto già magico.
- Warning `WarnCursed` su bonus negativo: l'RC non prevede la creazione di
  oggetti maledetti (nascono solo dalle tabelle tesori; i tiri falliti rovinano
  l'oggetto, non lo maledicono).
- Componente speciale: dropdown sull'inventario del proprietario filtrato ai
  tipi equipaggiamento (`item/weapon/armor/ammo/light/treasure`), mostra
  valore `cost × qty`. Solo informativo, non consumato su Crea.
- Restrizioni effetti: tooltip chiarisce che valgono solo per effetti che
  agiscono CONTRO avversari (non per Luce Magica ecc.). Distinzione manuale:
  i dati FaDe non hanno flag "bersaglio avversario".

### Pannello "Prezzatura" (`compendium-pricing.mjs`, `templates/compendium-pricing.html`)
- Scansiona `fade-compendiums.item-compendium` (441 oggetti, cartelle
  ricorsive), classifica BONUS/SPELL/NESSUNO, calcola costo creazione RC,
  mostra valore di mercato (×2), raggruppa per tipo, dettaglio con
  breakdown/warnings/assunzioni.
- "Applica prezzi": scrive `system.cost` = mercato in batch, sblocca il pack,
  scarica backup JSON `fade-cost-backup-<ts>.json` prima di scrivere.
- Note dati: bonus armature in `system.mod` scalare; anelli/poteri via
  ActiveEffects; `system.spells[].action` = consume/cast/none; livelli
  incantesimo risolti via UUID nel pack.

### Altro
- Fix v14: bottone nella hotbar — race condition, il bottone finiva sopra la
  barra se `#hotbar` non era ancora renderizzato. Ora retry ≤20× e re-dock su
  `renderHotbar` anche se il bottone esiste ma è fuori posto.
- Decidioni RC confermate: "Ritornante" non è un talento prezzabile (RC lo
  tratta come proprietà delle armi da lancio, torna solo se il lancio manca);
  per incantare serve CONOSCERE l'incantesimo (le pergamene non bastano).

## Versioni precedenti (da git log)
- 1.4.4: forward regioni AoE piazzate ad Automated Animations; pulsanti
  Apply/Save in chat per bersagliare token in regione nominata.
- 1.4.x: conversione metrica compendi (solo `system.movement.modes.N.base`),
  caricamento encounter con overlay; fix update veicoli e batch.
- ≤1.3.x: party tracker, distribuzione PX, generatore PG, richieste tiri.

## Note di processo
- Mirror locale del modulo installato:
  `C:\Users\Francesco\AppData\Local\FoundryVTT\Data\modules\fantastic-depths-dm-screen`
  → sincronizzare dopo ogni modifica (Foundry reinstallando un modulo
  CANCELLA la cartella e perde i file dev).
- Il `module.json` installato usa versione `X.Y.Z-dev` maggiore dell'ultima
  release per impedire che Foundry proponga un update e retroceda la copia.
