# IronLog (Rautaloki, PWA)

Salitreenin seurantasovellus. Vastaa käyttäjälle suomeksi ja tiiviisti.

- **Tuotanto:** GitHub Pages, https://jussinippala-cmd.github.io/IronLog/. Push `main`-haaraan julkaisee heti, joten pushaa vain käyttäjän luvalla.
- **Repo on julkinen:** ei salaisuuksia eikä henkilötietoja tiedostoihin tai commiteihin.
- **Android-sovellus** on erillinen kopio repossa `rautaloki-app`. Korjauksia ei siirretä repojen välillä kysymättä.

## Rakenne

Vanilla JS, ei riippuvuuksia, ei build-vaihetta, ei taustapalvelinta. README:n maininta yhdestä HTML-tiedostosta on vanhentunut.

- `index.html`: ohut runko
- `logic.js`: puhtaat laskentafunktiot, testattavissa Nodella
- `data.js`: liikkeet (`LIBRARY`), käännökset (`T`), ohjelmien generointi
- `app.js`: tila (`A`), näkymät, `render()`, tallennusavaimet (`SK`)
- `sw.js`: offline-välimuisti

## Komennot

```sh
node --test tests/logic.test.mjs   # aja tiedosto, ei tests/-kansiota
python3 -m http.server 8765        # selaintestaus; file:// ei riitä
```

## Säännöt

- **Käännökset:** jokainen käyttäjälle näkyvä teksti lisätään sekä `T.en`- että `T.fi`-objektiin ja haetaan `t()`-kutsulla. Tämä unohtuu helposti. Liikkeiden englanninkieliset nimet ja ohjeet syntyvät `LIBRARY`:stä.
- **Älä varjosta `t`:tä** paikallisella muuttujalla: se on käännösfunktio.
- **Laskenta** kuuluu `logic.js`:ään, ja uusi funktio saa testin.
- **Polut suhteellisina** (`./styles.css`, ei `/styles.css`): sivusto on alihakemistossa.
- **Kasvata `CACHE_NAME`** (`sw.js`), kun julkaistavat tiedostot muuttuvat. Lisää uudet tiedostot `ASSETS`-listaan.
- **Ei ulkoisia pyyntöjä:** fontit ja kuvakkeet ovat repossa.
- **Käyttäjän syöte HTML:ään** vain `esc()`:n läpi, `onclick`-argumentit `escJsArg()`:n läpi.
- **Treenidata on vain käyttäjän `localStorage`ssa.** Älä muuta avaimia tai tallennusmuotoa ilman siirtoa vanhasta. Varmuuskopion tuonnin on toimittava.
