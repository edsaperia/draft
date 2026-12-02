# Demo preset: Top 20s of All Time

The content for docs.vote's second demo document, `/d/demo2` (`design/DEMO.md` §10), which is reset to this state from the demo panel. It has no bots: the cast below are quiet members who wrote the history and never act again, and the room's phones do everything else. Ed's brief (2026-12-02): *Top 20 films of all time, Top 20 books of all time, Top 20 videogames of all time, Top 20 songs of all time. Make reasonable but questionable choices; use things everyone will recognise but few people would pick.*

Parts: 1 the document text · 2 open proposals · 3 decided changes · 4 insertions · 5 the cast · 6 rule settings.

**How the server reads this file** is `design/DEMO.md` §3, the same contract as the PizzaCon preset; `npm run demo-check` checks both. Only what sits between a `<!-- @… -->` marker and the `<!-- @end -->` after it is read.

---

## 1. The document text

**Title (🪶):**

<!-- @title -->
Top 20s of All Time
<!-- @end -->

**Text (📝)**, exactly as it should stand at reset — one line per block:

<!-- @text -->
The definitive top 20 films, books, videogames and songs of all time, best first, settled once and for all by everybody here.
## Top 20 films of all time
1. Paddington 2 (2017)
2. Speed (1994)
3. Mamma Mia! (2008)
4. Shrek 2 (2004)
5. Home Alone (1990)
6. Titanic (1997)
7. The Mummy (1999)
8. Ghostbusters (1984)
9. Top Gun (1986)
10. Legally Blonde (2001)
11. Babe (1995)
12. Independence Day (1996)
13. The Devil Wears Prada (2006)
14. Jumanji (1995)
15. Notting Hill (1999)
16. Point Break (1991)
17. Mrs. Doubtfire (1993)
18. Hot Fuzz (2007)
19. Twister (1996)
20. The Shawshank Redemption (1994)
## Top 20 books of all time
1. The Very Hungry Caterpillar — Eric Carle (1969)
2. The Da Vinci Code — Dan Brown (2003)
3. Jurassic Park — Michael Crichton (1990)
4. The Hitchhiker's Guide to the Galaxy — Douglas Adams (1979)
5. Charlie and the Chocolate Factory — Roald Dahl (1964)
6. Bridget Jones's Diary — Helen Fielding (1996)
7. The Hunger Games — Suzanne Collins (2008)
8. Twilight — Stephenie Meyer (2005)
9. The Secret Garden — Frances Hodgson Burnett (1911)
10. Treasure Island — Robert Louis Stevenson (1883)
11. Matilda — Roald Dahl (1988)
12. Dracula — Bram Stoker (1897)
13. The Curious Incident of the Dog in the Night-Time — Mark Haddon (2003)
14. The Lion, the Witch and the Wardrobe — C. S. Lewis (1950)
15. Gone Girl — Gillian Flynn (2012)
16. The Cat in the Hat — Dr. Seuss (1957)
17. Life of Pi — Yann Martel (2001)
18. The Martian — Andy Weir (2011)
19. Frankenstein — Mary Shelley (1818)
20. War and Peace — Leo Tolstoy (1869)
## Top 20 videogames of all time
1. Wii Sports (2006)
2. Pac-Man (1980)
3. Angry Birds (2009)
4. Mario Kart 8 (2014)
5. Minesweeper (1990)
6. Crash Bandicoot (1996)
7. The Sims (2000)
8. Candy Crush Saga (2012)
9. Sonic the Hedgehog (1991)
10. Guitar Hero (2005)
11. Pokémon Red and Blue (1996)
12. Grand Theft Auto: Vice City (2002)
13. Snake (1997)
14. Animal Crossing: New Horizons (2020)
15. Space Invaders (1978)
16. Just Dance (2009)
17. Frogger (1981)
18. Among Us (2018)
19. Doom (1993)
20. Tetris (1984)
## Top 20 songs of all time
1. Mr. Brightside — The Killers (2003)
2. Africa — Toto (1982)
3. Dancing Queen — ABBA (1976)
4. Never Gonna Give You Up — Rick Astley (1987)
5. Macarena — Los del Río (1993)
6. Wonderwall — Oasis (1995)
7. Livin' on a Prayer — Bon Jovi (1986)
8. ...Baby One More Time — Britney Spears (1998)
9. Sweet Caroline — Neil Diamond (1969)
10. Gangnam Style — PSY (2012)
11. I Will Survive — Gloria Gaynor (1978)
12. Wannabe — Spice Girls (1996)
13. Don't Stop Me Now — Queen (1979)
14. Uptown Funk — Mark Ronson featuring Bruno Mars (2014)
15. Y.M.C.A. — Village People (1978)
16. Barbie Girl — Aqua (1997)
17. Total Eclipse of the Heart — Bonnie Tyler (1983)
18. Happy — Pharrell Williams (2013)
19. Mambo No. 5 — Lou Bega (1999)
20. Bohemian Rhapsody — Queen (1975)
<!-- @end -->

