# Pacchetti dati v2

La build contiene la [base SRD italiana](srd.md). Gli altri pacchetti sono locali e facoltativi.
Per distribuirli occorrono i diritti sui rispettivi contenuti.

## custom.json

La libreria personale ha un formato proprio. La trovi in **Preferenze → Contenuti personali**.
Usa il [JSON di esempio](examples/custom.json) oppure esporta la libreria, anche vuota.
Il file contiene un oggetto `manifest` con `id` uguale a `custom` e `schemaVersion` uguale
a `1`. Le liste in `data` sono facoltative. Le liste omesse diventano vuote quando si
sostituisce la libreria. L’app controlla il file prima di salvare in IndexedDB, in una
voce indipendente dai pacchetti dei manuali.

| Lista | Contenuto | Campi specifici |
| --- | --- | --- |
| `weapons` | Armi e attacchi | `damageDice` obbligatorio, `damageType`, `extraBonus`, `extraDamageBonus`, `properties`, `range`, `weight`, `mastery`, `baseWeaponId` |
| `items` | Oggetti, armature e scudi | `weight`, eventuale `armor` con `category` e `ac` |
| `spells` | Incantesimi | `level` obbligatorio da 0 a 9, `school`, `castingTime`, `components`, `range`, `duration`, `ritual`, `concentration` |
| `traits` | Tratti descrittivi | Campi comuni |
| `feats` | Talenti personali | Oggetto `benefits` dell’editor dei talenti |

Ogni modello richiede `id` e `name`. Puoi aggiungere una `description`. Il peso è in kg.
Per `id` usa lettere inglesi, cifre, punti, trattini e trattini bassi. Mantieni lo stesso
ID nella stessa lista per aggiornare un modello anche quando ne cambi il nome.
La [validazione](../src/lib/customContent.js) rifiuta ID ripetuti nella stessa lista e campi
estranei. I talenti inseriti dalla scheda mantengono il comportamento dell’editor personale.
Aggiornare un modello modifica le informazioni visualizzate e lascia invariati i benefici
già applicati durante la creazione guidata.

La scheda esportata conserva i valori effettivi, il riferimento `customRef` e l’elenco
`customOverrides` dei campi modificati localmente. I campi strutturati come `armor` e
`benefits` valgono ciascuno come un singolo campo. Eliminando il modello si mantengono
gli ultimi valori salvati su ogni scheda. Reimportando lo stesso ID il collegamento
si riattiva. Le voci precedenti prive di riferimento rimangono personali finché
il giocatore sceglie di condividerle.

## Uso nell'app

1. Apri **Preferenze → Pacchetti dati** dalla schermata iniziale o dalla scheda personaggio.
   Su telefono, dalla scheda, trovi **Preferenze** nel menu **Altro**.
2. Scegli **Importa pacchetto JSON** e seleziona un file v2 da una fonte attendibile.
   Il pulsante **Importa scheda** nella schermata iniziale serve ai personaggi.
3. Controlla nome, versione e ID. Dopo la conferma l'app salva la modifica e ricarica la pagina.
   Puoi annullare prima del salvataggio. Un nuovo ID va in fondo alla lista e ha priorità maggiore.
   Se l'ID esiste, la sostituzione mantiene la posizione precedente, anche se cambia la versione.
4. **Disattiva** esclude il manuale dal catalogo conservando il file sul dispositivo.
   **Attiva** lo rende di nuovo disponibile. Reimportare un pacchetto disattivato lo riattiva.
   Per eliminare il file dal browser scegli **Rimuovi** accanto al pacchetto e conferma.
   Se un altro pacchetto dipende dai contenuti rimossi, correggi o rimuovi prima quello dipendente.
   Le schede che usano voci esclusive di un pacchetto potrebbero perdere l'accesso a quei contenuti.
5. Dopo l'importazione puoi scegliere **Disattiva** accanto a **SRD 5.2.1** per usare solo
   i pacchetti attivi. Puoi riattivarlo con **Attiva**. La scelta vale per tutti i personaggi
   in questo browser e lascia invariata la libreria `custom.json`.
   I manuali attivi devono fornire insieme tutte le collezioni e le regole richieste.
   Se hai solo supplementi, l'app ti avvisa e mantiene attivo l'SRD.
   Se disattivi o rimuovi l'ultimo pacchetto attivo, la conferma include la riattivazione dell'SRD.

