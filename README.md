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

## Contenuti personali condivisi

In **Preferenze → Contenuti personali → Gestisci** puoi creare e modificare armi,
oggetti, armature, incantesimi, tratti e talenti. Anche quando crei una voce sulla
scheda o copi una voce del Manuale, **Salva anche in custom.json** è attivo per
impostazione predefinita. Disattivalo per creare una voce solo per quel personaggio.
Per condividere una vecchia voce personale, apri **Modifica** e attiva la stessa opzione.

Per riutilizzare un’arma su un altro personaggio, apri **Attacchi** o **Zaino**,
scegli **+ Dal manuale** e filtra per **custom.json**. Conferma la caratteristica
e la competenza del personaggio. Dallo Zaino l’arma crea anche il relativo attacco.
Da Attacchi puoi scegliere se aggiungerla anche allo zaino. Per gli incantesimi
usa lo stesso filtro nella lista. In **Capacità** usa **Da custom.json**.

- Una modifica in **Gestisci** aggiorna la scheda aperta e le altre alla riapertura.
- Una modifica dalla scheda vale solo per quel personaggio. Se rinomini la lama
  sulla scheda e poi cambi i dadi in **Gestisci**, la lama mantiene il nome locale
  e riceve i nuovi dadi. **Ripristina i valori di custom.json** rimuove le modifiche
  locali al modello dopo il salvataggio.
- Le note, la quantità, lo stato equipaggiato, la competenza, la caratteristica usata
  e la preparazione degli incantesimi restano sulla scheda. Usa **Descrizione** per
  il testo da condividere.

La libreria vive nel browser. **Esporta custom.json** ne scarica una copia.
Se la modifichi con un editor, mantieni gli ID e usa **Importa custom.json** per
applicare le modifiche. **L’importazione sostituisce l’intera libreria dopo conferma.**
Prima di provare il [file di esempio](docs/examples/custom.json) esporta la tua libreria.
Il [formato dei contenuti personali](docs/data-packages.md#customjson) è separato
da quello dei manuali.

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

Accanto alla barra trovi **Riposo**. Durante il riposo breve puoi spendere più Dadi Vita
prima di confermare. Tocca **Classe Armatura**, **Iniziativa** o **Velocità** per modificare
i valori e scegliere fra CA automatica e manuale.

A **0 PF** puoi tirare il d20 sullo schermo o segnare l’esito del tuo dado. Tre successi
ti riportano alla scheda con stato **Stabile** a 0 PF. Un 20 naturale fa recuperare 1 PF.
Un 1 naturale conta come due fallimenti. Con tre fallimenti o danno massiccio compare
la scena di morte. **Vedi scheda** conserva il personaggio. Se torna in vita durante
la partita, tocca la barra dei PF e scegli **Riporta in vita**.

In **Combattimento** trovi gli attacchi e le condizioni. Apri **Gestisci condizioni**
per regolare l’esaurimento. In **Caratteristiche → Competenze e maestrie** puoi
modificare l’addestramento del personaggio. Ogni attacco mostra la propria competenza
e le eventuali maestrie attive.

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
