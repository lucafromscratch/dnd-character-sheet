# Catalogo SRD 5.2.1 italiano

La base inclusa in `src/data` è una selezione destinata alla scheda personaggio.
Avviare l’app, creare una scheda e consultare le regole non richiede un PDF o pacchetti aggiuntivi.

## Fonte e modifiche

Il documento di riferimento è `IT_SRD_CC_v5.2.1.pdf`, versione italiana di 405 pagine.
[Pagina ufficiale](https://www.dndbeyond.com/srd) · [Copia del PDF consultata](https://github.com/massimobarbieri/DND-SRD-IT/blob/4f596699c069422bcf2eeba0e057367402756a8c/srd/5.2.1/pdf/IT_SRD_CC_v5.2.1.pdf) · [Attribuzione e licenza](../public/ATTRIBUTION.txt)

SHA-256 del PDF

```text
a7b88b0cd4f6424624cf5046c96755652985a27a2d405e30948e44b1f5e1f718
```

Le descrizioni provengono dal PDF italiano. I titoli, le interruzioni di riga, le tabelle e gli elenchi
sono adattati allo schermo. L’app riassume alcuni tratti, le opzioni e le introduzioni delle sezioni.
Le regole strutturate e le progressioni usano lo schema di gioco esistente. I riferimenti di pagina
seguono il PDF italiano e possono cambiare se un pacchetto sostituisce una voce.

| Contenuto incluso | Pagine |
| --- | --- |
| 12 classi con 20 livelli e 12 sottoclassi | 32–92 |
| 4 background | 93 |
| 9 specie e relativi tratti | 94–97 |
| 17 talenti | 98–100 |
| Equipaggiamento, proprietà e padronanze | 101–113 |
| 339 incantesimi, inclusi 27 trucchetti | 121–201 |
| 14 condizioni del glossario | 202–219 |

Il bestiario del Master usa anche sette profili di combattimento sintetici
adattati dall’[edizione inglese dell’SRD 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf),
alle pagine 261, 290, 312, 325–326, 343–344, 347 e 364. I dati numerici
e le formule sono in `src/lib/creatures.js`. Nomi e note abbreviate sono
tradotti nei dizionari dell’interfaccia. I profili appartengono agli
strumenti del Master e restano separati dai pacchetti della scheda.

I profili includono i sei modificatori dei tiri salvezza. Le risoluzioni
in `src/lib/spellProfiles.js` associano gli ID del catalogo a formule ed
effetti. Per le aree e le condizioni del tavolo si veda anche il
[glossario delle regole 2024](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary).
La griglia approssima le aree usando i centri delle caselle.
Le manovre del Maestro di Battaglia vengono dai pacchetti dell’utente.

Per le reazioni, gli attacchi di opportunità e l’ordine dei modificatori
ai danni, il tavolo segue le sezioni *Reactions*, *Opportunity Attacks* e
*Resistance and Vulnerability* delle [regole base 2024](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game).
Le difese di scheletro e zombi sono tratte dalle pagine 325 e 343
dell’[SRD 5.2.1 in inglese](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf).

La gestione dei PF riusa `src/lib/health.js` tra scheda e tavolo.
I riferimenti sono le sezioni *Dropping to 0 Hit Points* e *Temporary
Hit Points* delle [regole base 2024](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game),
la condizione *Unconscious* nel [glossario](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary)
e le voci *Healer’s Kit* e *Potion of Healing* in
[Equipment](https://www.dndbeyond.com/sources/dnd/br-2024/equipment).

Per le mani e il ritorno in vita si applicano le voci *Attack*, *Dead*
e *Unconscious* del [glossario 2024](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary)
e le [interazioni con gli oggetti](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game).
I tempi e la concentrazione seguono [Casting a Spell](https://www.dndbeyond.com/sources/dnd/br-2024/spells).
I cinque [incantesimi di ritorno in vita](https://www.dndbeyond.com/sources/dnd/br-2024/spell-descriptions)
sono nel catalogo italiano alle pagine 179–181 dell’SRD.
La [guida del tavolo](tavolo.md#ritorno-in-vita-e-oggetti-a-terra) specifica
come il programma gestisce i corpi, le scelte del Master e le quantità.

Le categorie, i tempi di vestizione, l’addestramento e la Forza richiesta
seguono la [tabella Armor delle regole 2024](https://www.dndbeyond.com/sources/dnd/br-2024/equipment#Armor)
e le voci dell’SRD italiano a pagina 104. Per la CA senza armatura si
vedano le [classi del monaco e del barbaro](https://www.dndbeyond.com/sources/dnd/br-2024/character-classes).
La [guida alle armature](tavolo.md#scudi-e-armature) spiega come l’app
conta i [round da sei secondi](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game)
e come tratta i cambi interrotti.

## Manutenzione

Gli ID e i campi strutturali sono inglesi. Un ID resta stabile anche quando cambia il titolo italiano.
Ad esempio `arcane_hand` identifica **Mano arcana** nell’SRD. Una scheda che usa questo ID
continua a trovare lo stesso incantesimo dopo la sostituzione del catalogo.
Per 17 incantesimi con vecchi ID italiani o inglesi, la migrazione riconosce le impronte UUIDv5
degli ID precedenti. Si applica ai riferimenti delle schede e ai dati dei pacchetti prima
del controllo dei duplicati, conservando i file originali e i testi scritti dall’utente.

Per aggiornare la base confronta i contenuti con il PDF della versione di destinazione,
conserva le relazioni e aggiorna la provenienza, l’attribuzione, il manifest e i test di versione.
Per un testo a colonne controlla anche le ultime frasi e le righe delle tabelle.

```sh
npm ci
npm run pack:validate
npm test
npm run build
```

La suite pubblica verifica riferimenti, progressioni, combinazioni di origini e descrizioni campione.
L’esportazione `npm run pack:build` legge solo il catalogo incluso, anche se il browser ha caricato altri dati.
Per importazioni, priorità e test aggiuntivi vedi [Pacchetti dati](data-packages.md).
