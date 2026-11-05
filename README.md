# whack-a-zomb

**Whack-a-zomb** – pixel art "whack-a-mole" igrica za telefon, u stilu sajta [HZS 2026](https://github.com/strahinjasokolovic1/hzs-2026).

## Kako se igra

Klasičan whack-a-mole, samo sa sluzavim zombijima:

- Na ekranu je 6 bara zelene sluzi (slajmovi bez glave), iz kojih izlaze zombiji.
- **Sat otkucava 1 minut** (epruveta sa sluzi gore se prazni).
- Tapni zombija dok je napolju: rasprsne se (splash) i dobijaš **+1 poen** i malo **vremena na satu**
  (+0,5 s na početku, kasnije +0,3 s pa +0,2 s; sat ne može preko 1 minuta).
- Zombi koji pobegne nazad u baru ne donosi ništa, a vreme teče dalje.
- Kako igra odmiče, zombiji su sve brži i izlazi ih **sve više odjednom** (do 4, po dvojica već posle nekoliko sekundi).
- Igra traje dok **vreme ne istekne**. Poslednjih 10 sekundi sat treperi i otkucava.
- Rekord važi samo dok je igra otvorena (ne čuva se nigde). Ikonica zvučnika gore levo uključuje/isključuje zvuk.

## Dizajn

- Sve je pixel art: igra se crta na malom platnu (128 px širine na telefonu, do 320 px na računaru, gde je raspored 3 x 2 bare) koje se uvećava bez zamućenja.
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
