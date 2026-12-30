# Klusbord nieuwe woning

Een klusbord in Trello-stijl voor de verbouwing van de nieuwe woning (sleutels 1 april 2027, eigen huis weg 1 juni 2027).

- **Bord**: kolommen Te doen, Gepland, Bezig, Wacht op levering of vakman, Klaar. Sleep kaarten tussen en binnen de kolommen.
- **Tijdlijn**: 29 maart tot 6 juni 2027, met lijnen bij de sleuteloverdracht en 1 juni. Sleep een balk om een klus te verschuiven, of het rechteruiteinde om de duur te veranderen.
- Klussen toevoegen, bewerken en verwijderen, met ruimte, fase (vóór of na de verhuizing), budget, start, eind en notities.
- Subtaken met voortgang, af te vinken op de kaart. Notities lees je via het icoon op de kaart. Video's van YouTube en Vimeo speel je af binnen het bord.
- **Benodigdheden**: alle materialen van de klussen plus losse spullen, per winkel, af te vinken als je ze in huis hebt. Losse spullen staan als rijen `item:<id>` in `klusbord_settings`.
- **Foto's** per klus (voor, tijdens, na), verkleind en besloten opgeslagen in Supabase Storage.
- **Logboek**: wie wat wanneer heeft aangepast, bijgehouden door de database zelf.
- **Links** naar winkels en websites, direct te openen vanaf de kaart.
- **Voor wie**: koppel een klus aan een of meer personen. Met "Voor mij" zie je alleen wat er van jou gevraagd wordt.
- Filteren op fase en ruimte, zoeken, en ongedaan maken (Ctrl+Z).

Geen build-stap: gewone HTML, CSS en JavaScript.

| Bestand | Inhoud |
| --- | --- |
| `index.html` | De pagina |
| `style.css` | Opmaak |
| `app.js` | Alle logica: bord, tijdlijn, slepen, bewerken en opslag |
| `config.js` | Adres en publishable key van Supabase |
| `supabase/schema.sql` | Tabellen en beveiliging |
| `supabase/update-2-logboek-fotos.sql` | Uitbreiding: logboek en foto's (na schema.sql uitvoeren) |
| `supabase/update-3-personen.sql` | Uitbreiding: namen van leden, om klussen aan te koppelen |
| `vendor/supabase.js` | supabase-js 2.121.0 |

## Lokaal draaien

```
python3 -m http.server 8000
```

en ga naar http://localhost:8000. Zonder `config.js` bewaart het bord alles alleen in je eigen browser.

## Hosten met GitHub Pages

Settings > Pages > Deploy from a branch, kies de branch en de map `/ (root)`. Elke push werkt de site daarna bij.

Deze repository en de site zijn openbaar. Zet dus geen adres, documenten of andere persoonlijke gegevens in de code. De klussen zelf staan in Supabase, achter een inlog.

## Samenwerken

Alle leden zien hetzelfde bord en elkaars wijzigingen. Alleen gebruikers in de tabel `klusbord_members` hebben toegang. Eerste keer: maak in Supabase een gebruiker aan (Authentication > Users) en voer `supabase/schema.sql` uit in de SQL Editor. Onderaan dat bestand staat hoe je iemand toegang geeft of die intrekt.

Zet nooit een secret key of `service_role`-key in deze repository.
