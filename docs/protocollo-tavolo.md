# Protocollo del tavolo WebSocket

Il [server Node](../scripts/table.mjs) inoltra messaggi JSON di testo su `/tavolo`.
Il browser del Master conserva lo scontro, applica le regole e tira i dadi.
Il server tiene in memoria stanze, inviti, presenze e l’ultimo stato pubblicato.
Il riavvio del processo elimina le stanze. Per configurare origini e trasporto
vedi [Giocare in rete](tavolo.md).

## Connessione e inviti

1. Il server accetta la richiesta di aggiornamento di protocollo sul percorso esatto
   se l’origine è in `TABLE_ORIGINS`, oppure coincide con protocollo e host del server
   quando la lista è vuota. Il primo messaggio deve arrivare entro 8 secondi.
2. Il Master invia `{op: "host", key, password}`. La password serve solo se configurata.
   Il server risponde con `{op: "ready", addresses}`. Gli indirizzi LAN sono disponibili
   per il Master collegato localmente via HTTP.
3. Il Master pubblica `{op: "sync", version, view, grid, seats}`. La versione è la
   revisione dello scontro salvato. Ogni posto ha `{id, token, profile}`.
   La griglia serve alla prima pubblicazione. Negli aggiornamenti che la omettono
   il server conserva quella precedente.
4. L’invito contiene `#tavolo=<token>`. Il giocatore invia `{op: "join", key: token}`.
   Chiave della stanza e token individuale sono distinti, entrambi di 48 caratteri
   esadecimali minuscoli. Ogni stanza ammette un Master e una connessione per posto.
5. Il Master riceve `{op: "presence", ids}` con gli ID connessi. Il giocatore riceve
   `{op: "state", version, id, state, profile, grid}`. Il primo stato include la griglia.
   Le pubblicazioni successive la inviano solo se il Master la include in `sync`.

[tableView e seatView](../src/lib/liveTable.js) definiscono la parte comune e quella
individuale. La prima include turno, posizioni, effetti e disponibilità delle pedine
(`hp` vale 0 o 1). La seconda contiene PF effettivi, CA, equipaggiamento e opzioni
del destinatario. Il server distribuisce a ciascuno il solo profilo del proprio posto.
Gli identificatori delle schede locali restano nelle associazioni sul dispositivo.

## Azioni e revisioni

Il client invia `action` con la versione che sta visualizzando. Per esempio, un movimento
verso la casella 14 genera questi due messaggi, nell’ordine giocatore → server e server → Master.

```json
{"op":"action","kind":"move","version":"v2","cell":14}
```

```json
{"op":"command","kind":"move","version":"v2","id":"hero","cell":14}
```

Il server ricava `id` dal posto, controlla il turno e inoltra solo i campi previsti
dal [tipo TableCommand](../src/lib/models.ts). Il Master ricontrolla la versione,
valida il comando nel contesto dello scontro e calcola costi, esito e danni.

| `kind` | Campi dell’azione |
| --- | --- |
| `offer` | `profile` prima del primo round, con approvazione del Master |
| `move`, `attack` | Rispettivamente `cell` oppure `target` e indice `attack` |
| `grip` | `operation`, eventuali `side`, `slot`, `object`. Per `give` servono `target` e `amount` positivo |
| `use`, `aid` | `index`, `amount` e, per il soccorso, `target` |
| `cast` | `index`, `payment`, `cells` con al massimo 32 indici ed eventuale `damageType` |
| `technique` | `move` ed eventuali `free`, `self`, `attack`, `cell` |
| `escape`, `disengage` | Rispettivamente `index` e `bonus` |
| `react` | `index` dell’opzione, oppure −1 per rinunciare |
| `next`, `stand`, `releaseFocus`, `extendRage` | Nessun campo aggiuntivo |

Durante un’interruzione è ammesso solo `react` dal posto designato. A scontro finito
il server respinge le azioni. Prima del primo round sono ammesse anche operazioni
sull’equipaggiamento. Durante il turno ordinario agisce la pedina attiva.

Il server ammette un solo comando in attesa per stanza. Dopo il salvataggio,
[la sessione](../src/lib/encounterSession.ts) pubblica la nuova revisione tramite
`sync`. Se il comando fallisce, il Master invia `{op: "reject", id}` e il server
notifica `{op: "rejected"}` al posto. Un’azione obsoleta o concorrente riceve
direttamente `rejected`. Il [client](../src/stores/liveTable.js) evita di ripetere
automaticamente comandi senza conferma.

## Disconnessioni e limiti

Quando il Master si disconnette, i giocatori ricevono `paused`. Per 90 secondi
il Master può rientrare con la stessa chiave. Dopo `ready` serve un nuovo `sync`
prima di accettare azioni. Alla scadenza, con `stop` o alla revoca di un invito,
il server chiude i posti interessati. Il client ritenta le disconnessioni temporanee
dopo una prima connessione riuscita, con attesa da 750 ms a 6 s.

| Codice di chiusura | Significato |
| --- | --- |
| 4001 | Messaggio non valido, handshake scaduto o limite superato |
| 4003 | Invito sconosciuto o revocato |
| 4004 | Password errata |
| 4005 | Posto, Master o capacità delle stanze già occupati |
| 1009 | Messaggio troppo grande |

Il server limita le connessioni a 256, le stanze a 64, i posti per stanza a 128
e i messaggi a 35 al secondo per socket. Il limite generale è 2 MiB per messaggio,
ridotto a 96 KiB prima dell’identificazione e per le comunicazioni del giocatore.

Le [prove di protocollo](../e2e/protocol.test.mjs) coprono identità, revisioni,
riservatezza dei profili e riconnessione. Le [prove del tavolo](../e2e/table.test.mjs)
esercitano anche i browser su HTTP/WS e HTTPS/WSS.