I file vengono letti sul dispositivo e conservati in IndexedDB. L'app non li invia a un server.
L'archivio è separato per profilo del browser e origine del sito (protocollo, dominio e porta).
Conserva i file originali separatamente dalle schede. Cancellare i dati del sito o chiudere una
sessione privata può eliminare l'archivio. Su un altro dispositivo occorre reimportare i pacchetti.

## Schede con contenuti mancanti

L'avviso **Contenuti mancanti** appare nella lista dei personaggi recenti e sulla scheda.
Espandi **Voci mancanti** per vedere nomi, ID e pacchetti di provenienza conosciuti.
Con **Pacchetti dati** puoi importare di nuovo il file, anche dal telefono.
La scheda rimane consultabile, modificabile ed esportabile.

- I nuovi riferimenti scelti dai selettori di armi, inventario e incantesimi includono
  la fonte. Se questa viene disattivata, la scheda segnala la voce mancante anche
  se un altro manuale usa lo stesso ID. I riferimenti storici privi di fonte e le
  regole automatiche continuano a usare l’ID generico del catalogo composto.
- Quando mancano classi, sottoclassi, privilegi o relative scelte, l'app sospende l'avanzamento
  e conserva la classe armatura salvata. Anche un oggetto equipaggiato mancante sospende
  il calcolo automatico della CA. Un incantesimo mancante da solo lascia disponibile l'avanzamento.
- Le scelte, le risorse spese e gli ID salvati rimangono nella scheda. Alla ricarica
  l'app ripete la verifica e ripristina le funzioni che hanno di nuovo i dati necessari.

Il [controllo dei riferimenti](../src/lib/characterCatalog.js) aggiorna `meta.catalogRefs`
all'apertura, al salvataggio e all'esportazione JSON. Le chiavi identificano il tipo di voce e l'ID.
I valori contengono le etichette utili e, quando disponibili, la collezione di origine,
`packageId` e `packageName`. Il JSON della scheda non incorpora i file dei pacchetti.
I dati già presenti nella scheda, comprese le descrizioni, restano nell'esportazione.
Le schede più vecchie possono avere soltanto gli ID. Se il relativo contenuto è già assente,
l'app può mostrare un avviso anche senza conoscere il pacchetto d'origine.

## Avvio e recupero

Il [gestore](../src/lib/data/packageManager.js) legge i pacchetti dall'[archivio](../src/lib/data/packageStorage.js)
prima di inizializzare il registro. L'app verifica il catalogo completo prima di ogni modifica.
Quando `disabled` contiene l'identificatore riservato `#srd`, l'app compone il catalogo su base
vuota e carica solo i pacchetti attivi. La tabella di migrazione degli ID delle vecchie schede
rimane disponibile anche con l'SRD disattivato.
L'ordine e i file vengono salvati in un'unica transazione. Una modifica concorrente da un'altra scheda
del browser blocca il salvataggio finché non ricarichi la pagina.

Se IndexedDB non è disponibile, l'app usa il catalogo incluso e disabilita l'importazione.
Se i pacchetti salvati risultano incompatibili all'avvio, vengono esclusi insieme e rimangono
in archivio. In **Preferenze** puoi leggere i dettagli dell'errore e sostituire o rimuovere i file.
Se più pacchetti impediscono il ripristino, puoi rimuoverli tutti dopo conferma.

## Registro e identificatori

`src/main.js` inizializza [il registro](../src/lib/data/dataRegistry.js) prima degli import dinamici
di App, i18n e validazione. L'app carica [bundledCatalog.js](../src/lib/data/bundledCatalog.js)
solo quando serve il catalogo SRD. Le funzionalità dell'app passano da [dataAccess.js](../src/lib/dataAccess.js).
Il registro viene inizializzato una volta per pagina. La ricarica dopo il salvataggio ricostruisce
anche gli indici creati dai moduli all'avvio.

- Usa ID inglesi stabili in `snake_case`, indipendenti dai nomi tradotti. Per i privilegi di sottoclasse
  e i tratti specifici delle specie conserva il prefisso, ad esempio `champion__improved_critical`
  e `elf__elven_lineage`. Le varianti degli strumenti usano `musical_instrument:lute`.
- Mantieni distinti il campo strutturale e il testo da mostrare, ad esempio
  `"schoolId": "evocation"` e `"school": "Invocazione"`. Le regole dei talenti usano
  `prerequisite.ability.anyOf` e `prerequisite.requirement`. Il testo `raw` serve alla visualizzazione.
