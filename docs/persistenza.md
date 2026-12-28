# Dati persistenti e migrazioni

I dati appartengono al profilo del browser e all’origine dell’app. HTTP, HTTPS,
porte e domini diversi hanno archivi separati. La cache del service worker contiene
i file statici della versione offline. Per trasferire i dati fra origini si usano
i [backup dell’app](../README.md#salvataggio).

## IndexedDB

[openDatabase](../src/lib/data/browserStorage.js) apre `dnd-character-sheet.packages`
alla versione **3**. Ogni transazione dichiara gli archivi coinvolti. Il completamento
dell’ultima richiesta può precedere il commit. Pubblicare le modifiche in memoria
e nelle altre finestre solo dopo il completamento della transazione.

| Archivio | Chiave | Contenuto |
| --- | --- | --- |
| `catalog` | `installed` | `{revision, packages, disabled?}` per i manuali e le fonti escluse |
| `catalog` | `custom` | `{revision, library}` per i modelli Homebrew |
| `characters` | `sheet.meta.id` | `{sheet, revision, opened, hidden?, trashedAt?, recovered?}`. L’indice `portrait` punta a `sheet.portraitKey` |
| `characterCards` | `sheet.meta.id` | Riepilogo con revisione, stato, PF, classi, riferimenti ai manuali e indicatore `hasPortrait` |
| `characterOriginals` | `portraitKey` | Originale immutabile del ritratto, condivisibile tra copie della scheda |
| `archive` | Chiavi nella tabella seguente | Indici, dati del Master, bozze, Diario e associazioni |

| Chiave in `archive` | Valore |
| --- | --- |
| `migration`, `active` | Esito dell’importazione iniziale `{warning, count}` e ID della scheda aperta |
| `characterThumbnail:<id>` | Ritaglio del ritratto per la Home |
| `masterMap:<id>`, `masterEncounter:<id>`, `masterMonster:<id>` | `id`, `revision`, `updatedAt` e rispettivamente `grid`, `encounter` o `creature` |
| `mapCard:<id>`, `encounterCard:<id>` | Dati per gli elenchi, con la stessa revisione dell’originale e senza immagini |
| `editorDraft:<kind>:<id>` | `{id, revision, version, updatedAt, value}`, versione 1, con `kind` uguale a `wizard` o `map` |
| `journals` | `{activeId, ids, revision, indexRevision, revisions}` con ordine e revisioni delle campagne |
| `journalCampaign:<id>` | Una singola campagna del Diario |
| `tableSheet:<binding>` | `{binding, owner, sheetId, revision, index, last}` per associare pedina, risorse e saldi già sincronizzati |

Gli istanti sono espressi in millisecondi Unix. I contatori di revisione del catalogo
sono numerici. Le revisioni di schede e scontri sono identificatori opachi e si
confrontano per uguaglianza. Una modifica legge la revisione corrente nella stessa
transazione che scrive i dati. Un conflitto interrompe il salvataggio. Le bozze
concorrenti possono generare copie indipendenti.

La [sincronizzazione del tavolo](../src/lib/tableSheet.js) aggiorna scheda,
riepilogo e saldi in una sola transazione. La [Home](../src/stores/archive.js)
riceve gli ID cambiati sul canale `dnd-character-sheet.archive`. Per recuperare
eventuali notifiche perse, rilegge l’indice al ritorno in primo piano.

## Aggiornamenti e recupero

- La versione 1 contiene il catalogo. La 2 aggiunge schede, originali e `archive`.
  La 3 costruisce [gli indici](../src/lib/data/archiveIndex.js) con cursori durante
  il cambio di versione. Un’interruzione annulla insieme aggiornamento e dati derivati.
  [I test di migrazione](../tests/browserStorage.test.js) verificano anche il secondo tentativo.
- In assenza di `migration`, [initializeArchive](../src/lib/characterArchive.js)
  legge le chiavi `dnd-character-sheet.character.v1` e `dnd-character-sheet.recent-characters.v1`
  di `localStorage`. I salvataggi precedenti restano disponibili. Gli originali più
  vecchi sono leggibili anche da `dnd-character-sheet.portraits`, archivio `originals`.
  Il Diario riconosce le precedenti chiavi `dnd-character-sheet.notes.v1` e `.notes.v2`.
- Durante una scrittura incompleta, `localStorage` può contenere copie di emergenza.
  Dopo il prefisso `dnd-character-sheet.` si trovano `pending.v2.<uuid>` per le
  schede, `notes.pending.v1.<uuid>` per il Diario e `editorDraft:<kind>:<uuid>`
  per la creazione guidata o le mappe. Il recupero confronta le revisioni e cancella
  una copia solo se il contenuto è ancora quello recuperato.
- Le preferenze di lingua, distanza e movimento dei dadi usano `localStorage`.
  In `sessionStorage`, `dnd-character-sheet.turn-view.v1.<id>` conserva la vista
  del turno e `table.v1.<id>` contiene origine, chiave della stanza e token degli
  inviti del Master. Questi ultimi dati vanno tenuti privati.

## Formati portabili

Lo [schema della scheda](../src/lib/sheetSchema.ts) controlla anche esportazioni
parziali. La validazione dei valori e la migrazione precedono la normalizzazione.
Le immagini originali vengono reintegrate durante l’esportazione e la chiave locale
`portraitKey` viene rimossa.

- `dnd-character-archive` versione 1 contiene le schede e lo stato nell’archivio,
  incluso il cestino.
- [`dnd-master-backup` versione 1](../src/lib/masterBackup.js) trasporta mappe, modelli
  di creature e scontri. Le copie ricevono nuovi ID e revisioni locali.
- [`dnd-device-backup` versione 1](../src/stores/deviceBackup.js) comprende personaggi,
  Diario versione 2, Homebrew e dati del Master. Esclude manuali importati, bozze,
  preferenze e credenziali del tavolo. L’anteprima controlla le revisioni prima del
  ripristino atomico.

La versione dei file JSON è indipendente da quella di IndexedDB. Per una modifica
dello schema verificare la lettura delle versioni precedenti, l’annullamento dopo
un errore e il trasferimento su un profilo vuoto.
