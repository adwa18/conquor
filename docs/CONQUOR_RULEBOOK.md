# Conquor — Official Game Rulebook & Platform Regulations

*Verified against the live Conquor game engine, settlement service, and server implementation.*

---

## 1. Players, Stakes & Decks

- **Players per Table:** **2 to 4 players**.
- **Available Table Stakes:** `50`, `100`, `200`, or `500` **ETB**.
- **Deck Composition:**
  - **2-Player Match:** **1 standard 52-card deck + 2 Printed Jokers** = **54 cards total**.
  - **3- or 4-Player Match:** **2 standard 52-card decks + 4 Printed Jokers** = **108 cards total**.
- **Lobby Countdown:**
  - Once **2 or more players** are in a room, a **60-second countdown** starts automatically.
  - The match begins immediately when the room reaches **4 players**, when the 60-second countdown ends (with $\ge 2$ players), or when started early by the host.

---

## 2. Deal, Setup & Provable Shuffle

1. **Provable Shuffle:** Before dealing, the server generates a cryptographically random `serverSeed` (`crypto.getRandomValues`), its SHA-256 commitment `serverSeedHash`, `deckSeed`, and `shuffleProof`. At the end of the match, `serverSeed` is revealed in `match_finished` so players can verify the shuffle.
2. **Called Joker Choice & First Player:**
   - **Game 1:** **Seat 0** is prompted for **15 seconds** to choose the `CalledJokerRule` before cards are dealt (defaults to **`SAME`** if no choice is made within 15 seconds). Seat 0 is dealt **14 cards** and acts first directly in the **Action Phase** (melds/wins and/or discards first).
   - **Subsequent Games:** The **previous match winner** is prompted for **15 seconds** after the match ends to choose the `CalledJokerRule` for the next match (defaults to **`SAME`** on timeout). The previous winner is dealt **14 cards** and acts first.
   - Every other player is dealt **13 cards**.
3. **Bottom Card Reveal:**
   - One card is drawn from the bottom of the shuffled draw pile and placed **face-up** as the **Bottom Card**.
   - If a Printed Joker is drawn as the bottom card, it is placed back into the deck and redrawn until a natural card is revealed.
4. **Discard Pile:** Starts **empty** until the first player discards.

### Worked Example — Initial Setup (3 Players, Game 1)
- Deck size: $2 \times 54 = 108$ cards.
- Seat 0 chooses `ONE_UP` within 15 seconds.
- Seat 0 receives **14 cards**; Seat 1 and Seat 2 receive **13 cards** each ($40$ cards dealt).
- 1 natural card (e.g., `7H`) is revealed as the face-up **Bottom Card**, making `8H` the Called Joker.
- Remaining **67 cards** form the face-down **Draw Pile**.
- Seat 0 begins Turn 1 in `ACTION` phase with 14 cards.

---

## 3. Called Joker & Wild Cards

- Every match has two types of **wild cards**:
  1. **Printed Jokers** (`JOKER`).
  2. **Called Joker** — a specific natural card code derived from the revealed **Bottom Card** and the active `CalledJokerRule`.
- **Available Rules:**
  - `SAME`, `ONE_UP`, `TWO_UP`, `ONE_DOWN`, `TWO_DOWN` — uses the **same suit** as the Bottom Card, shifting rank cyclically across `2, 3, ..., 10, J, Q, K, A`.
  - `SAME_OPPOSITE`, `ONE_UP_OPPOSITE`, `TWO_UP_OPPOSITE`, `ONE_DOWN_OPPOSITE`, `TWO_DOWN_OPPOSITE` — shifts rank the same way, but uses the **opposite suit of the same color** ($\heartsuit \leftrightarrow \diamondsuit$, $\spadesuit \leftrightarrow \clubsuit$).

### Worked Example — Called Joker Resolution
- Bottom Card = `KH` (King of Hearts).
  - Rule `SAME` $\rightarrow$ Called Joker is `KH`.
  - Rule `TWO_UP` $\rightarrow$ wraps past `A` to `2` $\rightarrow$ Called Joker is `2H`.
  - Rule `ONE_DOWN_OPPOSITE` $\rightarrow$ one rank below `K` is `Q`, opposite red suit to `H` is `D` $\rightarrow$ Called Joker is `QD`.

---

## 4. Card Point Values & Valid Melds

