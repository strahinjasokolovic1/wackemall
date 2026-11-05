# wackemall

**Whack-em-all** – pixel art "whack-a-mole" igrica za telefon, u stilu sajta [HZS 2026](https://github.com/strahinjasokolovic1/hzs-2026).

## Kako se igra

- Na ekranu je 6 bara zelene sluzi (slajmovi bez glave).
- Iz jedne bare izlazi sluzavi zombi. Tapni ga pre nego što se vrati u baru:
  zombi se rasprsne (splash), dobijaš **+1 poen** i odmah izlazi sledeći.
- Ako zombi izađe i vrati se u baru a da ga nisi udario – **kraj igre**.
- Što više poena, zombiji su brži. Rekord se pamti na uređaju.
- Ikonica zvučnika gore levo uključuje/isključuje zvuk.

## Dizajn

- Sve je pixel art: igra se crta na malom platnu (128 px širine) koje se uvećava bez zamućenja.
- Paleta, pozadina (pločica `pozadina-sara.png`) i zeleni "sluzavi" naslovi su preuzeti sa HZS 2026 sajta.
- Zombi, bare, splash i font (sa č, ć, š, ž, đ) se generišu u kodu (`src/sprites.ts`, `src/font.ts`).
- Zvukovi su 8-bit, generisani preko WebAudio (`src/audio.ts`), bez audio fajlova.

## Pokretanje

```bash
npm install
npm run dev      # lokalno, --host da može da se otvori i sa telefona na istoj mreži
npm run build    # produkcijski build u dist/
```

## Objavljivanje

`.github/workflows/deploy.yml` builduje i objavljuje igru na GitHub Pages pri svakom push-u na `main`.
Potrebno je jednom uključiti: **Settings → Pages → Source: GitHub Actions**.
