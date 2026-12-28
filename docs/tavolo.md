# Giocare dallo stesso tavolo o a distanza

Il [flusso di gioco](../README.md#tavolo-in-tempo-reale) è lo stesso in LAN e online.
Un solo processo Node.js serve la build dell’app e collega i browser via WebSocket.
Il browser del Master salva ogni modifica e invia il nuovo stato ai giocatori.
Apri il tavolo su un server di cui ti fidi.

Per lo sviluppo consulta il [protocollo WebSocket](protocollo-tavolo.md)
e la [struttura dei dati persistenti](persistenza.md).

## Giocare sulla stessa rete

Sul computer che farà da server, dalla cartella del progetto con Node.js 24 LTS,
esegui una volta i primi due comandi. Ripetili quando aggiorni la versione.

```bash
npm ci
npm run build
npm run tavolo
```

- Sullo stesso computer apri [l’app locale](http://localhost:8787).
  Per usare un altro dispositivo come Master apri uno degli indirizzi LAN
  stampati dal comando. La partita funziona senza Internet dopo l’installazione.
- In **Condividi → Apri tavolo**, scegli l’indirizzo della rete dei giocatori,
  ad esempio `http://192.168.1.25:8787`. Controlla l’indirizzo se il computer ha
  più connessioni. Un link con `localhost` funziona solo sul computer del server.
- Se il telefono non apre la pagina, prova l’indirizzo LAN senza invito.
  Verifica che la rete consenta ai dispositivi di comunicare e che il firewall
  permetta l’accesso alla porta TCP 8787 dalla sola rete locale.
- Lascia il terminale e lo scontro aperti. Al termine usa **Interrompi**,
  poi arresta il server con Ctrl+C.

La configurazione LAN predefinita ascolta su tutte le interfacce IPv4 e usa
HTTP e WS in chiaro. Usala solo su una rete fidata. Per Internet usa HTTPS
e WSS e una password dedicata per chi apre tavoli. Vedi le
[raccomandazioni OWASP per WebSocket](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).

## Giocare online

Sul servizio di hosting usa **un’istanza** Node.js persistente con supporto
WebSocket. La build si esegue con `npm ci && npm run build` e l’avvio con
`npm run tavolo`. Il servizio deve pubblicare l’app alla radice del dominio
e inoltrare anche le connessioni WebSocket a `/tavolo`. Il processo legge
`PORT` se assegnata dall’hosting. Usa un dominio con certificato valido.

Imposta `TABLE_PASSWORD` tra i segreti del servizio e `TABLE_ORIGINS`
su `https://tavolo.example.org`, sostituendo l’esempio con l’origine pubblica.
Il Master inserisce la password in **Condividi**. Ai giocatori basta il link
individuale. Non mettere la password nel codice o nelle variabili `VITE_*`.

### Esempio con proxy HTTPS sullo stesso computer

Dopo la build, con `TABLE_PASSWORD` già impostata nell’ambiente, avvia Node
sull’interfaccia locale.

```bash
HOST=127.0.0.1 PORT=8787 TABLE_ORIGINS=https://tavolo.example.org npm run tavolo
```

Con [Caddy come reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
puoi usare questa configurazione nel Caddyfile, sostituendo il dominio.

```caddyfile
tavolo.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

Apri `https://tavolo.example.org` e usa lo stesso indirizzo come server del
tavolo. Per terminare TLS direttamente in Node, imposta sia `TLS_KEY` sia
`TLS_CERT` sui percorsi della chiave privata e della catena di certificati PEM,
fuori da `dist/`. Includi la porta pubblica nell’indirizzo e nelle origini se
diversa da 443.

### Usare le schede e le mappe già salvate

Il browser separa gli archivi per protocollo, dominio e porta. Se le tue
schede sono nell’app statica, ad esempio su GitHub Pages, apri quell’app
aggiornata. Il Master può inserire l’origine HTTPS del server in **Condividi**.
Il giocatore può incollare il link in **Unisciti al tavolo** dalla Home o
da **Combattimento**, quindi proporre la sua scheda prima del primo turno.
In alternativa, usa [Esporta JSON e Importa scheda](../README.md#trasferire-una-scheda).

Sul server elenca tutte le origini ammesse, senza percorsi e separate da
virgole. Includi anche quella usata per gli inviti.

```text
TABLE_ORIGINS=https://tavolo.example.org,https://nomeutente.github.io
```

Se ometti la lista, il server richiede che l’origine corrisponda al proprio
protocollo e host. Una pagina HTTPS richiede un server HTTPS. Per preimpostare
l’indirizzo in una build statica usa `VITE_TABLE_URL=https://tavolo.example.org npm run build`.
La pubblicazione dei soli file statici non avvia il processo Node.

## Cosa viene sincronizzato

- Tutti ricevono la mappa, incluso l’eventuale sfondo, pedine, posizioni,
  iniziativa, turno, attacchi confermati, esiti dei tiri, aree e condizioni.
  Ogni avventuriero vede i propri PF, CA, attacchi, magie, tecniche e scorte.
  Le note personali e del Master, gli ID delle schede e delle voci
  nello zaino e i ritratti restano sul dispositivo di origine.
- Il server associa l’invito a una sola pedina e accetta un collegamento
  per invito. Chi ha il link può usarlo. Condividilo in privato. **Cambia link**
  disconnette la pedina e invalida il vecchio invito.
- Il browser del Master ricontrolla turno, movimento residuo, percorso,
  ingombri, ostacoli, distanza, attacchi e scorte. Tira i dadi, applica
  lo svantaggio a gittata lunga quando previsto, verifica la CA e scala i danni prima dai
  PF temporanei. **Annulla** ripristina insieme movimento o attacco e
  le risorse che ha consumato.
- Il limite iniziale corrisponde agli attacchi di una normale azione
  Attacco. Il Master può modificarlo nella pedina.
  Senza profilo d’attacco l’avventuriero ha un colpo
  senz’armi base, +2 per colpire, 1 danno, portata 1,5 m.

### Attacchi dalla scheda

- Lo stile **Tiro** aggiunge +2 per colpire con un’arma a distanza, anche
  se la estrai dallo zaino. Vale per un dardo. Un pugnale lanciato resta
  un’arma da mischia. **Tiratore scelto** elimina lo svantaggio a gittata
  lunga con le armi a distanza, restando entro la gittata massima.
- Un’arma **Pesante** dà svantaggio sotto 13 in Forza per le armi da
  mischia o sotto 13 in Destrezza per le armi a distanza.
- Dal 3° livello da guerriero, il **Campione** mette a segno un critico
  con 19 o 20 sul d20 per armi e colpi senz’armi. Dal 15° livello vale
  anche il 18. Per gli attacchi con incantesimo la soglia resta 20.

Le pedine salvate con una versione precedente conservano i loro valori.
Se manca la soglia di critico, il tavolo usa 20. Prima di iniziare un
nuovo combattimento, riproponi la scheda per aggiornare il profilo.

## Schede personali

Prima dell’inizio, apri il tavolo dal browser che contiene la tua scheda.
Scegli **Scheda locale**, lascia selezionato **Sincronizza PF, risorse e
scorte con la scheda personale** e premi **Proponi scheda**. Il collegamento
si attiva quando il Master accetta la proposta. Verifica che **Scheda
sincronizzata** indichi il personaggio giusto. Se il Master aggiunge un
personaggio dal proprio archivio, può scegliere la stessa opzione anche offline.
L’accettazione di una proposta sostituisce il precedente profilo della pedina.

Il Master riceve le statistiche di combattimento, i modificatori dei tiri
salvezza, di Atletica e di Medicina, le condizioni, le difese, le reazioni disponibili,
gli incantesimi utilizzabili in combattimento,
le manovre, le maestrie, i nomi delle risorse, gli slot, i consumabili
riconosciuti, le competenze con armi e armature, i dati per calcolare
la CA e la velocità (inclusa la Forza), le mani, i componenti per il
ritorno in vita e i dati degli oggetti scambiabili, inclusi nomi, pesi
e quantità delle scorte nello zaino. Gli altri giocatori vedono il
risultato delle azioni, lo stato delle pedine e gli oggetti a terra.
Il collegamento tra questi conteggi e le singole voci della scheda resta
nel browser di chi la possiede. Togli la spunta per giocare con una copia.
**Scollega** interrompe le scritture future e conserva quanto già salvato.

### Durante il turno

- Danni e cure aggiornano i PF attuali e temporanei anche fuori turno.
  Le correzioni del Master includono i PF massimi.
- Scegli un bersaglio e un’arma. Ogni tiro consuma una munizione anche se
  manca il bersaglio. Si usano prima le pile equipaggiate. Il lancio scala
  un’arma, l’attacco in mischia la conserva.
- In **Risorse e zaino** premi **Usa** accanto a una voce. Recuperare Energie
  tira i dadi e ti cura. Con **Su di te** bevi una pozione o spendi i punti
  scelti per Imposizione delle mani. Per aiutare un compagno seleziona
  la sua pedina sulla griglia. Azione impetuosa spende
  un utilizzo e concede un’azione aggiuntiva con il suo numero di attacchi.
- Il lancio di una magia o l’uso di una manovra scala già lo slot o il
  dado di superiorità. Usa **Risorse e zaino** per registrare eventuali
  consumi gestiti a voce. Il Master può anche correggere
  le disponibilità in **Modifica → Risorse e zaino**. Usa **Annulla** per
  ripristinare insieme gli effetti e il consumo.

Le modifiche confermate nello scontro aggiornano la scheda su questo
dispositivo. L’app usa le quantità risultanti, così una riconnessione non
ripete i consumi. Dopo una disconnessione rientra con lo stesso browser e
indirizzo prima che il Master chiuda la condivisione. Attendi **Scheda
sincronizzata** prima di uscire.

Durante la partita esegui le modifiche dal tavolo. Una scheda aperta in
un’altra finestra dello stesso browser può seguire gli aggiornamenti. Se
modifichi separatamente la scheda, il tavolo sospende la scrittura per
proteggere la versione locale. In caso di spazio insufficiente libera spazio
e scegli **Riprova**. Se c’è un conflitto, confronta le quantità e, se
necessario, usa **Scollega** e riporta le differenze manualmente.
Per una pedina gestita localmente dal Master, **Collega scheda** permette di
ripartire dai valori della scheda personale. Controlla prima i PF, le scorte
e le risorse che vuoi conservare. La conferma sostituisce il profilo della
pedina e riattiva gli aggiornamenti successivi. Nelle copie indipendenti di
uno scontro i collegamenti sono disattivati anche se usi **Annulla**.

## Scambiare oggetti e usare le armi altrui

Prima dello scontro proponi al Master la scheda aggiornata. Lascia attiva
la sincronizzazione per registrare i passaggi nel tuo archivio. Con una
copia i cambiamenti riguardano solo la pedina. Per uno scontro preparato
con una versione precedente, riproponi la scheda prima di iniziare.

### Passare qualcosa a un compagno

1. Nel tuo turno seleziona sulla griglia un personaggio cosciente a portata
   di mano, entro 1,5 m e senza ostacoli. Apri **Passa un oggetto** sotto
   la mappa. Il Master può fare lo stesso per la pedina attiva.
2. Scegli una copia impugnata oppure una voce dello zaino. Per prelevare
   dallo zaino serve una mano libera. Se hai tre pugnali e ne impugni uno,
   puoi passare gli altri due lasciando il primo in mano. Controlla la
   quantità e premi **Offri**.
3. Chi riceve può scegliere una mano libera per un oggetto singolo,
   **Accetta nello zaino** oppure **Rifiuta offerta**. Più unità e
   munizioni vanno nello zaino, come scudi e armature. Può rispondere anche il Master.
4. Chi riceve può proporre un oggetto in mano o una protezione dello zaino in cambio di un
   singolo oggetto, quando il turno lo permette. Chi ha iniziato sceglie
   **Conferma scambio** oppure rifiuta. Alla conferma ciascuno riceve
   l’oggetto nella mano liberata o nello zaino. Si può così scambiare
   un’arma anche tenendo lo scudo nell’altra mano.

Il tavolo aspetta la risposta senza spendere reazioni. Il rifiuto lascia
intatti inventari e azioni. La consegna usa l’interazione gratuita del
turno, poi l’azione Utilizzare. Il programma conta una quantità dalla
stessa pila come una consegna e lo scambio reciproco come due interazioni
di chi lo avvia. Il pulsante indica il costo prima della conferma.
Per le regole sulle interazioni
vedi [Interacting with Things](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game).

I dettagli dell’offerta e l’esito vengono mostrati alle due persone coinvolte
e al Master. **Annulla** ripristina entrambe le pedine e le schede collegate.
Se si interrompe la connessione, rientra con lo stesso invito prima che
il Master chiuda il tavolo.

### Scudi e armature

Apri **Scudi e armature** sulla tua pedina. Per ogni oggetto trovi la
categoria, la CA prevista, il costo del cambio e gli eventuali limiti di
addestramento e Forza. Durante la preparazione puoi scegliere liberamente
cosa indossare. Per le pedine senza scheda, il Master imposta la CA senza
protezioni, la Forza, il modificatore di Destrezza e l’addestramento in
**Protezioni iniziali e addestramento** e aggiunge gli oggetti allo zaino.
Per queste pedine i valori iniziali sono Forza 10, modificatore di Destrezza
0 e addestramento in tutte le categorie. Controllali prima di iniziare.

Per cedere una protezione indossata, scegli **Togli** e aspetta che
torni nello zaino. Se hai più copie puoi già offrire quelle libere.
Seleziona il compagno vicino e usa **Passa un oggetto**. Chi riceve lo
trova nello zaino e sceglie **Indossa** nel proprio turno. Puoi usare
una sola armatura e un solo scudo alla volta.

| Protezione | Indossare | Togliere |
| --- | --- | --- |
| Scudo | 1 azione Utilizzare | 1 azione Utilizzare |
| Armatura leggera | 1 minuto (10 round) | 1 minuto (10 round) |
| Armatura media | 5 minuti (50 round) | 1 minuto (10 round) |
| Armatura pesante | 10 minuti (100 round) | 5 minuti (50 round) |

I tempi vengono dalla [tabella delle armature 2024](https://www.dndbeyond.com/sources/dnd/br-2024/equipment#Armor).
Per lo scudo scegli una mano libera. Il cambio è immediato e usa
un’azione intera, anche con Attacco Extra. Azione impetuosa può fornirla.
Se lo scudo occupa la mano di supporto, il tavolo blocca le armi che la richiedono.

Per tradurre i minuti in turni, l’app impegna un’azione per turno
a partire da quello di avvio. Il cambio termina all’inizio del turno
successivo all’ultimo round richiesto. Per esempio, cominciando al primo
round indossi il cuoio all’inizio dell’undicesimo e hai già l’azione libera.
Azioni aggiuntive non accelerano il tempo. Durante la rimozione conservi
la CA precedente fino al completamento. **Interrompi cambio**, l’incapacità,
l’uscita dallo scontro e la fine del combattimento annullano il cambio
in corso. Le azioni già spese rimangono tali.

Quando tutti accettano di passare i turni, il Master può usare **Attendi
il cambio di armatura** nel turno della pedina interessata. L’app fa
scorrere i turni, comprese durate, cure e condizioni. L’attesa si ferma
se qualcuno sta morendo o è necessaria una risposta. **Annulla** ripristina
anche i progressi, le mani e gli zaini.

Il calcolo usa i valori di chi indossa l’oggetto. Le armature leggere
aggiungono la Destrezza, le medie la limitano a +2, le pesanti la ignorano.
Lo scudo standard dà +2 solo con addestramento. L’app considera anche
Difesa, la difesa senza armatura di monaco e barbaro e i modificatori della
scheda. Se la CA è manuale, mantiene la differenza iniziale fra la CA
inserita e quella calcolata. Gli effetti temporanei e le correzioni del
Master restano nello scontro.

Se manca l’addestramento nell’armatura, il tavolo applica svantaggio
alle prove e ai tiri di Forza e Destrezza gestiti, compresi gli attacchi
fisici, e blocca gli incantesimi anche di reazione. Se manca la Forza
richiesta riduce la velocità di 3 m (10 piedi).

### Raccogliere e usare un’arma

In **Oggetti in mano** puoi scegliere **Lascia cadere**. Per raccogliere
un oggetto a terra conta la tua distanza dall’oggetto, anche se chi l’ha
lasciato è lontano o privo di sensi. Entro 1,5 m e con una mano libera,
scegli **Raccogli** per impugnarlo oppure **Prendi per il tuo zaino**.
Se sei anche a portata del proprietario, **Restituisci al proprietario**
lo rimette direttamente nel suo zaino. La raccolta da terra è immediata.

Un’arma raccolta o accettata in mano compare tra gli attacchi. Per una
scheda aggiornata il tavolo calcola tiro per colpire, danno e maestria
in base a chi la impugna. Per le pedine manuali senza competenze e
caratteristiche complete, il Master può verificare e correggere il profilo.
Se hai scelto a mano caratteristica e competenza per un attacco, la tua
pedina le conserva quando estrae l’arma. Chi la riceve usa le proprie.
Gli archi usano le frecce di chi spara. Le munizioni si passano separatamente.
Un kit conserva le cariche residue e una pozione ricevuta si può usare
da **Risorse e zaino**.

Se lanci l’arma o perdi conoscenza, l’oggetto ricompare sulla mappa a tuo
nome. A fine combattimento il recupero va a chi lo ha lasciato per ultimo.
Per restituire un prestito, passa l’oggetto prima di chiudere lo scontro.

## Soccorso a 0 PF

### Leggere la mappa

Quando un avventuriero scende a 0 PF perde la concentrazione e cade
prono e privo di sensi. Non può muoversi, agire o reagire. Gli attacchi
contro di lui hanno vantaggio, che la condizione Prono può compensare
a distanza. Un colpo a segno entro 1,5 m è critico. I tiri salvezza
su Forza e Destrezza falliscono automaticamente.

| Simbolo | Stato | Cosa succede |
| --- | --- | --- |
| **!** | Morente | Il browser del Master tira il d20 quando inizia il turno. |
| **+** | Stabile | Non tira. Resta a 0 PF finché non recupera PF o subisce danni. |
| **×** | Morto o sconfitto | I turni successivi vengono saltati. |

Tutti vedono l’esito del tiro, i successi e i fallimenti. I PF esatti
rimangono visibili al Master e al proprietario. La scheda collegata
riceve anche i cambiamenti a PF invariati. Rientrare nel tavolo non
ripete il tiro. **Annulla** sul cambio di turno ripristina anche i conteggi.

Un totale di almeno 10 dà un successo. Un 1 naturale dà due fallimenti.
Un 20 naturale fa recuperare 1 PF e consente di agire subito. Il tavolo
considera anche il vantaggio e i modificatori riportati dalla scheda,
il privilegio del Campione e gli effetti di Benedizione e Anatema.
Al terzo successo si diventa stabili e i conteggi si azzerano. Al terzo
fallimento si muore. Per proseguire usa **Fine turno** o **Prossimo turno**.

Se i danni che avanzano dopo la caduta a 0 PF raggiungono i PF massimi,
la morte è immediata. A 0 PF ogni nuovo danno interrompe la stabilità
e comporta un fallimento, due per un critico. Un singolo danno pari
o superiore ai PF massimi è fatale. Le difese si applicano prima del
conteggio. I PF temporanei non risvegliano il personaggio e, a 0 PF,
non impediscono i fallimenti per i danni subiti.

### Come aiutare un compagno

Seleziona la sua pedina durante il tuo turno. Il riquadro **Soccorso**
compare sotto la griglia quando sei entro 1,5 m e hai opzioni disponibili.

| Intervento | Costo | Risultato |
| --- | --- | --- |
| Medicina | Azione Aiutare | Una prova di Saggezza (Medicina) con CD 10 stabilizza il morente se riesce. Anche un tentativo fallito spende l’azione. |
| Kit da guaritore | Azione e una carica | Stabilizza senza prova. Ogni kit ha dieci cariche. |
| Pozione di guarigione | Azione bonus e una pozione | Ripristina 2d4 + 2 PF. |
| Imposizione delle mani | Azione bonus | Seleziona quanti punti spendere dalla riserva. |

Lo zaino e le risorse sono quelli di chi presta soccorso. I PF cambiano
sul bersaglio. Puoi usare **Salvare i morenti** da **Incantesimi e tecniche**
per stabilizzare a distanza. La gittata iniziale è 4,5 m e raddoppia ai
livelli 5, 11 e 17. Per **Cura ferite di massa** scegli prima il centro
della sfera e poi fino a sei creature al suo interno.

Recuperare PF cancella successi, fallimenti e stabilità. La pedina resta
prona. Usa **Rialzati** per spendere metà della velocità. Quando una
creatura diventa stabile il tavolo tira 1d4 per le ore di recupero.
Finché lo scontro prosegue conta 600 round per ora e assegna 1 PF
al turno previsto. Se il gruppo fa passare del tempo fuori dallo scontro,
segna il recupero sulla scheda una volta trascorse le ore indicate.

### Controlli del Master

Per un alleato o un mostro importante abilita **Usa i tiri contro morte
anche per questa creatura** nel profilo. Controlla Medicina in **Tiri
salvezza e incantesimi**. Nei vecchi scontri riproponi la scheda prima
dell’avvio per importare Medicina, privilegi e kit aggiornati.

Per applicare esiti risolti a voce seleziona la pedina e usa **Stabilizza
come Master** o assegna direttamente i PF. A 0 PF puoi segnalare un colpo
critico anche per i danni manuali. Le cure ordinarie non riportano in
vita i morti. Per un ritorno in vita già risolto a voce, inserisci i PF
e conferma **Riporta in vita**. Questo comando del Master lascia a voi
la verifica dei requisiti, il consenso e il pagamento dei costi.

## Ritorno in vita e oggetti a terra

### Preparare la scheda

1. Prepara l’incantesimo dal catalogo. Nello zaino crea un oggetto
   personalizzato e scegli **Componente per il ritorno in vita → Diamante**
   oppure **Oli rari**. Indica il valore in MO di **una** unità e la quantità.
   Usa voci separate per gemme di valore diverso. Il nome da solo non basta.
2. Equipaggia armi e oggetti da usare, per esempio una spada e una torcia.
   Proponi la scheda al Master. Per una vecchia proposta, inviala di nuovo
   prima di iniziare. Per una pedina senza scheda, il Master può impostare
   **Oggetti in mano e componenti** nel profilo e aggiungere le magie in
   **Tiri salvezza e incantesimi**.
3. Apri **Oggetti in mano** e controlla destra e sinistra. Prima dell’inizio
   puoi impugnare e riporre senza spendere azioni. Durante lo scontro i
   pulsanti indicano il costo. Se usi il cambio d’arma prima di un colpo,
   impegni l’azione Attacco e conservi il colpo da effettuare.

### Ritrovare l’equipaggiamento

Quando perdi conoscenza, anche con PF positivi, lasci cadere nella tua
casella una copia di ciascun oggetto impugnato. Lo scudo indossato al
braccio resta al suo posto. Le scorte nello zaino restano con te. Il
simbolo ◆ sulla mappa mostra dove cercare. Anche le armi lanciate
compaiono sul terreno, nella casella del bersaglio.

Il risveglio e la resurrezione lasciano gli oggetti a terra. Nel tuo turno
avvicinati entro 1,5 m, libera una mano e in **Oggetti a terra** scegli se
raccogliere l’oggetto in quella mano o rimetterlo nello zaino. Un compagno
può [prenderlo, usarlo o restituirtelo](#raccogliere-e-usare-unarma).
La scheda collegata registra anche il recupero di una singola copia e
le cariche residue di un kit. **Concludi scontro** permette al Master di
spuntare uno per uno gli oggetti recuperati. Gli altri restano fuori dallo
zaino. Recupera gli oggetti prima di rimuovere la pedina dallo scontro.

### Richiamare lo spirito

Il tavolo registra il round e il turno della morte. Per un personaggio
già morto prima dello scontro il Master indica **Modifica → Round dalla
morte**. Nello stesso profilo può segnalare la morte per vecchiaia, le
parti vitali mancanti e se la creatura era un non morto.

Avvicinati al corpo e libera una mano per i componenti. Apri **Incantesimi
e tecniche**, seleziona la magia e lo slot, tocca la pedina e verifica
i materiali in anteprima. Le soglie in tabella sono valori minimi.

| Magia | Livello | Tempo dal decesso | Materiale consumato | PF al ritorno |
|---|---|---|---|---|
| Rinascita | 3° | 1 minuto, 10 round | Un diamante da 300 MO | 1 |
| Rianimare morti | 5° | 10 giorni | Un diamante da 500 MO | 1 |
| Reincarnazione | 5° | 10 giorni, solo umanoidi | Oli rari per 1.000 MO | Massimo nel tavolo |
| Resurrezione | 7° | 100 anni | Un diamante da 1.000 MO | Massimo |
| Resurrezione pura | 9° | 200 anni | Diamanti per 25.000 MO | Massimo |

**Rinascita** usa un’azione. Gli altri quattro incantesimi richiedono
un’ora. Il tavolo usa automaticamente l’azione Magia per 600 turni
consecutivi, controllando concentrazione, contatto, materiali e slot.
Se tutti sono al sicuro e rinunciano ai loro turni, il Master può
confermare **Attendi la fine del lancio** nel turno dell’incantatore.
Passano anche i turni degli altri e scadono gli effetti. Il comando è
bloccato se qualcuno è morente. Interrompere il lancio, anche concludendo
lo scontro, conserva lo slot e i componenti.

Al completamento il tavolo addebita i costi e si ferma. Il giocatore
della pedina o il Master può accettare o rifiutare il ritorno, anche
dopo la riconnessione. Il rifiuto lascia spesi i materiali e lo slot.
La scelta non costa una reazione. Il ritorno azzera i tiri contro morte
e riduce di uno l’esaurimento, se presente.

**Rianimare morti** e **Resurrezione** danno −4 alle prove con d20.
Ogni riposo lungo sulla scheda riduce la penalità di 1. Se la morte risale
ad almeno 365 giorni, **Resurrezione** logora anche l’incantatore fino al
riposo lungo successivo. Il tavolo applica svantaggio alle sue prove con
d20 e blocca altri lanci.

Per **Resurrezione pura** il Master può indicare **Il corpo non esiste più**.
In questo caso tocca la pedina del defunto anche a distanza, pronuncia
il suo nome e scegli una casella libera entro 3 m dall’incantatore.
La pedina si sposta al ritorno. Gli oggetti caduti restano dove si trovano.

Per **Reincarnazione** il tavolo mostra sulla pedina il risultato della
tabella delle specie. Il Master può scegliere un’altra specie. Aggiorna
la specie e i tratti sulla scheda una volta terminata la sincronizzazione.
Il Master gestisce gli effetti non registrati come maledizioni e sintonia.
Per i casi speciali rimane **Riporta in vita**.

## Magia e tecniche sulla mappa

### Lanciare un incantesimo

1. In **Incantesimi e tecniche** scegli un trucchetto o una magia preparata.
   Il menu raggruppa le opzioni per momento di utilizzo. Seleziona lo slot
   o la risorsa. L’anteprima tiene conto del livello scelto dove previsto
   dal profilo. Gli slot esauriti sono esclusi. Puoi spendere un solo slot
   nel turno. L’azione aggiuntiva di Azione impetuosa non permette di
   lanciare una seconda magia con tempo di lancio di un’azione.
2. Per **Palla di fuoco** tocca il centro. Per un cono o una linea indica
   la direzione dall’incantatore. Le aree seguono i centri delle caselle
   e si fermano davanti a muri e porte chiuse. L’anteprima indica anche
   gli alleati coinvolti. Basta una casella di una pedina grande nell’area
   per includerla una volta. Con più proiettili, tocca le pedine nell’ordine
   desiderato. Quelli non assegnati vanno all’ultima pedina scelta.
3. Premi **Lancia incantesimo**. Il browser del Master ricontrolla turno,
   costo, gittata, ostacoli e bersagli. Per i danni ad area tira una volta
   e risolve un tiro salvezza per ciascuna creatura. Il riepilogo indica
   il totale, la CD, l’esito e le variazioni di PF. Annullare la selezione
   prima di confermare non consuma risorse.
4. Le zone tratteggiate restano sulla mappa. **Intralciare** crea terreno
   difficile e permette a chi è trattenuto di provare a liberarsi usando
   un’azione e Atletica. Le spine infliggono danni anche lungo una spinta.
   Con **Rialzati** spendi metà della velocità della pedina per uscire
   dalla condizione Prono. Se sei spaventato, il percorso evita i passi
   che ti avvicinerebbero alla fonte della paura.
5. Se subisci danni in concentrazione, il tavolo effettua il tiro
   salvezza su Costituzione. Se fallisci, scendi a zero PF, diventi
   incapacitato, lanci una nuova magia a concentrazione o scegli **Termina
   concentrazione**, vengono rimossi gli effetti e le aree mantenuti.
   Il lancio, la perdita di concentrazione e l’annullamento del Master
   si riflettono anche sulla scheda collegata.

### Dopo un attacco

Le otto maestrie dipendono dalle armi e dalle scelte della scheda.
Ad esempio **Colpo di striscio** richiede un colpo mancato.
**Rovesciamento** usa la CD dell’arma e un tiro salvezza su Costituzione.
**Spinta** si ferma prima di una casella occupata o bloccata.
**Doppio fendente** richiede un altro bersaglio adiacente al primo.
**Graffio** controlla la disponibilità di una seconda arma leggera.

Per il Maestro di Battaglia serve un pacchetto attivo con le manovre
apprese. Il menu propone quelle compatibili con l’ultimo attacco e
con i dadi rimasti. Scegli **Applica tecnica** prima di attaccare di
nuovo. La manovra usa la risorsa della scheda e può richiedere un
bersaglio aggiuntivo. Se il personaggio ha sbloccato il d8 gratuito,
puoi sceglierlo una volta per turno anche a risorse esaurite. Quando
compatibili, una manovra e una maestria possono applicarsi allo stesso
attacco. Il Master può annullarle separatamente.

### Configurazione e limiti

In **Modifica → Tiri salvezza e incantesimi** controlla i modificatori,
Atletica, Medicina e la casella **Umanoide**. Puoi aggiungere magie dal catalogo
anche a mostri e alleati. Le magie aggiunte a mano sono inizialmente a
volontà. Disattiva l’opzione per usare gli slot di una scheda collegata.
Con **Personalizza la risoluzione** imposti bersagli o forma, formula
dei dadi, attacco, tiro salvezza, eventuali danni dimezzati, cura,
condizione e ripetizione del tiro a fine turno. La modifica vale per
il profilo che stai modificando.

Il tavolo include 63 [profili predefiniti](../src/lib/spellProfiles.js),
alcuni con effetti aggiuntivi affidati al Master. Per le altre magie
compatibili con il turno, l’app gestisce il costo, il bersaglio base e
la concentrazione. Il Master può personalizzarle o risolvere a voce gli
effetti indicati. Il Master verifica gli altri componenti, sensi speciali, scelte
narrative e azioni delegate a un’altra pedina.

Il Master può rimuovere un effetto o una zona con **×**, correggere PF
e posizione oppure usare **Annulla** per ripristinare insieme bersagli,
risorse e stato della mappa.

## Reazioni e difese

### Quando il turno si interrompe

La pedina cerchiata in verde acqua può reagire. Le altre attendono.
Solo il proprietario e il Master vedono le opzioni e possono scegliere.
Il Master controlla anche mostri e alleati. In caso di disconnessione può
decidere per quella pedina o attendere il rientro del giocatore.
**Passa senza reagire** lascia disponibile la reazione. Una reazione
spesa si recupera all’inizio del turno della pedina, anche se il round
è già cambiato. Ogni risposta è salvata nello scontro. **Annulla** riapre
la scelta precedente e ripristina le quantità sulle schede collegate.

- **Attacco di opportunità**. Il tavolo verifica ogni passo, le portate
  delle armi in mischia, la taglia e la linea di vista. La casella
  tratteggiata indica il passo sospeso. Se più avversari possono reagire,
  il tavolo li interpella in ordine di iniziativa. Chi accetta attacca
  prima dell’uscita dalla portata. Se la pedina può ancora muoversi,
  completa il percorso pagando il terreno effettivamente attraversato.
- **Disimpegno**. Consuma un’azione o, per i profili abilitati, un’azione
  bonus. Le spinte, il teletrasporto e le correzioni del Master evitano le
  opportunità. **Sentinella** può intervenire anche sul Disimpegno vicino
  e quando un nemico vicino colpisce un’altra pedina con un’arma. Se
  colpisce con l’opportunità, blocca il movimento per il resto del turno.
- **Difesa e contrattacco**. In base al profilo compaiono Scudo,
  Schivata prodigiosa, Devia attacchi, Parata, Replica e Intimorire
  infernale. Scudo protegge anche dal colpo che ha aperto la scelta e da
  Dardo incantato. Il turno e gli attacchi del personaggio attivo
  rimangono separati dalle reazioni degli altri.
- **Controincantesimo**. Un avversario visibile che lancia una magia
  con componenti entro 18 m può provocare la reazione. Il tavolo risolve
  il tiro salvezza su Costituzione dell’incantatore. Se fallisce, perde
  l’azione usata per lanciare la magia e conserva lo slot. Si può
  interrompere anche una magia lanciata come reazione.
- **Chiedi reazione**. Il Master seleziona la pedina e apre la scelta per
  eventi decisi a voce. Per esempio, può far registrare Caduta morbida
  o un’azione preparata. L’app spende la reazione e le eventuali risorse
  selezionate. Il Master risolve l’effetto speciale. Anche il rinvio
  dei danni dopo Devia attacchi richiede il Master.

### Danni e condizioni

In **Modifica → Resistenze, vulnerabilità e immunità** il Master sceglie
le difese per ciascuno dei 13 tipi di danno e le immunità alle 14
condizioni del catalogo. I profili di scheletro e zombi includono le loro
difese contro il veleno. Le schede trasferiscono anche le resistenze di
nani, dragonidi e tiefling secondo le scelte di discendenza.
Le condizioni iniziali vengono copiate nello scontro. Come gli effetti
temporanei, le modifiche a queste condizioni restano sulla mappa.

Per un attacco impostato a mano verifica **Tipo di danno** e **Attacco
in mischia**. Puoi scegliere il tipo anche per le magie personalizzate
e per i danni assegnati dal Master. **Senza tipo** permette una correzione
diretta. L’app applica le riduzioni prima della resistenza, che dimezza
arrotondando per difetto, e poi la vulnerabilità, che raddoppia. Le
resistenze uguali valgono una sola volta. L’immunità azzera il danno
del relativo tipo. Le immunità alle condizioni si applicano separatamente.
Un colpo misto come Colpo infuocato risolve ogni tipo prima di scalare
i PF temporanei e poi i PF attuali e di verificare la concentrazione.

Il trucchetto **Resistenza** riduce il tipo scelto di 1d4 una volta per
turno. **Protezione dall’energia**, **Protezione dai veleni** e **Pelle
di pietra** conferiscono le rispettive resistenze temporanee. Attivare
**Ira** in **Risorse e zaino** conferisce le resistenze fisiche e termina
la concentrazione. Puoi prolungarla attaccando un nemico o usando
**Prolunga ira**. Il Master gestisce le eccezioni legate a oggetti,
fonti di danno particolari, privilegi non riconosciuti e sensi speciali.
Per profili salvati prima di questo aggiornamento verifica i tipi di danno
e le difese o proponi di nuovo la scheda prima di iniziare lo scontro.

## Interruzioni

Il server tiene i tavoli in memoria. Se cade la connessione del Master,
i giocatori vanno in pausa e il server attende 90 secondi prima di chiudere
la stanza. Il browser tenta di riconnettersi. Dopo un ricaricamento riapri
**Master → Scontri → Riprendi** nella stessa scheda del browser. Se richiesto,
usa **Verifica rete** e reinserisci la password. Le azioni senza conferma non
vengono ripetute automaticamente. Verifica prima lo stato aggiornato.

Anche gli avventurieri possono ricaricare la pagina. Se hai incollato il
link nell’app, il browser lo conserva nella voce corrente della cronologia
per rientrare dallo stesso indirizzo. **Esci** rimuove l’invito dalla voce
corrente e ti riporta alla scheda o alla Home.

Dopo un riavvio del server o una pausa lunga, riprendi lo scontro salvato
nel browser del Master e controlla i link in **Condividi**. Chi vede un
invito scaduto può riaprire il link attivo dopo la riconnessione del Master.