### Card Point Values (for Opening)
- **Ace (`A`):**
  - **14 points** when used in a **high sequence** (e.g., `Q-K-A`, `J-Q-K-A`).
  - **1 point** when used in a **low sequence** (e.g., `A-2-3`) or in a **set** (e.g., `A-A-A`, `A-A-A-A`).
- **King (`K`):** **13 points**
- **Queen (`Q`):** **12 points**
- **Jack (`J`):** **11 points**
- **Number Cards (`2`–`10`):** **Face value** (2 to 10 points)
- **Wild Cards (Printed Joker & Called Joker):** **0 points** toward the opening requirement.

### Valid Meld Types
1. **Set (Thrice / Quatrice):**
   - **3 cards** (`THRICE`) or **4+ cards** (`QUATRICE`) of the **same rank** (e.g., `7S - 7H - 7D`).
   - Must contain at least **1 natural card** (a set cannot consist entirely of jokers).
2. **Sequence (Run):**
   - **3 or more consecutive cards of the same suit** (e.g., `9C - 10C - JC`).
   - Must contain at least **1 natural card**.
   - **Ace Rule:** Ace can be **low** (`A-2-3`) or **high** (`Q-K-A`). **Wrap-around (`K-A-2`) is strictly illegal.**

### Opening Requirement ($\ge 41$ Points)
- A **closed** player must lay one or more valid melds in a single turn whose total point value is **at least 41 points** to become **open** (unless going out completely on that same turn; see §6).
- Once **open**, the player may:
  - Lay additional standalone valid melds of any point value.
  - **Extend** any existing meld on the table (theirs or an opponent's).
  - **Replace a Joker** on the table: swap a wild card inside an open table meld with the exact natural card it represents, taking the wild card into their hand and continuing their turn.

### Worked Example — Opening Points
- `JS - QS - KS - AS` (high sequence): $11 + 12 + 13 + 14 = \mathbf{50\text{ pts}}$ $\rightarrow$ **Valid opening** ($\ge 41$).
- `KH - KD - KS` ($39$) + `AH - AD - AS` ($1 + 1 + 1 = 3$): $39 + 3 = \mathbf{42\text{ pts}}$ $\rightarrow$ **Valid opening** ($\ge 41$).
- `AS - 2S - 3S` (low sequence): $1 + 2 + 3 = \mathbf{6\text{ pts}}$ $\rightarrow$ Valid meld, **cannot open alone**.
- `KS - KH - JOKER`: $13 + 13 + 0 = \mathbf{26\text{ pts}}$ $\rightarrow$ Valid meld, **cannot open alone**; must be paired with another meld worth at least $15$ pts.
- `KH - AH - 2H`: **Invalid sequence** (`K-A-2` wrap-around is forbidden).

---

## 5. Turn Flow, Draw Sources & Rule 17

Every standard turn has **two sequential 15-second phases**:

### Stage 1: Draw Phase (15 Seconds)
The active player must draw 1 card from one of three sources:
1. **Draw Pile (Deck):** Available to all players. If the draw pile runs empty and the discard pile has $>1$ card, all discard cards except the top card are automatically reshuffled into a new draw pile.
2. **Discard Pile (Top Card):** Available to both **open** and **closed** players.
   - **Rule 17 (Closed-Player Discard Pickup & Auto-Revert):** If a **closed** player takes the top discard card, it is tracked as an unopened pickup and starts a **15-second Rule-17 timer**. The player must open ($\ge 41$ pts) before discarding or before the Rule-17 timer expires.
   - If the closed player **fails to open** within the Rule-17 timer or attempts to discard while still closed, the engine **automatically returns that exact card to the top of the discard pile**, resets the turn phase back to **`DRAW`**, and resets the turn timer so the player can choose another draw source (Deck or Bottom Card).
3. **Bottom Card:**
   - Available **only to closed players** (including players aiming for Dobe).
   - **Open players are NOT eligible** to draw the Bottom Card.
- **Draw Timeout:** If 15 seconds expire without drawing, the server automatically draws 1 card from the Deck and moves to the Action Phase.

### Stage 2: Action Phase (15 Seconds)
After drawing, the player may:
- Lay melds (must total $\ge 41$ pts if staying in play while closed),
- Extend existing table melds (if open),
- Replace a wild joker in a table meld with its represented natural card (if open),
- Declare a Standard Win or Dobe Win,
- **Discard 1 card** to end their turn.
- **Action Timeout & Auto-Forfeit:** If 15 seconds expire without discarding/winning, the engine automatically discards a random non-joker card (or a joker if only jokers remain). **2 consecutive action timeouts** result in an **automatic forfeit**. Completing a turn normally resets the consecutive timeout counter to `0`.

### Worked Example — Rule 17 Auto-Revert
1. Player B is **closed** and picks up `KD` from the top of the Discard Pile.
2. Player B realizes their melds only total **38 points** ($< 41$).
3. Player B either tries to discard a card or lets the 15-second Rule-17 timer expire.
4. The server pushes `KD` **back onto the top of the Discard Pile**, resets Player B's phase to `DRAW`, and gives them a fresh 15-second Draw Phase to draw from the **Deck** or **Bottom Card** instead.

---

## 6. Winning Conditions & Multipliers

To win, a player must leave **exactly 1 card** for their final discard while accounting for all other cards in their hand. Multipliers **never stack** — the maximum multiplier for any match is **$2\times$**.

### 1. Standard / Open Endgame Win (`declareWin`)
- All cards in hand (except the 1 final discard) must be placed into valid new standalone melds and/or legal extensions onto existing table melds (allowing an open player with 1–2 cards remaining to finish by extending table melds).
- **Concealed / Full-Hand Win:** A **closed** player **is allowed** to win in a single turn without meeting 41 points if they lay **all 13 remaining cards** into valid melds and discard their 14th card.
- **Win Types & Multipliers:**
  - `NORMAL` (**$1\times$**): Final discard is a natural non-joker card.
  - `JOKER_FINISH` (**$2\times$**): Final discard is a **Printed Joker**.
  - `CALLED_JOKER_FINISH` (**$2\times$**): Final discard is the **Called Joker**.

### 2. Dobe Win (`declareDobeWin` — **$2\times$ Multiplier**)
- A special 14-card finish (13 cards in hand + 1 final discard) where the **13 cards** form:
  - **5 pairs** (two cards of the same rank; a wild card can pair with a singleton natural card, or two wild cards can pair together) **PLUS**
  - **1 valid 3-card meld (thrice/sequence)**.

### 3. Room Streak Bonus (`STREAK_BONUS` — **$2\times$ Multiplier**)
- If the **same player wins 3 consecutive matches** in the same room with unchanged player composition, their **3rd consecutive win** automatically upgrades to a **$2\times$ multiplier** (even on a normal win), then resets the streak counter to `0`.
- If any player joins or leaves the room between matches, the room streak resets.

### Worked Example — Dobe & Concealed Wins
- **Dobe Hand (14 cards):** `[4S, 4H]`, `[9D, 9C]`, `[JS, JH]`, `[QS, JOKER]`, `[AS, AH]` (5 pairs) + `[7S, 7D, 7C]` (1 thrice) + `3C` (final discard) $\rightarrow$ **Valid Dobe Win ($2\times$)**.
- **Closed Full-Hand Win (14 cards):** `[2S, 2H, 2D]` (6) + `[3S, 3H, 3D]` (9) + `[4C, 4H, 4D, 4S]` (16) + `[5C, 6C, 7C]` (18) = 49 pts, or `[2S, 2H, 2D]`, `[3S, 3H, 3D]`, `[4C, 4H, 4D, 4S]`, `[2C, 3C, 4C]` = **39 pts** ($< 41$) + `9S` final discard $\rightarrow$ **Valid Concealed Win ($1\times$)** because all 13 cards are melded.

---

## 7. Wallet Reserve, Settlement & Forfeit Rules

### 2× Stake Join & Atomic Lock
- To join any table, a player's wallet balance must be at least **$2\times\text{table stake}$**.
- When a match starts, the server atomically locks **$2\times\text{stake}$** from every player:
  - **$1\times\text{stake}$** = Table Pot contribution.
  - **$1\times\text{stake}$** = **Advance Reserve Deposit** (protects against rage-quits and backs $2\times$ wins).
- If any player fails the lock check at match start, all locked funds for that match are immediately rolled back and refunded.

### Self-Funded Payout Formula
All currency values are rounded to 2 decimal places (`Math.round(x * 100) / 100`).

- **On a $1\times$ Win:**
  - $\text{Pot} = \text{Stake} \times N$
  - $\text{House Cut} = 10\% \times \text{Pot}$
  - $\text{Winner Payout} = 90\% \times \text{Pot}$
  - Winner and **all losers (including forfeited players)** lose at most $1\times\text{stake}$ and are refunded their $1\times$ Advance Reserve Deposit after the match concludes.

- **On a $2\times$ Win (Self-Funded):**
  - Each loser loses $2\times\text{stake}$ (both their $1\times$ pot stake and their $1\times$ advance deposit), and the winner puts in $1\times\text{stake}$ (getting their own $1\times$ advance deposit back).
  - $\text{Effective Pot} = (2N - 1) \times \text{Stake}$
  - $\text{House Cut} = 10\% \times \text{Effective Pot}$
  - $\text{Winner Payout} = 90\% \times \text{Effective Pot}$
  - Winner is refunded their $1\times$ Advance Reserve Deposit; losing players' $1\times$ Advance Reserve Deposits are **consumed** (not refunded).

### Worked Examples — Settlement at 100 ETB Stake
- **2 Players (200 ETB locked each):**
  - **$1\times$ Win:** Pot = `200`, House = `20`, Winner Payout = `180` (+ `100` deposit refund; net `+80`), Loser gets `100` deposit refund (net `-100`).
  - **$2\times$ Win:** Effective Pot = $(4-1)\times 100 = 300$, House = `30`, Winner Payout = `270` (+ `100` deposit refund; net `+170`), Loser gets `0` deposit refund (net `-200`).
- **3 Players (200 ETB locked each):**
  - **$1\times$ Win:** Pot = `300`, House = `30`, Winner Payout = `270` (+ `100` deposit refund; net `+170`).
  - **$2\times$ Win:** Effective Pot = $(6-1)\times 100 = 500$, House = `50`, Winner Payout = `450` (+ `100` deposit refund; net `+350`), Losers net `-200` each.
- **4 Players (200 ETB locked each):**
  - **$1\times$ Win:** Pot = `400`, House = `40`, Winner Payout = `360` (+ `100` deposit refund; net `+260`).
  - **$2\times$ Win:** Effective Pot = $(8-1)\times 100 = 700$, House = `70`, Winner Payout = `630` (+ `100` deposit refund; net `+530`), Losers net `-200` each.

### Abandonment, Disconnects & Forfeits
- **Pre-Match (`WAITING` / `COUNTDOWN`):** Leaving before cards are dealt carries no penalty; any locked funds on a cancelled start are refunded.
- **In-Match Forfeit** (voluntary `leave_room` / `FORFEIT`, **2 consecutive action timeouts**, or **15-second disconnect** timeout):
  - The forfeiting player's hand cards are placed at the **bottom of the discard pile**.
  - Any melds the forfeiting player already laid on the table **remain on the table** for active players.
  - **Financial Rule:**
    - In a **$1\times$ win**, the forfeiting player loses only their $1\times$ table stake (identical to any other loser) and their $1\times$ Advance Reserve Deposit is refunded once the match ends.
    - In a **$2\times$ win**, all losers' $2\times$ stakes (table stake + advance deposit) go toward the self-funded $2\times$ winner payout.
  - If fewer than 2 active players remain after a forfeit, the last remaining active player **wins immediately** (`NORMAL` $1\times$, or $2\times$ if it triggers their 3rd consecutive room streak win).

---

## 8. Wallet Deposits, Withdrawals & Bonuses

- **Deposits (Admin Reviewed):** Minimum deposit is **100 ETB**. Players submit their payment method (Bank or Telebirr), sender name, amount, and transaction reference number. Deposits enter `PENDING` status and are credited atomically upon Admin approval.
- **Withdrawals (Admin Reviewed):** Minimum withdrawal is **300 ETB**, with a daily maximum limit of **3,000 ETB** and at most **1 withdrawal request per day** (`Africa/Addis_Ababa`, UTC+3). Players enter their Bank/Telebirr account, recipient name, and amount. Funds are held while `PENDING` and refunded if rejected.
- **10% First Deposit Bonus:** Upon Admin approval of a player's very first deposit, an automatic **+10% bonus** is credited to their wallet.
- **Referral Bonus (15 ETB Each):** When a referred friend joins using a player's referral link and completes **3 finished matches**, **both** the friend and the referrer receive a **15 ETB** wallet bonus (credited once per referred friend).
- **Spectator Mode, Chat & Reactions:**
  - Players can spectate live `PLAYING` tables from the lobby; spectators see public table melds, pot, discard top, bottom card, and turn timers, while all player hands remain hidden.
  - Players and spectators can send live table chat messages (up to 140 characters) and animated emoji reactions (`☕`, `👏`, `🔥`, `👑`, `😱`, `🎲`, `👍`, `🏆`).