- Per cercare un record specifica la collezione. `armor/shield` e `spells/shield` sono due record diversi.
- La versione 2 sostituisce il formato sperimentale v1 con ID italiani.
  Il validatore rifiuta i pacchetti v1. Le vecchie schede vengono migrate all’apertura.
  Per gli ID esterni alla base, importa prima il pacchetto completo v2 originale.
  In un contesto sicuro (HTTPS o localhost), l’app riconosce la sua tabella di alias tramite
  SHA-256. I pacchetti con tabelle di alias diverse non possono riscrivere gli ID delle schede.
- L’app riconduce i [vecchi ID degli incantesimi](srd.md#manutenzione) agli ID SRD prima
  della composizione. Se due voci dello stesso pacchetto diventano identiche per ID,
  il validatore segnala il duplicato. Il file importato rimane invariato in IndexedDB.
- Quando un privilegio condiviso ha effetti diversi in più classi, il campo facoltativo
  `byClass` associa a ogni ID di classe la pagina e la descrizione specifica.

## Esportazione e verifica

Con le dipendenze installate tramite `npm ci`, puoi eseguire questi comandi dalla radice del progetto.

- `pack:build` legge il catalogo attuale, lo serializza e confronta i dati ricostruiti da una base vuota
  con gli originali, ordine degli array compreso. Il percorso predefinito è
  `../dnd-private-data/packages/srd-5-2-1-it-v2.dndpack.json`. Il comando rifiuta destinazioni nel repository.
  Se il file è identico lo conserva. Se è diverso, richiede un altro percorso.
- `pack:validate` controlla la base SRD senza richiedere alcun file privato. Se passi uno o più
  file, verifica la loro composizione sulla base SRD nell’ordine indicato.

Esempi con percorsi espliciti e generazione dello schema JSON per gli editor

```sh
npm run pack:build -- ../archivio/catalogo.dndpack.json
npm run pack:validate -- ../archivio/catalogo.dndpack.json ../archivio/espansione.dndpack.json
npm run --silent pack:schema > ../archivio/dndpack-v2.schema.json
```

Il formato è definito in [packageSchema.js](../src/lib/data/packageSchema.js) tramite Zod.
Lo schema JSON descrive la struttura. Usa anche il validatore per verificare duplicati,
ID riservati e riferimenti tra record.

## Test con e senza il pacchetto completo

| Comando | Dati e verifiche |
| --- | --- |
| `npm test` | Base SRD, test condivisi e pacchetti di esempio costruiti nei test. Funziona anche se i file locali sono danneggiati. |
| `npm run test:pack` | Catalogo completo sopra l’SRD, test condivisi, verifiche di importazione e test privati disponibili. |
| `npm run test:all` | Esegue prima la suite pubblica e poi quella del pacchetto in processi separati. |

La suite del pacchetto legge `../dnd-private-data/packages/phb-2024-it-v2.dndpack.json`.
Se il file manca, stampa un avviso e salta la suite. Un file presente ma corrotto o un catalogo
diverso da quello atteso causa un errore. L’importazione nell’app avviene separatamente.
Vitest usa un database IndexedDB in memoria e non legge i dati del browser.

```text
cartella-di-lavoro/
  dnd-private-data/packages/phb-2024-it-v2.dndpack.json
  dnd-character-sheet/
    package.json
    tests/
    tests-private/    (facoltativa, ignorata da Git)
```

Il solo JSON basta per verificare la ricostruzione delle collezioni su base vuota e su SRD,
l’ordine dei record, gli alias e il recupero di una scheda dopo la reinstallazione.
Per le verifiche specifiche del manuale aggiungi la cartella `tests-private/` dall’archivio privato.

Per aggiungere un test della logica comune usa un file `tests/*.test.js` e leggi i dati
dal catalogo attivo. Entrambe le suite verificano l’avanzamento fino al livello 20 e
la riapertura delle schede per ogni sottoclasse disponibile. Conserva le aspettative sui testi
e sui conteggi SRD in `tests/srd.test.js`. I test pubblici sui pacchetti di esempio sono
in `tests/packages/`. I test in `tests/pack/` si eseguono solo con il JSON completo.

### Protezione dei file locali

Conserva i pacchetti e gli archivi fuori dal repository. Vite copia i file di `public/`
in `dist/` anche se ignorati da Git. La configurazione blocca la distribuzione
dei file `*.dndpack.json`, `*.pdf` e `*.bundle`, delle cartelle `dnd-private-data/` e `tests-private/`
e degli archivi privati con i nomi indicati in [private-files.mjs](../scripts/private-files.mjs).
La protezione si basa su nomi e percorsi. Un file privato rinominato come un normale JSON
potrebbe essere pubblicato. Controlla il contenuto di `public/` prima della distribuzione.

## Esempio di pacchetto parziale

```json
{
  "manifest": {
    "id": "example-it",
    "name": "Esempio",
    "version": "1.0.0",
    "schemaVersion": 2,
    "language": "it",
    "ruleset": "2024"
  },
  "data": {
    "traits": [
      { "id": "example.light", "name": "Luce", "description": "Un tratto di esempio." }
    ]
  }
}
```

- Il campo facoltativo `manifest.attribution` conserva la provenienza e la licenza dei dati. Il pacchetto SRD lo include.
- `manifest.id` identifica il pacchetto e deve comparire una volta sola nella composizione.
  `version` identifica la revisione dei dati in formato X.Y.Z. `schemaVersion` identifica il formato del file.
  La versione 2 usa le strutture del catalogo italiano 2024. I metadati dell'esportatore sono in
  [pack-files.mjs](../scripts/pack-files.mjs).
- `data` contiene una o più collezioni con il nome del rispettivo file senza estensione.
  L'esportatore include i 17 JSON di gioco, comprese le regole e le sezioni del manuale.
- `compatibility.legacyIds` è facoltativo e conserva il diciottesimo JSON per la migrazione delle vecchie schede.
  Gli alias restano separati dal catalogo e la composizione non li applica.

## Fonti e supplementi

Il Manuale distingue le versioni per fonte, collezione e ID. Le versioni identiche
dello stesso ID mostrano più etichette sulla stessa riga. Seleziona un filtro per
scegliere una fonte specifica. Puoi indicare una sigla con `manifest.shortName`.
Gli indirizzi come `dagger@libro` vengono creati dall’app, mentre i file originali
mantengono gli ID semplici. La base integrata ha il suffisso `@#srd`.

Per un nuovo manuale aggiuntivo imposta **`manifest.supplement` a `true`**.
Il supplemento aggiunge gli ID nuovi e conserva le varianti degli ID esistenti
nel Manuale e nei selettori della scheda. Per gli automatismi e la creazione guidata
resta valida la definizione già presente. Un supplemento non può sostituire
`rules`, `referenceSections` o le tabelle di migrazione. Il valore `ruleset` può essere
`2014` per un supplemento già adattato al formato dati v2. Le regole di creazione
e avanzamento del personaggio rimangono quelle 2024.

## Composizione

`composeCatalog(base, packages)` riceve un oggetto dati e un array di pacchetti JSON. Produce un nuovo
catalogo senza modificare le sorgenti. Per disabilitare un pacchetto, ripeti la composizione dalla base
con i soli pacchetti attivi.

1. Ogni collezione ha i propri ID. Due record con lo stesso ID nella stessa collezione di una sorgente
   sono un errore. Nella vista usata per gli automatismi, l’ultimo pacchetto ordinario
   ha priorità. I supplementi aggiungono soltanto gli ID ancora liberi. Il registro conserva
   separatamente le versioni delle singole fonti.
2. Una collezione omessa o vuota conserva i record esistenti. Se il pacchetto copre tutti gli ID
   della collezione, prevale il suo ordine. Altrimenti le sostituzioni mantengono le posizioni iniziali
   e i nuovi record vanno in coda nell'ordine del pacchetto. Questo preserva le prime scelte automatiche
   del wizard quando si ricarica il catalogo completo su una base ridotta.
3. Ogni array di `equipment` segue le stesse regole separatamente. Gli ID di `weapons`, `armor`, `tools`
   e `gear` devono essere distinti fra loro perché le dotazioni li indicano con un solo campo `ref`.
4. `rules` e `referenceSections` si sostituiscono ciascuno come documento intero.
5. Il controllo finale verifica i riferimenti principali, fra cui progressioni, competenze, dotazioni,
   tratti, incantesimi e talenti. I campi aggiuntivi delle regole vengono conservati.
   La validazione non verifica ogni effetto di gioco, la correttezza dei testi o i diritti di distribuzione.
