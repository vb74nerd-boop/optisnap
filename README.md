# OptiSnap

Gestore di metadati per foto e video: analisi contestuale (URL di riferimento + ruolo immagine), dettatura vocale con miglioramento AI, profili a cascata per 7 canali (Facebook, Instagram, LinkedIn, X, Google Business, Google Maps, Sito), filigrana invisibile, registro con hash SHA-256 e firma, export con i metadati incorporati nel file (XMP per JPG/PNG, atomi contenitore + XMP per MP4/MOV), schermata Ispeziona con riscrittura e backup automatico, punteggio di salute 0-100 e manifest CSV.

Tutto lato client: le foto e i video restano sul dispositivo (IndexedDB + localStorage).

## Novità — fix Ispeziona (2 dicembre 2026)

La pagina **Ispeziona** ora legge anche **EXIF, IPTC-IIM, testi PNG e XMP nei file WebP**, oltre all'XMP incorporato da OptiSnap. Una foto originale di fotocamera — che non ha XMP — mostra ora i suoi metadati (autore, copyright, parole chiave, fotocamera, data di scatto, coordinate GPS) e ogni campo è modificabile. Il pulsante **Salva** riscrive i metadati nel file dopo aver scaricato automaticamente una copia di sicurezza dell'originale. Se un file non contiene alcun metadato riconosciuto, la scheda lo segnala esplicitamente e permette di compilarlo e salvarlo.

## Deploy su Vercel

1. Vercel → **Add New Project → Import** di questa repository: il framework viene rilevato automaticamente, nessuna variabile d'ambiente richiesta.
2. In alternativa, dalla cartella del pacchetto aggiornato: `npm install && npx vercel --prod`.

## Sviluppo locale

```bash
npm install
npm run dev
```

Apri http://localhost:3000.

## Privacy

I file non lasciano mai il dispositivo: nessun server, nessun analytics. L'endpoint `/api/generate` genera solo testo e funziona anche senza credenziali (fallback euristico offline).
