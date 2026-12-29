# Klusbord nieuwe woning

Een klusbord in Trello-stijl voor de verbouwing van de nieuwe woning (sleutels 1 april 2027, eigen huis weg 1 juni 2027).

- **Bord**: kolommen Te doen, Bezig, Wacht op levering of vakman, Klaar. Sleep kaarten tussen en binnen de kolommen.
- **Tijdlijn**: 29 maart tot 6 juni 2027, met lijnen bij de sleuteloverdracht en 1 juni. Sleep een balk om een klus te verschuiven, of het rechteruiteinde om de duur te veranderen.
- Klussen toevoegen, bewerken en verwijderen, met ruimte, fase (vóór of na de verhuizing), budget, start, eind en notities.
- Filteren op fase en ruimte, zoeken, en ongedaan maken (Ctrl+Z).

Geen build-stap: gewone HTML, CSS en JavaScript.

| Bestand | Inhoud |
| --- | --- |
| `index.html` | De pagina |
| `style.css` | Opmaak |
| `app.js` | Alle logica: bord, tijdlijn, slepen, bewerken en opslag |
| `seed.js` | Startlijst met klussen, alleen gebruikt als het bord lokaal draait en nog leeg is |

## Lokaal draaien

Open `index.html` via een simpele webserver, bijvoorbeeld:

```
python3 -m http.server 8000
```

en ga naar http://localhost:8000. Lokaal worden de gegevens in de browser bewaard (localStorage), dus alleen op dat apparaat.

## Hosten met GitHub Pages

Settings > Pages > Deploy from a branch, kies de branch en de map `/ (root)`. Elke push werkt de site daarna bij.

Deze repository en de site zijn openbaar. Zet dus geen adres, documenten of andere persoonlijke gegevens in de code of in `seed.js`. Wat je op het bord invult, blijft in je eigen browser.

## Samenwerken met meerdere mensen

Code op GitHub zetten (en bijvoorbeeld hosten met GitHub Pages) deelt alleen de **code**. Ieder die het bord opent krijgt dan zijn eigen lokale kopie van de klussen. Om samen in hetzelfde bord te werken is een gedeelde database nodig.

Bovenin `app.js` staat de opslag als een los stukje (`localStore` en `dbStore`) met drie functies: `start`, `save` en `remove`. Een gedeelde variant, bijvoorbeeld met Supabase (tabel `cards` met dezelfde velden, plus realtime voor live updates), past daar direct naast. Inloggen of een gedeelde sleutel is dan ook nodig, zodat niet iedereen met de link kan schrijven.

Velden van een kaart: `id`, `title`, `room`, `phase` (`voor` of `na`), `status` (`todo`, `doing`, `wait`, `done`), `start`, `end` (JJJJ-MM-DD), `budget` (euro), `notes`, `order`.
