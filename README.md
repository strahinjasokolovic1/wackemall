<p align="center"><img src="src/assets/naslov.png" alt="whack-a-zomb" width="528" style="image-rendering: pixelated"></p>

**Whack-a-zomb** – pixel art "whack-a-mole" igrica za telefon, u stilu sajta [HZS 2026](https://github.com/strahinjasokolovic1/hzs-2026).

## Kako se igra

Klasičan whack-a-mole, samo sa sluzavim zombijima:

- Na ekranu je 9 bara zelene sluzi (3 x 3, slajmovi bez glave) na sluzavoj platformi, iz kojih izlaze zombiji.
- **Sat otkucava 30 sekundi** (epruveta sa sluzi gore se prazni).
- Tapni zombija dok je napolju: rasprsne se (splash) i dobijaš **+1 poen** i malo **vremena na satu**
  (+0,2 s po pogotku; sat ne može preko 30 sekundi).
- Zombi koji izađe i vrati se u baru a da ga nisi udario **oduzima 0,5 s** sa sata.
- Kako igra odmiče, zombiji su sve brži i izlazi ih **sve više odjednom** (po dvojica odmah od starta, do 4).
- Igra traje dok **vreme ne istekne**. Poslednje 3 sekunde sat treperi i otkucava.
- Rekord važi samo dok je igra otvorena (ne čuva se nigde). Ikonica zvučnika gore levo uključuje/isključuje zvuk.

## Dizajn

- Sve je pixel art: igra se crta na malom platnu (176 px širine na telefonu, do 440 px na računaru) koje se uvećava bez zamućenja.
- Paleta, pozadina (pločica `pozadina-sara.png`) i zeleni "sluzavi" naslovi su preuzeti sa HZS 2026 sajta.
- Kad vreme istekne, poeni se ispisuju na grobu iz sekcije Pravilnik sa HZS 2026 sajta (`src/assets/spomenik.png`).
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
