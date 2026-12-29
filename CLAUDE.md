# IronLog (Rautaloki, PWA)

Salitreenin seurantasovellus. Vastaa käyttäjälle suomeksi ja tiiviisti.

- **Tuotanto:** GitHub Pages, https://jussinippala-cmd.github.io/IronLog/. Push `main`-haaraan julkaisee heti, joten pushaa vain käyttäjän luvalla.
- **Repo on julkinen:** ei salaisuuksia eikä henkilötietoja tiedostoihin tai commiteihin.
- **Android-sovellus** on repossa `rautaloki-app`. Web-tiedostot (`*.js`, `styles.css`, `index.html`, `animations/`) ovat molemmissa samat: tee muutos ensin sovellukseen ja kopioi tänne. Muutoksia ei siirretä repojen välillä kysymättä.

## Rakenne

Vanilla JS, ei riippuvuuksia, ei build-vaihetta, ei taustapalvelinta.

- `index.html`: ohut runko
- `logic.js`: puhtaat laskentafunktiot, testattavissa Nodella
- `sounds.js`: lepohälytyksen äänet
- `data.js`: liikkeet (`LIBRARY`), käännökset (`T`), ohjelmien generointi
- `platform.js`: puhelimen ja selaimen erot; selaimessa puuttuvat lukitusnäyttö, muistutukset ja puhelimen oma lepohälytys
- `extras.js`: yksiköt, omat liikkeet, muistiinpanot, lämmittelyt, treenin muokkaus
- `settings.js`: asetussivu ja ikkunat
- `app.js`: tila (`A`), näkymät, `render()`, tallennusavaimet (`SK`)
- `animations/`: liikevideot (tehdään `rautaloki-app`-repon työkaluilla)
- `sw.js`: offline-välimuisti; videot omassa välimuistissaan, kasvata `VIDEO_CACHE`, kun video muuttuu

## Komennot

```sh
node --test tests/*.test.mjs       # aja tiedostot, ei tests/-kansiota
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
