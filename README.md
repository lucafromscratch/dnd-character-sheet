# Scheda personaggio 5E

Scheda digitale compatibile con 5E, con creazione guidata, catalogo italiano SRD 5.2.1
e pacchetti locali facoltativi. I personaggi restano nel browser. Il server Node.js
è facoltativo e serve per il [tavolo in tempo reale](#tavolo-in-tempo-reale).

Pensata prima di tutto per **telefono e tablet** (navigazione in basso, pulsanti grandi, finestre a scorrimento
dal basso), con layout a barra laterale e colonne multiple su desktop.

## Avvio

Si consiglia [Node.js](https://nodejs.org/) 24 LTS per eseguire Vite, Vitest e gli script dei pacchetti.

```bash
npm install
npm run dev      # http://localhost:5173
npm run check    # TypeScript, svelte-check ed ESLint
npm test         # suite pubblica sul catalogo SRD
npm run test:all # aggiunge i test del catalogo completo se disponibile
npm run build    # file statici in dist/, da ospitare dove vuoi
npm run tavolo   # dopo la build, app e WebSocket per la partita in LAN
```

## Uso offline

Apri la versione pubblicata su HTTPS con la connessione attiva. In **Preferenze → Uso offline**
attendi **App pronta per l’uso offline su questo dispositivo**. Puoi poi riaprire lo stesso
indirizzo nello stesso profilo del browser anche in modalità aereo. Sono disponibili il catalogo
SRD, la creazione guidata, la scheda, il combattimento, il Diario e la generazione del PDF.
Se il download è incompleto, controlla spazio e connessione e premi **Riprova**.
Se all’avvio il catalogo non è disponibile, **Riprova** ricarica l’app mantenendo
i dati salvati nel browser.

All'avvio l'app carica solo la lingua scelta in **Preferenze**. Se usi il solo SRD,
la Home legge i dati necessari per riconoscere i personaggi e rimanda le descrizioni
degli incantesimi all'apertura delle sezioni che le usano. Con altri manuali attivi
servono subito anche i testi per distinguere le edizioni. La scheda e il motore di
stampa si caricano all'apertura di un personaggio.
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
npm run check
npm run test:coverage
npm run build
npx playwright install --with-deps --only-shell chromium firefox webkit
npm run test:e2e
npm run test:compat
```

Il comando Playwright con `--with-deps` può installare librerie del sistema operativo.
Se sono già disponibili, puoi omettere il parametro. Per la sola suite Chromium
basta `npx playwright install --only-shell chromium`.

I controlli statici si possono anche lanciare singolarmente con `npm run typecheck`,
`npm run check:svelte` e `npm run lint`. TypeScript controlla i modelli, gli schemi,
i moduli JavaScript con `@ts-check` e i [contratti di tipo](tests/types).
`svelte-check` esamina i componenti e segnala anche gli avvisi come errori.

`npm run test:coverage` esegue la suite pubblica e misura con V8 i moduli critici
elencati in [vite.config.js](vite.config.js). Le soglie complessive sono 92% delle
righe, 85% dei rami, 89% delle funzioni e 89% delle istruzioni. Il rapporto locale
è in `coverage/index.html`, il riepilogo in `coverage/coverage-summary.json`.

I test Playwright servono la build presente in `dist/` su un indirizzo locale temporaneo,
sotto un percorso come quello di GitHub Pages. Usano profili isolati e dati fittizi.
Ripeti la build dopo ogni modifica. Per una verifica manuale usa `npm run preview` su
localhost. Il server di sviluppo `npm run dev` lascia disattivata la cache offline.

Le prove in [e2e](e2e) sono raggruppate per funzionalità. Puoi rieseguire un dominio
con `node --test e2e/archive.test.mjs`, ad esempio. `npm run test:e2e` comprende
le prove Chromium, il protocollo WebSocket e le verifiche di accessibilità con axe
sulla Home, nelle Preferenze e sulla scheda. Un test da tastiera verifica anche
il focus nella finestra delle Preferenze e alla chiusura. `npm run test:compat`
controlla importazione, salvataggio, riapertura, lingua e vista su schermo stretto
sia in Firefox sia in WebKit.

La suite verifica l’archivio oltre gli otto recenti, le collisioni di ID, due finestre
concorrenti, il ripristino del Diario, la CA dopo l’avanzamento e la stampa da tastiera.
Controlla che la Home con il solo SRD carichi meno di 800 kB di JavaScript senza compressione.
Con 100 personaggi e cinque modifiche alla stessa scheda, la seconda finestra deve leggere
solo cinque voci dell’indice. Su telefono, con 64 mappe dotate di sfondo, la suite conta
le anteprime caricate all’apertura e verifica l’ultima mappa dopo lo scorrimento.
Le prove offline coprono la riapertura a freddo, il turno compatto su telefono,
il PDF, il recupero da un download incompleto e il passaggio a una nuova versione.
Le prove del tavolo usano un Master e più avventurieri su HTTP/WS e HTTPS/WSS.
Per il certificato temporaneo di test serve il comando `openssl`.

GitHub Actions esegue questi controlli sulle pull request verso `main` e prima
della pubblicazione. Solo `main` può pubblicare la build verificata.
Per intervenire sul salvataggio e sulla sincronizzazione consulta la
[struttura dei dati persistenti](docs/persistenza.md) e il
[protocollo WebSocket del tavolo](docs/protocollo-tavolo.md).
I controlli con il catalogo completo restano locali tramite `npm run test:all`.

## Trasferire una scheda

Usa **Esporta JSON** nella testata. Sull’altro dispositivo scegli **Importa scheda**
e apri lo stesso file. La scheda include i modelli homebrew che usa, le scelte del
personaggio e gli utilizzi spesi. I pacchetti dei manuali restano separati.

Se il personaggio ha lo stesso ID di una scheda locale, **Salva come copia** conserva entrambe
le versioni con ID diversi. **Sostituisci** sposta la versione precedente nel cestino.

L’app controlla anche la coerenza dei dati. Se trova, per esempio, 15 PF su un massimo di 10,
mostra il valore originale e quello proposto per ogni correzione. **Accetta le correzioni**
importa la copia corretta. **Annulla** lascia invariato l’archivio. Il file originale resta intatto.

Se un campo ha un formato incompatibile, due oggetti hanno lo stesso ID o un attacco
rimanda a un oggetto inesistente, l’app indica dove intervenire nel JSON.
Per un backup l’app controlla tutte le schede prima di salvare. Un errore blocca l’intero ripristino.
Se una vecchia scheda non si apre, torna a **Personaggi** e usa **… → Esporta JSON**
per conservarne una copia prima di correggere il file.

L’app riusa i modelli Homebrew identici. Se trova lo stesso ID con contenuti diversi,
conserva la versione locale e collega la scheda importata a una copia distinta.
Puoi continuare a importare le schede precedenti. Per trasferire anche i modelli
che il personaggio non usa, esporta la libreria da **Preferenze → Homebrew**
oppure usa il [backup generale](#backup-generale).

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

### Rimuovere una classe

Se hai più classi o hai raggiunto il livello 20, apri **Sali di Livello** e poi
**Gestisci classi**. Seleziona **Rimuovi** accanto alla classe per vedere cosa
cambierà. **Annulla** lascia intatta la scheda. **Elimina** rimuove tutti i livelli
della classe. Se nel frattempo la scheda cambia, riapri il riepilogo per verificare
i nuovi valori prima di confermare.

La scheda conserva i benefici forniti da altre fonti e le modifiche manuali.
Ad esempio, un Guerriero che ottiene la maestria in Atletica come Ladro torna
alla competenza precedente quando rimuove il Ladro. Attrezzatura, monete e
punti esperienza rimangono sulla scheda. Gli slot e gli usi già spesi vengono
limitati ai nuovi massimi.

Il massimo dei PF viene ricalcolato se rimane almeno una classe e il contributo
da sottrarre è verificabile. I danni subiti e i PF temporanei vengono conservati,
con un minimo di 1 PF per chi aveva ancora PF. Chi era a 0 PF resta a 0.
Nelle schede più vecchie alcune scelte, come le padronanze d’armi e gli
incantesimi, possono essere prive di una fonte certa. In questo caso il riepilogo
ti invita a controllarle e la scheda le conserva.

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
**La mia campagna**. Alla prima apertura del Diario, l'app trasferisce in IndexedDB
le campagne e la selezione attiva dalla versione 2, oppure il diario della versione 1.
Se entrambi mancano, recupera gli appunti della scheda aperta. Le copie precedenti
in `localStorage` restano intatte. Dopo la migrazione l'app usa IndexedDB.

Ogni campagna ha un salvataggio separato. Durante la digitazione il Diario aggiorna
subito i collegamenti e raggruppa le scritture in finestre di 150 ms. Quando esci
dal Diario avvia subito il salvataggio. Se la pagina passa in secondo piano o si
chiude durante una scrittura, l'app prova a conservare in `localStorage` una copia
temporanea delle campagne modificate. Alla riapertura del Diario recupera la copia
e la elimina dopo il salvataggio in IndexedDB. Se nel frattempo qualcuno ha
modificato o eliminato la stessa campagna, cerca una copia contrassegnata
come **Recuperata**.

Puoi modificare campagne diverse in più finestre. Ogni finestra mantiene la sua
selezione e riceve gli aggiornamenti delle altre. Se due modifiche alla stessa
campagna si sovrappongono, il Diario sospende il salvataggio e conserva il testo
locale. **Conserva entrambe** salva le modifiche in conflitto in una campagna
separata e mantiene la versione dell’altra finestra. **Usa versione salvata**
chiede conferma prima di scartare le sole modifiche locali in conflitto. Puoi
anche usare **Esporta diario** prima di decidere. Se manca spazio, liberalo e
scegli **Riprova**.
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

Se parti da **Scheda vuota**, con **Aggiungi classe** puoi usare i PF iniziali
della classe oppure mantenere quelli già annotati. Il calcolo della classe
sostituisce il massimo provvisorio e conserva i danni e i PF temporanei.
Ai livelli successivi, con **Tiro del dado**, inserisci un numero intero
tra 1 e il massimo del Dado Vita, senza modificatori.

Se una scheda importata non contiene il conteggio dei Dadi Vita della classe,
all’avanzamento puoi spendere il nuovo dado. Il primo riposo lungo dopo
l’avanzamento rende disponibili anche quelli dei livelli precedenti.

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

I PF, i danni e le cure sono sempre interi. Per esempio, 5 danni dimezzati
diventano 2. Se incolli un importo come 2,5, la scheda usa 2. Per i dadi
devi inserire un risultato intero valido.

Tocca la **barra dei PF**, anche quella compatta che compare scorrendo la scheda.
Inserisci la quantità e scegli **Danni**, **Cura** o **Imposta PF temp.**. I danni consumano
prima i PF temporanei. **Correggi PF attuali** imposta direttamente il valore indicato.
Puoi annullare le ultime modifiche ai PF e ai tiri finché la scheda resta aperta.
Con **Correggi PF massimi** puoi riportare il totale di un personaggio già creato.
La correzione conserva i danni subiti fino a un minimo di 1 PF per un personaggio
in vita. In creazione guidata, dal livello 2, puoi inserire nel riepilogo i risultati
dei singoli Dadi Vita senza modificatori oppure usare il valore medio.

Accanto alla barra trovi **Riposo**. Durante il riposo breve puoi spendere più Dadi Vita
prima di confermare. Il riposo lungo ripristina i Dadi Vita e azzera i PF temporanei.
Tocca **Classe Armatura**, la matita di **Iniziativa** o **Velocità** per modificare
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

### Master ed editor delle mappe

Apri **Master** dalla schermata dei personaggi. Con **Nuova mappa** parti
da una griglia vuota. Con **Importa immagine** crei una griglia in base
alle proporzioni di un file PNG, JPEG o WebP fino a 12 MB. Se la libreria
è vuota, puoi anche modificare l’esempio **Il guado**.

1. In **Griglia** imposta da 5 a 55 righe e colonne, anche su mappe
   rettangolari. Ogni casella misura 1,5 m (5 piedi). Riducendo le
   dimensioni tagli il bordo inferiore e quello destro.
2. In **Sfondo** puoi importare o sostituire l’immagine anche dopo aver
   disegnato. Trascinala per allinearla alla griglia e regola scala,
   posizione e opacità. **Adatta** mantiene le proporzioni originali.
   **Estendi** fa coincidere i quattro bordi dell’immagine con la griglia.
3. In **Disegna** scegli pennello, linea o rettangolo vuoto o pieno.
   Trascina il dito o il mouse per disegnare. Puoi usare anche le frecce
   e la barra spaziatrice per dipingere una casella alla volta. **Gomma**
   cancella il terreno e gli ostacoli senza intaccare lo sfondo.
4. Indica la **Partenza** su una casella percorribile. Con + e − regoli
   lo zoom. Le quattro frecce spostano la vista ingrandita. Puoi annullare
   e ripetere gli ultimi 40 interventi, anche con Ctrl/Cmd+Z e Maiusc+Ctrl/Cmd+Z.
5. Dai un nome alla mappa e scegli **Salva mappa**. Dalla libreria puoi
   riaprirla, duplicarla o eliminarla. Il browser comprime le immagini
   sul dispositivo e conserva la libreria in locale, anche offline.
   Il backup dei personaggi include la mappa dello scontro personale in corso.
   Per salvare tutta la libreria usa il [backup Master](#backup-master) o il [backup generale](#backup-generale).

Durante le modifiche, **Bozza salvata** indica che puoi riprendere la mappa
su questo dispositivo. Per fare una pausa scegli **← Mappe → Mantieni bozza**.
In **Master → Mappe → Mappe in lavorazione** scegli **Riprendi bozza** per
ritrovare nome, sfondo, terreno e partenza. La cronologia di annullamento dura
solo finché l’editor rimane aperto. Se qualcuno ha modificato o eliminato la
mappa di partenza, usa **Salva copia** per conservare la tua versione.

Le immagini sono uno sfondo. Disegna sopra gli ostacoli che devono avere
effetto in gioco. Muri e porte chiuse bloccano movimento e attacchi.
Acqua e terreno difficile costano un passo in più per casella. Le porte
aperte, l’erba e la pietra hanno costo normale. **Pericolo** è un segnale
visivo i cui effetti sono a discrezione del Master.

Nella scheda scegli **Combattimento → Inizia con mappa**. Se lo scontro è
già in corso, usa **Mappa → Modifica → Carica mappa**. Il personaggio
parte dalla bandierina e conserva il movimento già speso e le posizioni
relative delle armi a terra. Se un ostacolo coprirebbe un’arma, la
sostituzione viene impedita. Lo scontro usa una copia indipendente,
quindi puoi aprire porte o cambiare il terreno con **Modifica** e
riutilizzare la mappa originale in futuro.

### Backup Master

1. In **Master → Backup** scegli **Scarica backup**. Il file JSON comprende le
   mappe con gli sfondi, i mostri personalizzati e tutti gli scontri salvati,
   inclusi quelli in preparazione e quelli conclusi. Conservalo in un luogo
   privato perché contiene le note del Master e le statistiche delle pedine.
2. Sul dispositivo di destinazione apri **Master → Backup → Importa backup Master**.
   Controlla il numero di mappe, mostri e scontri e scegli **Aggiungi copie**.
   Ogni importazione aggiunge copie indipendenti, anche a parità di nome.
   Un file non valido o lo spazio insufficiente annullano l'intero ripristino.
3. In **Scontri** scegli **Riprendi**. Ritrovi la griglia, il turno, i PF, le
   scorte, le condizioni, gli oggetti a terra e le eventuali reazioni in attesa.
   Le pedine ripristinate sono indipendenti dalle schede personali. Per giocare
   in rete crea nuovi inviti. La cronologia di **Annulla** dura solo finché
   lo scontro resta aperto.

### Mostri, partecipanti e iniziativa del Master

1. In **Master → Mostri** trovi sette profili sintetici adattati
   dall’[SRD 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf).
   Scegli **Personalizza** per salvarne una variante o **Nuovo mostro**
   per inserire taglia, CA, PF, velocità, iniziativa, attacchi e note.
   Per un attacco in mischia inserisci la stessa portata nei due campi di
   gittata. Le distanze seguono l’unità impostata nelle preferenze.
2. Scegli **Prepara scontro** su una mappa, oppure **Master → Scontri →
   Nuovo scontro** per selezionare la mappa o una griglia vuota.
   Con **Aggiungi partecipante** puoi scegliere una scheda locale,
   inserire un avventuriero a mano o aggiungere alleati e mostri.
   La scheda fornisce una copia di nome, PF, CA, velocità, taglia,
   iniziativa, attacchi disponibili e relative scorte. Controlla questi
   dati e il numero di attacchi per turno prima di confermare.
3. Tocca una casella per posizionare la pedina selezionata. Le pedine
   grandi occupano più caselle a partire dall’angolo superiore sinistro.
   La bandiera della mappa è un riferimento per la partenza. Ogni
   partecipante ha un numero visibile sia sulla mappa sia nell’elenco.
4. Tocca il punteggio a sinistra del nome per inserire un totale o
   tirare il d20. **Tira iniziativa** completa i risultati mancanti.
   I mostri aggiunti insieme con **Quantità** condividono un tiro e
   conservano PF e turni individuali. Le frecce risolvono i pareggi
   secondo l’ordine concordato al tavolo. **Inizia combattimento**
   attiva il primo partecipante nell’ordine così ottenuto.
5. Seleziona una destinazione e conferma il movimento della pedina
   attiva. **Correggi posizione** permette al Master di riposizionare
   una pedina senza spendere movimento. Per usare un attacco del profilo
   attivo seleziona la pedina bersaglio e premi **Attacca**. Il tiro
   considera ostacoli, distanza e CA. Il Master verifica gli effetti
   speciali e il numero di attacchi, poi conferma i danni. Può anche
   assegnare danni o cure direttamente alla pedina selezionata.
6. **Prossimo turno** ripristina il movimento e avanza il round al termine
   dell’ordine. A 0 PF gli avventurieri morenti effettuano il tiro
   contro morte in automatico. Mostri e alleati saltano il turno
   salvo che il Master abbia abilitato i tiri anche per loro.
   Puoi escludere o reinserire partecipanti e aggiungere rinforzi.
   Un rinforzo con iniziativa superiore a quella di chi sta agendo entra
   nel round successivo. **Annulla** ripristina fino a 40 modifiche
   finché lo scontro resta aperto.

Lo scontro si salva dopo ogni modifica. Riaprilo da **Master → Scontri →
Riprendi**. **Concludi scontro** lo conserva per la consultazione. Mappe,
mostri personali e scontri del Master sono locali al browser e restano
separati dal backup delle schede. Quando aggiungi una scheda locale,
**Sincronizza PF, risorse e scorte con la scheda personale** è attivo
in partenza. Disattivalo se vuoi giocare con una copia indipendente.
**Scollega** interrompe la sincronizzazione e rende la scheda nuovamente
disponibile. **Annulla** continua a funzionare sulle azioni di gioco senza
riattivare un collegamento revocato.

Per associare una pedina a una scheda locale, seleziona l’avventuriero e apri
**Collega scheda**. Scegli la scheda e controlla i PF prima di confermare. Il
profilo della scheda sostituisce quello della pedina, che mantiene posizione e
iniziativa. Recupera prima gli oggetti lasciati a terra e completa le azioni
in corso. Se la scheda viene modificata altrove, la sincronizzazione si sospende
e puoi ripetere il collegamento usando i dati aggiornati.

Se due finestre modificano lo stesso scontro, **Salva copia** crea uno scontro
indipendente, scollegato dalle schede personali e dal tavolo condiviso.
**Riprendi** carica l’ultima versione salvata. Se un’altra finestra modifica lo scontro
durante la sincronizzazione, l’app blocca l’aggiornamento della scheda dalla versione
superata. Torna a **Scontri** per riaprire la versione aggiornata.

### Tavolo in tempo reale

Per una partita **in LAN** esegui `npm ci`, `npm run build` e `npm run tavolo`
sul computer del Master. Apri **http://localhost:8787** e lascia il server
in esecuzione. Per una partita **online** usa un server raggiungibile in
HTTPS con WebSocket. La [guida al tavolo](docs/tavolo.md) spiega come
configurare la rete e come usare le schede già salvate su un altro indirizzo.

1. In **Master → Scontri** prepara le pedine, poi scegli **Condividi →
   Apri tavolo**. Seleziona un indirizzo raggiungibile dai giocatori e
   invia a ciascuno il link relativo al suo avventuriero. Tieni aperto
   lo scontro. Puoi controllare chi è collegato e cambiare un singolo link.
2. Ogni giocatore apre il proprio link. Prima dell’inizio può selezionare
   una scheda locale e scegliere **Proponi scheda**. Il Master controlla e
   accetta il profilo. La pedina conserva numero, posizione e iniziativa.
   Con la sincronizzazione attiva compare **Scheda sincronizzata** accanto
   al nome della scheda che riceverà gli aggiornamenti.
3. Il Master avvia lo scontro. Chi è di turno tocca una casella e conferma
   il percorso oppure tocca una pedina e sceglie l’attacco. Il Master
   convalida automaticamente le mosse nel suo browser. Tutti vedono
   l’esito sulla mappa. **Fine turno** passa al prossimo partecipante.
4. Il Master gestisce mostri e alleati, può correggere una posizione,
   annullare una modifica o far avanzare il turno. **Interrompi**
   chiude il tavolo e revoca gli inviti. Lo scontro resta salvato.

In **Risorse e zaino** usa una pozione, spendi risorse di classe o registra
uno slot. PF, scorte e munizioni si aggiornano nella scheda collegata dopo
ogni conferma, anche quando il Master annulla una mossa. Leggi i
[dettagli della sincronizzazione](docs/tavolo.md#schede-personali) per
gestire più dispositivi e modifiche concorrenti.

### Incantesimi, manovre e maestrie al tavolo

Durante il tuo turno apri **Incantesimi e tecniche** sopra la mappa. Scegli
una magia e lo slot, poi tocca una pedina, il centro dell’area o una
direzione. Controlla l’anteprima, inclusi gli alleati, e premi **Lancia
incantesimo**. Il Master calcola i tiri e condivide gli esiti con tutti.
Le zone persistenti sono tratteggiate. Una stella indica una pedina con
effetti attivi o in concentrazione.

Dopo un attacco ritrovi nello stesso menu le tecniche compatibili con
l’arma e l’esito. Seleziona un secondo bersaglio quando richiesto e premi
**Applica tecnica**. Le manovre richiedono un pacchetto che le includa
e le scelte del personaggio.

In **Modifica → Tiri salvezza e incantesimi** il Master può configurare
anche la magia di mostri e alleati. La [guida alle tecniche sulla
mappa](docs/tavolo.md#magia-e-tecniche-sulla-mappa) descrive i 63 profili
predefiniti, le regole personalizzabili e i casi da risolvere al tavolo.

### Reazioni e difese al tavolo

Se un avversario sta per uscire dalla tua portata, la mappa si ferma
prima del passo. Scegli un attacco di opportunità o **Passa senza reagire**.
Il movimento riprende dalla casella raggiunta. **Disimpegno** evita le
normali opportunità. La reazione si rinnova all’inizio del tuo turno.
Il Master può rispondere per una pedina o usare **Chiedi reazione**.

In **Modifica → Resistenze, vulnerabilità e immunità** imposta le difese.
Per assegnare danni manualmente scegli il tipo accanto alla quantità di PF
e inserisci il valore prima delle difese. Il riepilogo mostra il calcolo.
La [guida alle reazioni e alle difese](docs/tavolo.md#reazioni-e-difese)
descrive le interruzioni, gli incantesimi e i limiti dell’automazione.

### Soccorso a 0 PF al tavolo

Una pedina con **!** è morente. All’inizio del suo turno il Master tira
automaticamente il d20. Tutti vedono l’esito e i conteggi nell’ordine di
iniziativa. Il **+** indica una creatura stabile, ancora a 0 PF.

Nel tuo turno seleziona la pedina vicina per provare **Medicina**,
usare il kit da guaritore, somministrare una pozione o usare Imposizione
delle mani. Per le cure magiche e **Salvare i morenti** apri
**Incantesimi e tecniche**. Le [regole di soccorso](docs/tavolo.md#soccorso-a-0-pf)
spiegano costi, recupero, morte e correzioni del Master.

### Ritorno in vita e oggetti a terra

Prima di proporre la scheda, indica nello zaino il tipo e il valore dei
componenti per il ritorno in vita. Sul tavolo controlla **Oggetti in mano**.
Quando perdi conoscenza, il simbolo ◆ segna ciò che hai lasciato cadere.
Puoi raccoglierlo nel tuo turno o recuperarlo alla fine dello scontro.

Per riportare in vita un compagno scegli la magia in **Incantesimi e
tecniche** e tocca la sua pedina. Il giocatore decide se tornare in vita.
La [guida al ritorno in vita](docs/tavolo.md#ritorno-in-vita-e-oggetti-a-terra)
descrive i cinque incantesimi, il passaggio del tempo e il recupero nello zaino.

### Scambi al tavolo

Nel tuo turno seleziona una pedina vicina e apri **Passa un oggetto**.
Puoi offrire un’arma, un oggetto o una quantità di scorte. Il destinatario
può accettare, rifiutare o proporre un oggetto in cambio. La conferma
aggiorna le mani e gli zaini di entrambi.

Da **Oggetti a terra** puoi impugnare anche l’arma di un’altra pedina.
Il tavolo applica le tue competenze e usa le tue munizioni. Consulta la
[guida agli scambi](docs/tavolo.md#scambiare-oggetti-e-usare-le-armi-altrui)
per costi, restituzioni e sincronizzazione.

### Scudi e armature al tavolo

Apri **Scudi e armature** per vedere la CA prevista e i tempi.
Per passare una protezione indossata scegli **Togli**, poi usa
**Passa un oggetto**. Chi la riceve sceglie **Indossa** dal proprio
zaino. Uno scudo impegna una mano e richiede un’azione Utilizzare.
Le armature richiedono più round. Se tutti passano il turno, il Master
può far avanzare il tempo con **Attendi il cambio di armatura**.
La [guida alle armature](docs/tavolo.md#scudi-e-armature) descrive i
tempi, l’addestramento e la sincronizzazione della CA.

### Mappa di combattimento

Apri **Combattimento → Inizia combattimento → Mappa**. Puoi usarla anche
offline, sia nella vista compatta sia in quella completa. La griglia parte
da 25 × 25 caselle, con il personaggio al centro in M13. Per scegliere
un punto di partenza diverso, usa **Modifica → Posiziona** prima della
prima modifica o del primo spostamento sulla mappa.

1. In **Modifica** scegli **Muro**, **Difficile** o **Libero** e tocca le
   caselle per disegnare o cancellare. **Estendi** aggiunge cinque caselle
   su ogni lato, fino a 55 × 55. Le coordinate cambiano insieme ai margini.
2. Torna a **Muovi**. In verde vedi le caselle raggiungibili, in giallo
   quelle che richiedono uno Scatto disponibile e in rosso quelle troppo
   lontane. Le croci indicano le zone isolate. Usa + e − per lo zoom e il
   mirino per centrare il personaggio. Con la tastiera puoi spostare il
   fuoco tra le caselle con le frecce e selezionarle con Invio.
3. Tocca una destinazione per vedere il percorso numerato, il costo e il
   movimento residuo. **Conferma movimento** percorre il tragitto. Se serve
   **Scatta e muovi**, il pulsante indica quale azione spenderai. Annullando
   l’anteprima non spendi nulla. Dopo la conferma, **Annulla** ripristina
   insieme posizione, movimento e azione.

Il percorso con il costo minore aggira i muri senza tagliarne gli angoli.
Entrare in una casella tratteggiata costa un passo in più. Se hai attivato
**Terreno difficile** per tutto il tratto, il costo aggiuntivo si applica
una volta sola. La scheda tiene conto anche della condizione Prono.

Le armi a terra con posizione nota sono segnate con un pugnale. Per le
distanze fuori griglia l’icona indica la casella più vicina e **Armi sul
campo** conserva la misura esatta. Dopo la prima modifica o mossa sulla
mappa, anche **Raggiungi** e i passi manuali rispettano muri e terreno.
I passi manuali procedono in linea retta. **Raggiungi** cerca invece una
casella da cui sia possibile raccogliere l’arma.

La mappa si salva nello scontro in corso e resta disponibile dopo la
riapertura della scheda. Terminare lo scontro o riposare chiude anche la
mappa.

### Attaccare e raccogliere armi sulla mappa

1. Tocca **Attacca** e la casella del bersaglio. Puoi anche selezionare
   una casella in **Muovi** e passare ad **Attacca**. La linea blu mostra
   il tiro diretto. Un muro attraversato o uno spigolo toccato dalla linea
   tra i centri delle caselle blocca l’attacco. Il terreno difficile
   influisce solo sul movimento.
2. Scegli l’arma e il tipo di attacco. La scheda distingue mischia, lancio
   e tiro, verifica la portata e mostra le opzioni per azione, azione bonus,
   reazione e dopo l’attacco. Fuori turno puoi effettuare le reazioni
   disponibili quando si verifica l’evento previsto al tavolo.
3. Usa **Tiro per colpire** oppure segna l’esito del tiro al tavolo.
   La scheda suggerisce le circostanze in base alla [gittata e alla distanza
   del bersaglio](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game#RangedAttacks).
   Per un tiro da vicino controlla se il nemico ti vede e può agire. Puoi
   correggere le circostanze prima del tiro. Per le armi personali senza
   una gittata leggibile, verifica la distanza al tavolo.
4. Conferma l’esito per aggiornare il turno, le mani e lo Zaino. Un lancio
   deposita l’arma nella casella bersaglio anche se manchi. Per indicare
   un’altra posizione tocca **Armi**, poi la matita accanto all’esemplare
   da spostare e infine la casella corretta. Questa correzione non spende
   movimento.

Con **Armi** puoi impugnare, riporre o lasciar cadere un’arma ai tuoi
piedi. Per recuperarne una, seleziona la casella col pugnale e apri
**Armi**. Usa **Raggiungi** o **Avvicinati** se necessario. Quando sei a
portata, scegli **Raccogli** oppure la mano dal suo menu. Se hai ancora
un attacco puoi rilanciare l’arma nello stesso turno. Senza una casella
selezionata, **Armi** mostra tutti gli esemplari sul campo.

La mappa usa le caselle come bersagli. Il tavolo verifica le creature
presenti, la copertura parziale, l’esito del tiro e i danni da applicare.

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
  Ogni spostamento aggiorna tutte le distanze. Senza mappa, segna il percorso
  a tratti per aggirare gli ostacoli. Tocca il nome dell’arma per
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
│   ├── models.ts           tipi della scheda, del combattimento, del tavolo e del catalogo
│   ├── characterBuilder.js creazione della scheda e interfaccia comune
│   ├── creationDraft.js    modello della bozza e regole condivise
│   ├── creationAbilities.js, creationChoices.js, creationTraining.js, creationSpells.js
│   ├── creationEquipment.js inventario iniziale, attacchi e scelta dell’armatura
│   ├── creationAutofill.js compilazione automatica delle scelte
│   ├── creationValidation.js validazione in creazione e avanzamento
│   ├── characterCatalog.js riferimenti ai dati di gioco, provenienza e controlli sulle schede
│   ├── pdf/                impaginazione condivisa da anteprima, stampa e PDF
│   ├── printCharacterPdf.js esportazione del PDF vettoriale
│   ├── levelUp.js          avanzamento di livello, multiclasse, PF
│   ├── levelDraft.js, levelFeatures.js, levelTraining.js, classRemoval.js
│   ├── combat.js           convalida e applicazione di una singola azione
│   ├── combatTurn.js, combatMovement.js, combatStrike.js
│   ├── encounterSession.ts stato dello scontro, salvataggi, cronologia e comandi del Master
│   ├── liveTable.js        profili pubblici e regole di accesso ai comandi dei giocatori
│   ├── characterProgression.js  scelte che una classe richiede fino a un livello
│   ├── resourceDefinitions.js normalizzazione delle concessioni di risorse
│   ├── resources.js        disponibilità e runtime esistente delle risorse
│   ├── spellcasting.js, multiclass.js, dndCalc.js
│   └── characterDefaults.js, characterModel.js, legacyMigration.js    creazione e normalizzazione della scheda
├── stores/          personaggio (salvataggio automatico), tema, unità di distanza
├── components/
│   ├── wizard/      creazione guidata e scelte di classe (riusate dall'avanzamento di livello)
│   ├── tabs/        schede della scheda personaggio e Manuale
│   ├── popups/, ui/ modali, selettori di incantesimi e oggetti, impostazioni
│   └── AppNav.svelte    barra in basso (telefono) / barra laterale (desktop)
└── i18n/            testi dell'interfaccia (it, en)
tests/               vitest: dati, creazione di ogni classe a più livelli, avanzamento 1→20, traduzioni
tests/types/         esempi di utilizzo dei tipi controllati dal compilatore
e2e/                 prove della build in Chromium con Playwright
scripts/             esportazione e verifica dei pacchetti, generazione della cache offline
```

## Controllo progressivo dei tipi

`npm run typecheck` esegue TypeScript in modalità strict senza generare file. Controlla i file
`.ts` e i moduli JavaScript che iniziano con `// @ts-check`. I template Svelte e il resto
del JavaScript restano fuori da questa verifica. Per estenderla a un modulo, aggiungi la
direttiva e riusa i tipi di [models.ts](src/lib/models.ts) nelle annotazioni JSDoc.

[I test dei tipi](tests/types/models.ts) verificano la compatibilità del catalogo SRD con
`Weapon` e `Spell`, le transizioni della scheda e i comandi del tavolo. I casi contrassegnati
con `@ts-expect-error` fanno fallire il controllo se il compilatore inizia ad accettare
un uso errato, per esempio un comando del giocatore senza revisione. Le verifiche a runtime
restano necessarie per i dati importati e i messaggi ricevuti in rete.

## Confini del sistema effects

Gli effects (`lib/effects.js`) descrivono benefici meccanici statici concessi da una fonte, per esempio un aumento
di caratteristica, una competenza o un incantesimo. `effectAdapter.js` coordina le concessioni
di privilegi e competenze in `effectGrants.js`, le scelte dei talenti in `featChoices.js`
e i relativi benefici in `featEffects.js`. `applyEffects` li raccoglie in una patch, che
`effectPatch.js` applica ai campi del personaggio. Gli effects esistono solo durante il calcolo.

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

Al primo avvio dopo l’aggiornamento, l’app indicizza una sola volta i personaggi,
le mappe e gli scontri già salvati. Con archivi grandi questo passaggio può richiedere
più tempo. In seguito la Home legge i riepiloghi e aggiorna le singole voci modificate
nelle altre finestre. La libreria carica le anteprime delle mappe man mano che scorri.
I backup continuano a includere le schede complete.

Anche la creazione guidata si salva sul dispositivo a partire dalla prima scelta.
Puoi tornare alla Home con la X. In **Personaggi in creazione** scegli
**Riprendi bozza** per ritrovare le scelte e il passaggio corrente, anche offline.
Se avevi attivato manuali aggiuntivi, assicurati che siano ancora disponibili.
Puoi iniziare altri personaggi senza perdere le bozze precedenti.
La bozza viene rimossa dopo il salvataggio della scheda o con **Elimina bozza**.
Se manca spazio, tieni aperta la pagina e libera spazio prima di uscire.

Se il Master aggiorna la scheda mentre stai confermando un avanzamento, un riposo,
una transazione o il consumo di un oggetto, l’app annulla l’operazione in sospeso.
Controlla i valori aggiornati e riapri la finestra per riprovare. A 0 PF non puoi
salire di livello né riposare, anche se hai PF temporanei.

- **Recenti** mostra fino a otto personaggi. **Tutti** permette di cercare per nome,
  classe o specie. Nel menu **…** puoi duplicare, esportare o nascondere una scheda dai recenti.
- **Cestino** conserva le schede finché scegli di ripristinarle o di eliminarle definitivamente.
  Dopo lo spostamento puoi usare anche **Annulla**.
- **Backup → Scarica backup** include i personaggi, il cestino, i ritratti e i modelli Homebrew
  utilizzati. **Importa scheda** accetta anche il backup. Aggiunge copie in caso di ID già presenti.
  Per includere anche le altre raccolte usa **Backup generale**.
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

### Backup generale

1. Dalla Home scegli **Backup generale → Scarica backup**. Il JSON comprende
   schede, cestino, ritratti originali, campagne del Diario, modelli Homebrew
   anche inutilizzati, mappe, mostri e scontri del Master. Conservalo in un
   luogo privato perché include le note del Master.
2. Sul dispositivo di destinazione scegli **Backup generale → Apri backup**.
   Controlla l’anteprima e le eventuali correzioni. Puoi aprire anche i precedenti
   archivi dei personaggi e del Master, i file del Diario v1 e v2 e la libreria
   Homebrew v1. **Annulla** lascia intatti gli archivi.
3. **Ripristina** aggiunge gli elementi mancanti. Per impostazione predefinita
   salta i personaggi e le campagne con lo stesso ID e gli elementi Master
   identici. Per tenere entrambe le versioni seleziona **Importa anche i duplicati
   come copie**. I modelli Homebrew identici vengono riutilizzati. Quelli diversi
   con lo stesso ID ricevono un nuovo ID e le schede importate restano collegate
   al modello corretto.

Il ripristino avviene in una sola transazione. Un file non valido, una versione
sconosciuta, modifiche concorrenti dopo l’anteprima o spazio insufficiente
impediscono l’importazione parziale. Se i dati locali cambiano, riapri il file.

Le bozze di creazione e delle mappe rimangono locali. Completa la creazione e
salva le mappe da trasferire prima di scaricare il file. Conserva a parte i
pacchetti dei manuali privati. Il backup esclude le credenziali del tavolo e
i collegamenti tra pedine e schede. Dopo il ripristino dovrai ricollegarle.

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
