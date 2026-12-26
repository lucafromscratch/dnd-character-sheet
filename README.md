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

## Uso offline

Apri la versione pubblicata su HTTPS con la connessione attiva. In **Preferenze → Uso offline**
attendi **App pronta per l’uso offline su questo dispositivo**. Puoi poi riaprire lo stesso
indirizzo nello stesso profilo del browser anche in modalità aereo. Sono disponibili il catalogo
SRD, la creazione guidata, la scheda, il combattimento, il Diario e la generazione del PDF.
Se il download è incompleto, controlla spazio e connessione e premi **Riprova**.

La Home carica la scheda e il motore di stampa solo all’apertura di un personaggio.
Dopo l’avvio il service worker prepara in background i file della versione pubblicata,
compresi i moduli che non hai ancora aperto. La cache contiene solo file statici dell’app.
Personaggi, ritratti, campagne e pacchetti importati restano negli archivi locali del browser.
Conserva i [backup](#salvataggio) anche fuori dal dispositivo.

Quando **Preferenze** segnala un aggiornamento pronto, attendi il salvataggio, chiudi tutte
le schede e le finestre dell’app e riaprila. Le sessioni aperte mantengono la versione in uso.
Se il download di un aggiornamento fallisce, rimane disponibile la versione precedente.

## Verifica del rilascio

Da una copia pulita del repository esegui questi comandi.

```bash
npm ci
npm test
npm run build
npx playwright install --only-shell chromium
npm run test:e2e
```

I test Playwright servono la build presente in `dist/` su un indirizzo locale temporaneo,
sotto un percorso come quello di GitHub Pages. Usano profili isolati e dati fittizi.
Ripeti la build dopo ogni modifica. Per una verifica manuale usa `npm run preview` su
localhost. Il server di sviluppo `npm run dev` lascia disattivata la cache offline.

La suite verifica l’archivio oltre gli otto recenti, le collisioni di ID, due finestre
concorrenti, il ripristino del Diario, la CA dopo l’avanzamento e la stampa da tastiera.
Controlla anche il budget iniziale di 1,4 MB di JavaScript senza compressione sulla Home
con SRD. Le prove offline coprono la riapertura a freddo, il turno compatto su telefono,
il PDF, il recupero da un download incompleto e il passaggio a una nuova versione.

GitHub Actions esegue i test pubblici, la build e le prove Chromium sulle pull request
verso `main` e prima della pubblicazione. Solo `main` può pubblicare la build verificata.
I controlli con il catalogo completo restano locali tramite `npm run test:all`.

## Trasferire una scheda

Usa **Esporta JSON** nella testata. Sull’altro dispositivo scegli **Importa scheda**
e apri lo stesso file. La scheda include i modelli homebrew che usa, le scelte del
personaggio e gli utilizzi spesi. I pacchetti dei manuali restano separati.

Se il personaggio ha lo stesso ID di una scheda locale, **Salva come copia** conserva entrambe
le versioni con ID diversi. **Sostituisci** sposta la versione precedente nel cestino.

L’app riusa i modelli Homebrew identici. Se trova lo stesso ID con contenuti diversi,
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

Se è attivo solo uno tra **SRD** e **Manuale del Giocatore 2024**, la scheda usa le sue voci
anche per i collegamenti all'altro manuale. Devono coincidere categoria e ID, anche se il
nome cambia. Le voci esclusive della fonte disattivata risultano mancanti. La scheda conserva
le tue scelte e torna ai collegamenti originali quando riattivi la fonte.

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

### Monete, acquisti e vendite

Apri **Inventario** (**Zaino** sul telefono). Con **Incassa** e **Spendi** inserisci
solo l’importo del movimento, anche in più tagli. Prima di confermare puoi vedere
quali monete ti resteranno. Se hai 10 MO e spendi 3 MR, il saldo diventa
9 MO, 9 MA e 7 MR. Il cambio usa anche platino ed elettro, se li possiedi.

Con **Acquista** scegli l’oggetto e la quantità. Puoi usare il **Prezzo consigliato**
oppure inserire un **Prezzo personalizzato** per uno sconto o un sovrapprezzo.
Per le confezioni, indica il prezzo di una sola confezione. La scheda calcola il
totale e il numero di pezzi. Alla conferma scala le monete e mette gli oggetti
nello zaino. Se il saldo non basta, l’acquisto resta bloccato.

Per vendere, tocca **Vendi** accanto all’oggetto e scegli quanti pezzi cedere
oppure premi **Tutti**. Il **Prezzo standard** è quello del manuale. Per le
confezioni viene ripartito tra i pezzi, quindi 10 frecce di una confezione
da 20 che costa 1 MO valgono 5 MA. Se il totale include frazioni di rame,
cambia la quantità o inserisci un **Prezzo personalizzato** per singolo pezzo.
Controlla l’incasso e la quantità rimasta prima di confermare. Se vendi
l’ultimo pezzo, la voce scompare dall’inventario.

Per un oggetto trovato o ricevuto in regalo, usa **+ Dal manuale** nel pannello
**Equipaggiamento**. Se hai già oggetti, tocca prima la matita.

### Diario di campagna

Apri **Diario → Nuovo appunto**. Le sessioni ricevono il numero successivo e la data di oggi,
entrambi modificabili. Puoi anche scegliere **Capitolo** o **Giorno**. Le frecce sotto il testo
passano alla sessione precedente o successiva in ordine di data e, a parità di data, di numero.

- **PNG e luoghi**. Scrivi `@Eldrin` per scegliere o creare una scheda. Una volta salvato il nome,
  basta scriverlo nel testo. Il Diario riconosce le parole intere, anche negli appunti precedenti.
  Seleziona un nome evidenziato per vedere **Compare in** e apri un estratto per tornare alla citazione.
  Nomi identici mostrano una scelta tra le schede e condividono le apparizioni nel testo.
- **Collegamenti manuali**. Usa **Collega appunto** o digita `[[` e scegli un titolo.
  Puoi anche scrivere `[[Sessione 3]]` se il numero identifica una sola sessione.
  Troverai il rimando su entrambi gli appunti. Cambiare titolo conserva il collegamento.
  Scollegando due appunti, il testo fra doppie parentesi resta leggibile.
- **Indizi**. Aggiungili nel pannello dei collegamenti. La sezione **Indizi** raccoglie quelli aperti
  e quelli risolti e permette di tornare all’appunto di origine.
- **Ricerca e mappa**. Cerca in tutta la campagna e restringi i risultati con le categorie.
  In **Mappa** seleziona un nodo per vedere i suoi collegamenti e il nodo centrale per aprirlo.

Il nome accanto a **Diario** apre la gestione delle campagne. Il diario precedente si trova in
**La mia campagna**. I dati si salvano nel browser e restano separati dalla scheda del personaggio.
**Esporta diario** e **Stampa diario** includono solo la campagna attiva.
Per recuperare un file del Diario (versioni 1 e 2), tocca il nome della campagna e poi
**Importa diario**. Controlla il riepilogo e conferma per aggiungere una campagna separata.
I collegamenti, i PNG, i luoghi e gli indizi mantengono i propri identificativi.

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
Per riempire il riquadro della scheda consigliamo **800 × 900 pixel** (proporzioni 8:9).
Puoi usare qualsiasi dimensione. L'immagine resta intera e centrata, con un po' di
spazio libero se le proporzioni sono diverse.

In **Profilo** trascina l'immagine o usa le frecce e regola lo zoom, poi premi
**Salva ritratto**. Il cerchio indica la parte visibile nel profilo e tra i personaggi
recenti. L'anteprima **Scheda e PDF** mostra sempre l'immagine intera.

Il browser conserva l'originale in IndexedDB. **Esporta JSON** include l'originale,
il ritaglio e la sua posizione. Tocca la matita per modificare l'inquadratura o
rimuovere entrambe le immagini. Se una vecchia scheda contiene solo il ritaglio,
usa **Aggiungi originale** una volta per completarla mantenendo il profilo attuale.

## Tira dadi

Tocca il modificatore di una caratteristica, di un tiro salvezza (TS) o di un’abilità.
Per esempio, con Forza 16 il modificatore **+3** apre la prova di Forza. **TS** e
**Atletica** usano ciascuno le proprie competenze. Tocca **Iniziativa** nella testata
o in Combattimento per tirarla. La matita apre la modifica del valore.

- Con **Lancia** la scheda tira i dadi. Con **Dadi fisici** inserisci le singole facce
  senza modificatori e scegli **Calcola**. Per un vantaggio o svantaggio inserisci entrambi
  i d20. La scheda indica il dado scartato e mostra i passaggi del calcolo.
- La scheda considera i tratti e privilegi riconosciuti, l’equipaggiamento, le condizioni
  attive e l’esaurimento. Per esempio, Astuzia gnomesca si applica ai TS su Intelligenza,
  Saggezza e Carisma. Un personaggio avvelenato ha svantaggio sulle prove e sugli attacchi.
  Vantaggi e svantaggi contrapposti si annullano anche quando provengono da più fonti.
- Se il tiro dipende dalla situazione, spunta le circostanze pertinenti. Per un attacco puoi
  indicare anche **Condizioni del bersaglio** e distanza. Queste scelte valgono per un tiro.
  Il tavolo verifica durata degli effetti, requisiti e benefici personali o di manuali
  aggiuntivi senza regola automatica. Puoi cambiare la modalità e inserire bonus o dadi
  temporanei, per esempio `-2` o `1d4`. Segna gli usi delle capacità facoltative a parte.
- **Dadi** nella barra del telefono, **Tira dadi** su desktop, apre il lancio libero.
  Puoi scrivere formule come `2d6 + 1d8 + 3`, fino a 100 dadi da d2 a d1000.
  Il tiro libero usa solo la formula e i bonus inseriti. **Ultimi tiri** conserva fino a
  30 risultati mentre la scheda rimane aperta. In **Preferenze** puoi disattivare l’animazione.
- In **Magia** tocca il bonus di attacco o il dado dell’incantesimo. Le formule trovate nel
  testo sono suggerimenti. Scegli e modifica la formula secondo effetto, livello e slot.
  Per i danni da critico vengono raddoppiati i dadi, compresi quelli aggiuntivi.
  I bonus fissi si sommano una sola volta.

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
prima di confermare. Tocca **Classe Armatura**, la matita di **Iniziativa** o **Velocità** per modificare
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

In **Combattimento** puoi preparare l’equipaggiamento e vedere le opzioni del primo
turno. La prima volta la scheda assegna le armi equipaggiate alle mani in ordine
di inventario, dando la precedenza allo scudo nella sinistra. Prima dello scontro
puoi cambiare liberamente **Mano destra** e **Mano sinistra**. Le scelte restano
salvate anche tra un combattimento e l’altro.

Nel menu di una mano libera scegli cosa impugnare. Un’arma equipaggiata può
restare a portata di mano mentre ne impugni un’altra. Per le reazioni in
mischia puoi scegliere solo tra le armi che impugni. Per il lancio puoi
anche estrarre un’arma a portata di mano se hai una mano libera.
Per attaccare con un’arma a due mani devi avere l’altra mano disponibile.
Con un’arma versatile puoi scegliere il dado a due mani per i colpi in
mischia. La scheda controlla anche la mano necessaria per caricare le armi
a una mano con munizioni.

Tocca una maestria per leggerne la regola. Per modificare l’addestramento apri
**Caratteristiche → Competenze e maestrie**. In fondo a **Combattimento** trovi
**Gestisci attacchi** per aggiungere armi e modificare i valori dei tiri.
Apri **Gestisci condizioni** per regolare anche l’esaurimento.

### Gestire il turno

**Inizia combattimento** apre la vista compatta. Tocca **Azione**, **Bonus** o **Reazione**
per vedere le opzioni del momento. Il pallino pieno indica una risorsa disponibile.
Se restano attacchi, accanto alla spada vedi quanti puoi ancora effettuare. Le opzioni di
**Dopo l’attacco** compaiono in testa all’elenco quando sono utilizzabili.

- In alto trovi il personaggio, il turno, i PF e la CA. Tocca i PF per registrare danni
  o cure, oppure l’icona di espansione per passare alla **Vista completa**.
- **Mani** apre anche l’equipaggiamento. **Condizioni** permette di regolare l’esaurimento.
  **Senza azione** raccoglie le opzioni gratuite. Se sono disponibili almeno tre magie
  nella stessa categoria, tocca **Incantesimi** per cercarle per nome.
- Sul telefono in verticale trovi **Annulla**, il libro con il registro e **Fine turno**
  sopra la navigazione. In orizzontale e su schermi ampi i comandi passano in alto.
  A fine turno la vista passa alle reazioni. **Nuovo turno** riapre le azioni.
- Quando lanci una magia che richiede [concentrazione](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary#Concentration),
  il nome compare in Combattimento e Magia. Dopo ogni danno registrato, conferma l’esito del tiro
  salvezza su Costituzione oppure scegli **Decidi dopo**. **Verifica** riapre i tiri in sospeso
  anche dopo un ricaricamento. Puoi usare **Interrompi** quando l’effetto termina.
  L’app tiene traccia degli incantesimi lanciati dal turno. Il tavolo gestisce la durata.

- Segna ogni spostamento, attiva **Terreno difficile** per i tratti interessati
  o tocca il movimento rimasto per correggerlo. Apri l’ultima voce per vedere il
  registro del turno, inclusi i costi per rialzarsi o usare una manovra.
- Scegli l’arma in **Azione**, poi **Tiro per colpire** e **Usa risultato**. Puoi anche
  segnare direttamente **Colpito** o **Mancato** dopo un tiro al tavolo. Con **Colpito**
  puoi tirare i danni e confermare, oppure confermare senza tirarli. I risultati confermati
  entrano nel registro. Ripetere un tiro o chiudere la finestra prima della conferma
  lascia intatti azioni e munizioni. Prima dello scontro puoi provare l’arma liberamente.
  Risolvi le opzioni di **Dopo l’attacco** prima di registrare il colpo seguente.
  Per esempio, un colpo con l’alabarda può sbloccare **Doppio fendente**.
  Con due armi leggere, **Graffio** e il colpo bonus sono alternative per lo
  stesso attacco extra, utilizzabile una sola volta nel turno.
- Il guerriero può sferrare 2 attacchi per azione al 5° livello, 3 all’11° e 4
  al 20°. **Azione impetuosa** concede un’altra azione, esclusa Magia. Dal 17°
  livello hai due usi per riposo, da spendere in turni diversi.
  Se scegli due azioni di Attacco, **Attacco extra** si applica a entrambe
  e puoi sferrare rispettivamente 4, 6 e 8 attacchi.
- Con il pacchetto del Maestro di Battaglia, le manovre scelte condividono i
  dadi di superiorità. Per esempio, **Colpo del comandante** sostituisce un
  attacco e **Replica** spende la reazione. Il registro conserva il dado tirato.
- Per pugnali, giavellotti, asce, lance, martelli leggeri e tridenti scegli
  **Mischia** o **Lancio** prima di segnare l’esito. In mischia conservi
  l’arma. Se la lanci, indica la distanza e la direzione in cui cade.
  La scheda mostra la gittata e scala un esemplare equipaggiato anche
  se manchi il bersaglio. I dardi si usano solo con
  **Lancio**. Se l’arma compare solo tra gli attacchi, al primo lancio la
  scheda registra nello Zaino un esemplare e ne scala la quantità.
- **Riponi** libera la mano e conserva l’arma nello Zaino. **Lascia cadere**
  la deposita ai tuoi piedi. In **Armi sul campo** ogni esemplare ha una
  posizione. Per la raccolta la scheda considera a portata una casella
  (1,5 m o 5 piedi). Per un pugnale a 6 m, **Raggiungi** scala 4,5 m di
  movimento su terreno normale. **Raccogli** compare quando sei a portata
  e usa la prima mano libera a partire dalla destra. Puoi scegliere la mano
  dal suo menu. Se ti resta un attacco puoi rilanciare subito l’arma.
- Se il movimento non basta, **Avvicinati** percorre il tratto possibile
  e conserva la distanza residua per il turno successivo. Il costo tiene
  conto del terreno difficile e della condizione Prono. Sulla
  [griglia](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game#PlayingonaGrid)
  ogni passo, anche diagonale, costa una casella su terreno normale.
  Per distanze fuori griglia la scheda arrotonda al piede superiore.
- Con **Muoviti verso** scegli una delle otto direzioni per i passi manuali.
  Ogni spostamento aggiorna tutte le distanze. Se ci sono ostacoli o il
  terreno cambia, segna il percorso a tratti. Tocca il nome dell’arma per
  correggerne la posizione senza muoverti. Nei vecchi salvataggi usa
  **Indica posizione** prima di raccogliere l’arma. **Annulla** ripristina
  il movimento, le posizioni, le mani e lo Zaino.
- Per ogni colpo dell’[azione Attacco](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary#AttackAction)
  puoi impugnare, riporre, lasciar cadere o raccogliere un’arma una volta,
  prima o dopo il colpo. La scheda usa prima l’opportunità subito dopo un
  colpo, poi l’[interazione gratuita del turno](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game#InteractingwithObjects)
  e infine l’opportunità prima del prossimo colpo. Quando serve un’azione,
  puoi confermare **Utilizzare** oppure iniziare **Attacco** e conservare
  tutti i colpi. Per indossare o togliere lo [scudo](https://www.dndbeyond.com/sources/dnd/br-2024/equipment#Armor)
  devi usare **Utilizzare**. La CA automatica si aggiorna insieme allo scudo.
- Se usi l’interazione gratuita per aprire una porta o per un altro oggetto,
  segna **Interagisci con un altro oggetto** in **Senza azione**. La scheda
  ne tiene conto per i cambi d’arma successivi.
- A fine scontro indica quante armi hai ritrovato tra quelle ancora sul campo.
  Se hai lanciato, raccolto e rilanciato lo stesso pugnale puoi recuperarne
  uno solo. La scheda aggiorna lo Zaino. Se avevi lanciato l’ultimo esemplare,
  puoi equipaggiarlo di nuovo dopo il recupero di fine scontro.
- Ogni tiro con arco, balestra, fionda, cerbottana o arma da fuoco scala una
  munizione dallo Zaino, anche se manca il bersaglio. La scheda usa prima le
  munizioni equipaggiate, poi quelle riposte. A zero, modifica la quantità
  in **Inventario** per tornare a usare l’arma.
- Con **Termina combattimento** puoi dedicare 1 minuto a recuperare metà delle
  munizioni usate nell’intero scontro, arrotondando per difetto. Per esempio,
  dopo 7 tiri con l’arco puoi recuperare 3 frecce. Se hai usato più tipi di
  munizioni, puoi modificare la ripartizione proposta entro il limite totale.
  **Recupera e termina** aggiorna lo Zaino. **Termina senza recupero** lascia
  le quantità invariate. La scheda ti offre la stessa scelta quando un riposo
  chiude lo scontro.
- Equipaggia i consumabili del catalogo per usarli nel turno. Confermare una
  pozione di guarigione spende l’azione bonus e una pozione. Puoi inserire o
  tirare 2d4 + 2 per aggiornare i PF, oppure lasciare vuoto il campo. Se la
  somministri a un alleato, seleziona **Applica a un alleato**.
  La scheda scala anche fiale, olio, reti, triboli e sfere metalliche.
  Una borsa del guaritore dura dieci usi. Segna a mano il recupero di reti,
  triboli e sfere metalliche.
- Con **Prepararsi** indica l’evento e la risposta. Dopo **Fine turno** puoi
  ancora reagire. Usare un’altra reazione fa perdere quella preparata.
  **Inizia turno successivo** ripristina la reazione e fa scadere la preparazione.
- Per i talenti personali, in **Capacità** puoi indicare usi e riposo di ricarica.
  Scegli se mostrarli tra azioni, azioni bonus o reazioni. Puoi anche tenere il
  contatore solo in Capacità, ad esempio per un talento di esplorazione.

Il turno si salva nella scheda. Durante uno scontro la finestra del browser ricorda l’ultima
sezione e il pannello scelto per ciascun personaggio. **Annulla** conserva fino a 40 operazioni
anche passando a un’altra sezione, purché i dati interessati siano rimasti invariati.
La cronologia si azzera chiudendo la scheda, ricaricando la pagina o terminando lo scontro.
**Termina combattimento** conserva le modifiche a PF, risorse e Zaino. Un riposo
chiude il combattimento e ricarica le risorse previste.

La gestione del turno è comune alle classi. Le opzioni automatiche dipendono da
privilegi supportati, scelte, attacchi, incantesimi e risorse della scheda.
Il tavolo verifica bersagli, distanze, interazioni con altri oggetti, condizioni
di attivazione ed esito dei tiri per colpire. Per una magia preparata con **Prepararsi** segna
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
L'app genera la scheda in locale. A pagina 3 l'anteprima, il PDF e la stampa mostrano
l'immagine intera del personaggio. Le schede che hanno solo il ritaglio usano quello.
Senza ritratto il riquadro resta libero.

## Struttura

```
src/
├── App.svelte              Home e caricamento della scheda e del wizard
├── CharacterWorkspace.svelte  sezioni della scheda e sessione di combattimento
├── service-worker.js       cache dei file statici della versione pubblicata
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
│   ├── characterBuilder.js creazione della scheda e interfaccia comune
│   ├── creationDraft.js    modello della bozza e regole condivise
│   ├── creationAutofill.js compilazione automatica delle scelte
│   ├── creationValidation.js validazione in creazione e avanzamento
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
e2e/                 prove della build in Chromium con Playwright
scripts/             esportazione e verifica dei pacchetti, generazione della cache offline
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

La scheda si salva automaticamente in IndexedDB e si riapre alla visita successiva.
Tornando alla Home si chiude la scheda dopo la conferma del salvataggio.

- **Recenti** mostra fino a otto personaggi. **Tutti** permette di cercare per nome,
  classe o specie. Nel menu **…** puoi duplicare, esportare o nascondere una scheda dai recenti.
- **Cestino** conserva le schede finché scegli di ripristinarle o di eliminarle definitivamente.
  Dopo lo spostamento puoi usare anche **Annulla**.
- **Backup → Scarica backup** include i personaggi, il cestino, i ritratti e i modelli Homebrew
  utilizzati. **Importa scheda** accetta anche il backup. Aggiunge copie in caso di ID già presenti.
  Esporta separatamente il Diario e i modelli Homebrew inutilizzati. Conserva i file dei manuali.
- Se il salvataggio fallisce, mantieni aperta la pagina e usa **Esporta JSON** prima di liberare
  spazio e riprovare. Se un’altra finestra ha modificato la scheda, scegli **Salva come copia**
  per conservare le tue modifiche senza sovrascrivere l’altra versione.

Al primo avvio, apri lo stesso indirizzo con lo stesso profilo del browser. L’app importa la scheda
attiva e i precedenti recenti una sola volta e conserva le copie discordanti con ID distinti.
I dati v1 e gli originali dei vecchi ritratti restano intatti. Una scheda già rimossa
dalla vecchia versione può essere recuperata solo se esiste ancora una copia.
Conserva un backup fuori dal browser prima di cancellare i dati del sito o cambiare dispositivo.

Le schede salvate con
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
