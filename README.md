# Scheda personaggio 5E

Scheda digitale compatibile con 5E, con creazione guidata, catalogo italiano SRD 5.2.1
e pacchetti locali facoltativi. Svelte e Vite, senza backend. I personaggi restano nel browser.

Pensata prima di tutto per **telefono e tablet** (navigazione in basso, pulsanti grandi, finestre a scorrimento
dal basso), con layout a barra laterale e colonne multiple su desktop.

## Avvio

Si consiglia [Node.js](https://nodejs.org/) 24 LTS per eseguire Vite, Vitest e gli script dei pacchetti.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # suite pubblica sul catalogo SRD
npm run test:all # aggiunge i test del catalogo completo se disponibile
npm run build    # file statici in dist/, da ospitare dove vuoi
```

## Trasferire una scheda

Usa **Esporta JSON** nella testata. Sull’altro dispositivo scegli **Importa scheda**
e apri lo stesso file. La scheda include i modelli homebrew che usa, le scelte del
personaggio e gli utilizzi spesi. I pacchetti dei manuali restano separati.

L’app riusa i modelli identici. Se trova lo stesso ID con contenuti diversi,
conserva la versione locale e collega la scheda importata a una copia distinta.
Puoi continuare a importare le schede precedenti. Per trasferire anche i modelli
che il personaggio non usa, esporta la libreria da **Preferenze → Homebrew**.

## Libreria homebrew

In **Preferenze → Homebrew → Gestisci** puoi creare e modificare armi,
oggetti, armature, incantesimi, tratti e talenti. Anche quando crei una voce sulla
scheda o copi una voce del Manuale, **Salva anche in Homebrew** è attivo per
impostazione predefinita. Disattivalo per creare una voce solo per quel personaggio.
Per condividere una vecchia voce personale, apri **Modifica** e attiva la stessa opzione.

Per riutilizzare un’arma su un altro personaggio, apri **Attacchi** o **Zaino**,
scegli **+ Dal manuale** e filtra per **Homebrew**. Conferma la caratteristica
e la competenza del personaggio. Dallo Zaino l’arma crea anche il relativo attacco.
Da Attacchi puoi scegliere se aggiungerla anche allo zaino. Per gli incantesimi
usa lo stesso filtro nella lista. In **Capacità** usa **Da Homebrew**.

- Una modifica in **Gestisci** aggiorna la scheda aperta e le altre alla riapertura.
- Una modifica dalla scheda vale solo per quel personaggio. Se rinomini la lama
  sulla scheda e poi cambi i dadi in **Gestisci**, la lama mantiene il nome locale
  e riceve i nuovi dadi. **Ripristina i valori di Homebrew** rimuove le modifiche
  locali al modello dopo il salvataggio.
- Le note, la quantità, lo stato equipaggiato, la competenza, la caratteristica usata
  e la preparazione degli incantesimi restano sulla scheda. Usa **Descrizione** per
  il testo da condividere.

La libreria vive nel browser. **Esporta Homebrew** ne scarica una copia.
**Unisci da file** aggiunge le nuove voci e aggiorna quelle con lo stesso ID nella
stessa lista. **Importa Homebrew** sostituisce l’intera libreria dopo conferma.
Puoi provare il [file di esempio della Lama delle stelle](docs/examples/lama-delle-stelle.json) con **Unisci da file**.
Il [formato dei contenuti personali](docs/data-packages.md#homebrewjson) è separato
da quello dei manuali. Puoi ancora importare i precedenti file `custom.json`.

### Talenti con scelte

Per provare [Persona di mondo](docs/examples/homebrew.json) usa **Preferenze →
Homebrew → Unisci da file**. Durante la creazione, in **Origine**, il background
preseleziona il proprio talento. Premi **Cambia ⇄** accanto al nome per scegliere
fra gli altri talenti di origine ufficiali e homebrew. Su una scheda aperta vai in
**Capacità e Tratti → Modifica pannello → Da Homebrew** e scegli il talento.
Il talento conferisce automaticamente Natura, Sopravvivenza e Addestrare Animali.
Scegli una sola lingua. La scelta resta sul personaggio e non modifica il modello.

Premi il pulsante del libro accanto al talento per leggerne la descrizione,
i benefici e le scelte anche prima di selezionarlo. Le etichette indicano la
fonte della voce, ad esempio **SRD**, **PHB-2024** o **Homebrew**. Una voce
identica in più manuali può avere più etichette.

**Usa talento** consuma un utilizzo. Puoi correggere un errore toccando il
contatore. Il riposo lungo confermato ripristina l’uso di Persona di mondo.
Per cambiare le scelte modifica il talento nella scheda. Per creare un nuovo
modello vai in **Homebrew → Gestisci → Talenti → Nuova voce** e
imposta **Scelte del giocatore**.

## Pacchetti dati locali

In **Preferenze → Pacchetti dati** scegli **Importa pacchetto JSON**, seleziona un file v2 e conferma.
L'app controlla il catalogo risultante, salva il pacchetto in IndexedDB e ricarica la pagina.
I pacchetti restano nel browser su questo sito. Conserva i file originali per il backup.
Puoi sostituire un pacchetto importando un file con lo stesso ID, disattivarlo
temporaneamente o rimuoverlo dalle preferenze. Il Manuale e i selettori di
equipaggiamento e magia mostrano le fonti e permettono di filtrarle.

Per usare solo i manuali importati scegli **Disattiva** accanto a **SRD 5.2.1**.
La scelta resta salvata nel browser. I pacchetti attivi devono fornire insieme un catalogo
completo. Se disattivi o rimuovi l'ultimo pacchetto attivo, l'app riattiva l'SRD dopo la conferma.

Se una scheda usa voci assenti dal catalogo, **Contenuti mancanti** compare anche nell'elenco
dei personaggi recenti. Apri la scheda per vedere le voci e accedere a **Pacchetti dati**.
Puoi continuare a consultare, modificare ed esportare il personaggio. Se mancano le regole
necessarie, l'avanzamento si riattiva quando il catalogo torna completo per quella scheda.

La base inclusa in `src/data` funziona da sola. Il comando `npm run pack:build` esporta
solo il catalogo SRD. I pacchetti aggiunti nel browser restano separati anche dopo una build.
Per verificare entrambe le configurazioni usa `npm run test:all`. Il file completo va tenuto
fuori dal repository. La [guida ai pacchetti](docs/data-packages.md#test-con-e-senza-il-pacchetto-completo)
spiega dove metterlo e come aggiungere i test privati.

## Cosa fa

- **Creazione guidata** in pochi passi: specie → classe → origine → punteggi → incantesimi → riepilogo.
  Tutte e 12 le classi, 12 sottoclassi, 9 specie, 4 background, 17 talenti e 339 incantesimi,
  dal livello 1 al 20. Il pulsante ✦ in alto compila le scelte mancanti.
  Premi **Cambia** per riaprire le opzioni di specie, classe o background.
  Su PC il riepilogo è a destra. Su telefono e tablet lo apri dall’icona del personaggio
  in alto. Seleziona una voce in **Da completare** per raggiungere la scelta mancante.
- **Scheda** con caratteristiche, abilità, combattimento (condizioni e attacchi), incantesimi con
  slot calcolati dal livello, risorse a usi limitati (Ira, Ispirazione bardica, Incanalare divinità…),
  inventario con peso e capacità di carico, privilegi, biografia, diario.
- **Avanzamento di livello e multiclasse**: il modale chiede solo le scelte nuove (aumento dei punteggi,
  sottoclasse, stili, manovre, maestria, padronanze…), calcola i PF e gli slot (tabella combinata del manuale).
- **Manuale consultabile** con ricerca su classi, specie, talenti, incantesimi, armi, armature, strumenti…
- Esporta/importa JSON, PDF stampabile, tema chiaro/scuro, metri o piedi, italiano o inglese
  (l'interfaccia; i dati di gioco sono solo in italiano).

### Punti ferita alla creazione

Scegli il metodo in **Classe → Punti Ferita**. Puoi cambiarlo anche nel riepilogo.

- **Media** applica il valore fisso della classe dal secondo livello.
- **Dadi Vita** permette di tirare insieme i dadi dal secondo livello oppure
  inserire i risultati dei singoli dadi senza modificatori. Per un guerriero di
  livello 4, **Tira 3d10** riempie i campi dei livelli 2, 3 e 4.
- **Totale manuale** imposta direttamente i PF massimi e attuali. Inserisci il
  valore finale comprensivo di Costituzione e degli altri bonus.

Con media e dadi la scheda usa il massimo al primo livello e applica i modificatori
automaticamente. Cambiando metodo si conservano i risultati già inseriti.

## Testata e ritratto

Lo sfondo e lo stemma seguono la prima classe del personaggio, anche se acquisisce
livelli in altre classi. Le schede vuote e le classi senza un tema dedicato usano la rocca.

Tocca lo stemma accanto al nome e scegli un JPG, PNG o WebP fino a 12 MB.
Trascina l'immagine o usa le frecce della tastiera per spostarla, regola lo zoom e
premi **Salva ritratto**. Per cambiarlo o rimuoverlo tocca la matita sul ritratto.

Il browser conserva il ritaglio di 320 × 320 pixel e lo mostra anche nei personaggi
recenti. **Esporta JSON** include il ritaglio. Il file originale resta sul dispositivo.

## Punti ferita e combattimento

Tocca la **barra dei PF**, anche quella compatta che compare scorrendo la scheda.
Inserisci la quantità e scegli **Danni**, **Cura** o **Imposta PF temp.**. I danni consumano
prima i PF temporanei. **Correggi PF attuali** imposta direttamente il valore indicato.
Puoi annullare le ultime modifiche ai PF e ai tiri finché la scheda resta aperta.
Con **Correggi PF massimi** puoi riportare il totale di un personaggio già creato.
La correzione conserva i danni subiti fino a un minimo di 1 PF per un personaggio
in vita. In creazione guidata, dal livello 2, puoi inserire nel riepilogo i risultati
dei singoli Dadi Vita senza modificatori oppure usare il valore medio.

Accanto alla barra trovi **Riposo**. Durante il riposo breve puoi spendere più Dadi Vita
prima di confermare. Tocca **Classe Armatura**, **Iniziativa** o **Velocità** per modificare
i valori e scegliere fra CA automatica e manuale.
L’iniziativa somma il modificatore di Destrezza ai bonus. Nelle vecchie schede con
iniziativa diversa da zero l’app conserva quel totale. Se avevi segnato solo un
bonus, attiva **Somma Destrezza all’iniziativa**. Se avevi scelto di usare zero
come totale, disattiva la stessa opzione.

A **0 PF** puoi tirare il d20 sullo schermo o segnare l’esito del tuo dado. Tre successi
ti riportano alla scheda con stato **Stabile** a 0 PF. Un 20 naturale fa recuperare 1 PF.
Un 1 naturale conta come due fallimenti. Con tre fallimenti o danno massiccio compare
la scena di morte. **Vedi scheda** conserva il personaggio. Se torna in vita durante
la partita, tocca la barra dei PF e scegli **Riporta in vita**.

In **Combattimento** trovi gli attacchi e le condizioni. Apri **Gestisci condizioni**
per regolare l’esaurimento. In **Caratteristiche → Competenze e maestrie** puoi
modificare l’addestramento del personaggio. Ogni attacco mostra la propria competenza
e le eventuali maestrie attive.

### Gestire il turno

In **Combattimento → Inizia combattimento** la scheda tiene il conto delle azioni,
dell’azione bonus, della reazione e del movimento del singolo personaggio.

- Segna ogni spostamento, attiva **Terreno difficile** per i tratti interessati
  o tocca il movimento rimasto per correggerlo. Apri l’ultima voce per vedere il
  registro del turno, inclusi i costi per rialzarsi o usare una manovra.
- Scegli **Attacco** e l’arma. Se ci sono due armi leggere, dopo il primo attacco
  la scheda propone le alternative valide per il colpo extra. **Graffio** lascia
  libera l’azione bonus. L’attacco extra si può usare una sola volta nel turno.
- Con **Prepararsi** indica l’evento e la risposta. Dopo **Fine turno** puoi
  ancora reagire. Usare un’altra reazione fa perdere quella preparata.
  **Inizia turno successivo** ripristina la reazione e fa scadere la preparazione.
- Per i talenti personali, in **Capacità** puoi indicare usi e riposo di ricarica.
  Scegli se mostrarli tra azioni, azioni bonus o reazioni. Puoi anche tenere il
  contatore solo in Capacità, ad esempio per un talento di esplorazione.

Il turno si salva nella scheda. **Annulla** è disponibile finché il pannello resta
aperto e i dati interessati non sono cambiati. **Termina combattimento** conserva i
PF e le risorse spese. Un riposo chiude il combattimento e ricarica le risorse previste.

La gestione del turno è comune alle classi. Le opzioni automatiche dipendono da
privilegi supportati, scelte, attacchi, incantesimi e risorse della scheda.
Il tavolo verifica bersagli, distanze, mani libere, condizioni di attivazione e
risultati dei tiri per colpire. Per una magia preparata con **Prepararsi** segna
subito il costo e gestisci la concentrazione. Le capacità senza pulsante dedicato
richiedono la registrazione manuale dei costi.

## Esportare e stampare la scheda

Apri il personaggio e premi l'icona della stampante accanto al nome. Sfoglia l'anteprima
e scegli **Scarica PDF** o **Stampa**. Anche **Ctrl+P** dalla scheda usa la stessa impaginazione.
Se alcuni caratteri richiedono i font del dispositivo, usa **Stampa → Salva come PDF**.

Le quattro pagine A4 raccolgono caratteristiche e combattimento, incantesimi e inventario,
biografia e condizioni, poi un promemoria del turno. La prima pagina usa un pallino per la
competenza e un anello per la maestria. I privilegi sono raggruppati per livello e classe.
La sottoclasse compare sotto la classe di appartenenza, nello stesso gruppo di livello.

Nell'anteprima puoi includere o escludere separatamente due gruppi di pagine.

- **Dettagli per livello e proprietà delle armi** riporta le scelte salvate, le descrizioni
  di talenti, tratti e privilegi, le proprietà delle armi e le padronanze del personaggio.
- **Descrizioni degli incantesimi** raccoglie i testi dei trucchetti e degli incantesimi
  per livello di incantesimo, compresi quelli non preparati.

Entrambe le opzioni sono attive all'apertura. Per i vecchi personaggi le scelte assenti
dal salvataggio, come la distribuzione degli aumenti di caratteristica, restano omesse.
Le liste lunghe e gli appunti del personaggio proseguono su fogli aggiuntivi anche con le
opzioni disattivate. Il diario di campagna si stampa separatamente dalla sezione **Diario**.

La disposizione dei campi si ispira a [Schede DnD di Harclock](https://github.com/Harclock/Schede-DnD---MACLM).
L'app disegna testo, righe e riquadri in locale, senza incorporare loghi o illustrazioni.
Il riquadro del ritratto resta libero.

## Struttura

```
src/
├── data/            Dati di gioco in italiano (solo JSON, nessuna logica)
│   ├── classes.json, features.json            classi (tabelle a 20 livelli) e privilegi, collegati per id
│   ├── subclasses.json, subclassFeatures.json
│   ├── species.json, traits.json, backgrounds.json, feats.json
│   ├── equipment.json                          armi, armature, strumenti, oggetti e dotazioni
│   ├── spells.json                             incantesimi del catalogo SRD italiano
│   ├── abilities.json, skills.json, conditions.json, maneuvers.json, masteryRules.json
│   ├── referenceSections.json                  introduzioni e riferimenti alle pagine
│   ├── rules.json                              lingue, allineamenti, soglie di PE, costo in punti
│   └── legacyIds.json                          alias italiani e storici → ID inglesi
├── lib/
│   ├── data/               catalogo incluso, registro, schema, composizione e archivio IndexedDB dei pacchetti
│   ├── dataAccess.js       unico punto da cui i componenti leggono i dati
│   ├── characterBuilder.js dalla bozza del wizard alla scheda (logica pura, testata)
│   ├── characterCatalog.js riferimenti ai dati di gioco, provenienza e controlli sulle schede
│   ├── pdf/                impaginazione condivisa da anteprima, stampa e PDF
│   ├── printCharacterPdf.js esportazione del PDF vettoriale
│   ├── levelUp.js          avanzamento di livello, multiclasse, PF
│   ├── characterProgression.js  scelte che una classe richiede fino a un livello
│   ├── resourceDefinitions.js normalizzazione delle concessioni di risorse
│   ├── resources.js        disponibilità e runtime esistente delle risorse
│   ├── spellcasting.js, multiclass.js, dndCalc.js
│   └── characterModel.js, legacyMigration.js    valori predefiniti e apertura di schede vecchie
├── stores/          personaggio (salvataggio automatico), tema, unità di distanza
├── components/
│   ├── wizard/      creazione guidata e scelte di classe (riusate dall'avanzamento di livello)
│   ├── tabs/        schede della scheda personaggio e Manuale
│   ├── popups/, ui/ modali, selettori di incantesimi e oggetti, impostazioni
│   └── AppNav.svelte    barra in basso (telefono) / barra laterale (desktop)
└── i18n/            testi dell'interfaccia (it, en)
tests/               vitest: dati, creazione di ogni classe a più livelli, avanzamento 1→20, traduzioni
scripts/             esportazione e verifica dei pacchetti
```

## Confini del sistema effects

Gli effects (`lib/effects.js`) descrivono benefici meccanici statici concessi da una fonte, per esempio un aumento
di caratteristica, una competenza o un incantesimo. `effectAdapter.js` normalizza i dati e alcune scelte in effects;
`applyEffects` li raccoglie in una patch, che `effectPatch.js` applica ai campi del personaggio. Sono un passaggio
di calcolo, non una nuova collezione del modello persistito né un motore generale di regole.

`modifyStatistic` applica bonus numerici permanenti a PF massimi, velocità, CA e iniziativa. Le modalità
`perLevel` e `proficiencyBonus` ricalcolano i bonus scalari quando cambia il livello del personaggio. Non gestisce
condizioni, vantaggio, reazioni o eventi di combattimento.

È utile distinguere:

- **Stato del personaggio**: i dati correnti salvati nella scheda, come caratteristiche, competenze, incantesimi e
  risorse spese.
- **Scelta del giocatore**: la selezione effettuata per un privilegio, registrata in `featureChoices` o nei dati
  della creazione/avanzamento. La scelta resta distinta dal beneficio meccanico che può produrre.
- **Beneficio meccanico**: un effetto statico che può essere tradotto in una patch dello stato, con la propria fonte.
- **Valore derivato**: un risultato calcolato al bisogno da un resolver a partire dallo stato e dai dati di gioco,
  come modificatori, slot o disponibilità delle risorse; non è di per sé un effect.

Alcuni confini sono intenzionali:

- `featureChoices` conserva le scelte, non le rappresenta come effects. La progressione di classe e sottoclasse,
  i livelli, gli sblocchi e i requisiti sono determinati dalle tabelle e da `characterProgression.js`/`levelUp.js`;
  solo benefici statici specifici possono passare dalla pipeline effects durante la creazione o l'avanzamento.
- La progressione degli incantesimi (livello da incantatore e slot, inclusa la multiclasse) è calcolata da
  `spellcasting.js`. Un incantesimo concesso può essere un effect, ma gli slot non lo sono.
- Le concessioni di risorse non sono effects statici: `resourceDefinitions.js` normalizza `uses` in una
  definizione `{ id, name, max, recovery, source }`; `resources.js` deriva le definizioni possedute e la
  disponibilità dal campo `resources` già persistito. La spesa e i recuperi avanzati non fanno parte di
  questa normalizzazione.
- Il runtime di combattimento non è modellato come effects: usa lo stato della scheda e i calcoli specifici.
  `grantAttackCount` può determinare il numero di attacchi con l'azione Attaccare, ma non simula gli eventi di
  combattimento.

## Dati

La base usa il [System Reference Document 5.2.1 italiano](https://www.dndbeyond.com/srd).
Comprende i contenuti per la scheda e la creazione guidata. I numeri di pagina si riferiscono
al PDF italiano. Per la provenienza e la verifica dei dati vedi [Catalogo SRD](docs/srd.md).

`npm test` controlla l'integrità dei riferimenti incrociati (`lib/validateData.js`) e crea e fa avanzare un
personaggio per ciascuna classe.

## Salvataggio

Il personaggio corrente si salva da solo nel browser e si riapre alla visita successiva. **Esporta JSON** per fare
un backup o spostarlo su un altro dispositivo. **Importa scheda** è nella schermata iniziale. Le schede salvate con
ID italiani o con i primi ID inglesi vengono normalizzate all'apertura. I nuovi salvataggi usano ID inglesi
stabili (ad esempio `fighter`, `second_wind`, `champion__improved_critical`). Nomi e descrizioni
del catalogo restano in italiano.

## Installazione su telefono

Apri l'app dal browser del telefono e scegli **Aggiungi a schermata Home**: parte a schermo intero con la propria
icona e rispetta le aree sicure degli schermi con notch.

## Licenza

Il codice e l’[icona del grimorio](public/grimoire.svg) sono distribuiti con [licenza MIT](LICENSE).
Per i dati SRD vedi [attribuzione e modifiche](public/ATTRIBUTION.txt).
Se distribuisci l’app compilata, conserva i file `LICENSE.txt`, `THIRD_PARTY_LICENSES.md`
e `ATTRIBUTION.txt` prodotti in `dist/`. Le schede esportate in JSON e PDF riportano
l’attribuzione SRD. Prima di condividerle verifica anche i diritti sui contenuti
aggiunti tramite pacchetti o inseriti a mano.

Quest'opera include materiale tratto dal System Reference Document 5.2.1 ("SRD 5.2.1") di Wizards of the Coast LLC, disponibile all'indirizzo https://www.dndbeyond.com/srd. Il SRD 5.2.1 è concesso in licenza ai sensi della licenza di attribuzione 4.0 Internazionale di Creative Commons, disponibile all'indirizzo https://creativecommons.org/licenses/by/4.0/legalcode.
