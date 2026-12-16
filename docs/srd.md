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
