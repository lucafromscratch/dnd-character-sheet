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

## Pacchetti dati locali

In **Preferenze → Pacchetti dati** scegli **Importa pacchetto JSON**, seleziona un file v2 e conferma.
L'app controlla il catalogo risultante, salva il pacchetto in IndexedDB e ricarica la pagina.
I pacchetti restano nel browser su questo sito. Conserva i file originali per il backup.
Puoi sostituire un pacchetto importando un file con lo stesso ID oppure rimuoverlo dalle preferenze.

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
- **Scheda** con caratteristiche, abilità, combattimento (PF, riposi, condizioni, attacchi), incantesimi con
  slot calcolati dal livello, risorse a usi limitati (Ira, Ispirazione bardica, Incanalare divinità…),
  inventario con peso e capacità di carico, privilegi, biografia, diario.
- **Avanzamento di livello e multiclasse**: il modale chiede solo le scelte nuove (aumento dei punteggi,
  sottoclasse, stili, manovre, maestria, padronanze…), calcola i PF e gli slot (tabella combinata del manuale).
- **Manuale consultabile** con ricerca su classi, specie, talenti, incantesimi, armi, armature, strumenti…
- Esporta/importa JSON, PDF stampabile, tema chiaro/scuro, metri o piedi, italiano o inglese
  (l'interfaccia; i dati di gioco sono solo in italiano).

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