---

## 2. Open proposals

<!-- @proposals -->
### Films, number 1 (2 rivals, contested)

**F1**
Replaces: `1. Paddington 2 (2017)`
With: `1. Paddington (2014)`
Reason: *The sequel is lovely, but the first one did the hard work. Number one should be the original.*
Proposer: Priya
State: contested

**F2**
Replaces: `1. Paddington 2 (2017)`
With: `1. The Godfather (1972)`
Reason: *Can we be serious for one line? This is the all-time list.*
Proposer: Tom
State: contested

> Contest: the room will split between the bear and the Corleones, and the current text is a real third option.

### Films, number 20 (leaning)

**F3**
Replaces: `20. The Shawshank Redemption (1994)`
With: `20. Sharknado (2013)`
Reason: *Everybody has already seen Shawshank on every other list. Be brave.*
Proposer: Jules
State: leaning

### Books, number 2 (contested)

**B1**
Replaces: `2. The Da Vinci Code — Dan Brown (2003)`
With: `2. Pride and Prejudice — Jane Austen (1813)`
Reason: *A list of the best books of all time with Dan Brown at number two is going to get us laughed at.*
Proposer: Ana
State: contested

### Videogames, number 5 (fresh)

**V1**
Replaces: `5. Minesweeper (1990)`
With: `5. Solitaire (1990)`
Reason: *Minesweeper was the stressful one. Solitaire is the one everybody actually played at work.*
Proposer: Sam
State: fresh

### Songs, top and bottom swapped (fresh)

**S1**
Place 1 replaces: `1. Mr. Brightside — The Killers (2003)`
With: `1. Bohemian Rhapsody — Queen (1975)`
Place 2 replaces: `20. Bohemian Rhapsody — Queen (1975)`
With: `20. Mr. Brightside — The Killers (2003)`
Reason: *Swap them. Bohemian Rhapsody at twenty is a crime.*
Proposer: Tom
State: fresh
<!-- @end -->

---

## 3. Decided changes

<!-- @decided -->
**Decided 1** — videogames, number 4
As it was: `4. Mario Kart 64 (1996)`
Adopted: `4. Mario Kart 8 (2014)`
Reason: *Nobody has played the N64 one in years. The list should have the Mario Kart people actually play.*
Proposer: Sam

**Decided 2** — songs, number 18
As it was: `18. Gangnam Style — PSY (2013)`
Adopted: `18. Happy — Pharrell Williams (2013)`
Reason: *Gangnam Style is already on the list at ten, and the year was wrong.*
Proposer: Jules
Losing rival: `18. Despacito — Luis Fonsi featuring Daddy Yankee (2017)`
Rival reason: *If we are having one more dance song, have the biggest one.*
Rival proposer: Ana
<!-- @end -->

---

## 4. Insertions

<!-- @insertions -->
**Insertion 1** — a house rule under the introduction
After: `The definitive top 20 films, books, videogames and songs of all time, best first, settled once and for all by everybody here.`
With: `No ties, no honourable mentions, and nothing released this year.`
Reason: *Every list like this collapses into "and also these twelve". Twenty means twenty.*
Proposer: Priya
State: fresh
<!-- @end -->

---

## 5. The cast

Quiet members: they wrote the history above and do nothing more. There are no bots on `/d/demo2`, so the personas are never read; the parser asks for one on every line.

<!-- @cast -->
1. **The Host** (founder) — runs the room from the big screen.
2. 🎬 **Priya** — loves a sequel and defends the original.
3. 🎻 **Tom** — wants the list to be serious, and is outvoted.
4. 🦈 **Jules** — picks the fun option every time.
5. 📚 **Ana** — reads the classics and is embarrassed by the bestsellers.
6. 🕹️ **Sam** — plays the games people actually play.
7. 🎧 **Kai** — votes for whatever is easiest to sing along to.
8. 🍿 **Lou** — has seen every film on the list and most of them twice.
<!-- @end -->

---

## 6. Rule settings

The same rules as `/d/demo` (Ed, 2026-12-02).

<!-- @rules -->
quorum: {"form":"count","n":6}
> 👥 Quorum — a fixed six members, as on `/d/demo`.
rate: {"grant":3,"cap":3,"dripMinutes":2}
> ⏱️ Proposal rate — members start with 3 proposals, up to a maximum of 3, and get another every 2 minutes.
ending: {"endsAtMs":null}
> ⏰ Closing date — never; the document is reset, not closed.
lapse: {"afterMs":null}
> 💤 Lapse — memberships do not lapse. A visitor's seat is the demo's own business: on `/d/demo2` it leaves two minutes after the visitor's page last asked for the view (`design/DEMO.md` §10).
chamber: {"rung":"public"}
> 🌍 Visibility — public, so a stranger can read the document from the link before joining.
authorship: {"rung":"public"}
> 👤 Names — every proposal is signed.
<!-- @end -->
