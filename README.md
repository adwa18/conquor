# Conquor Platform - Ethiopian Card Game Telegram Mini App

Conquor is a production-grade implementation of the traditional Ethiopian card game **Conquor** (Community Standard Edition v2.0), built as a high-performance **Telegram Mini App** with real-time multiplayer, server-authoritative game physics, financial ledger integrity, fraud scoring, and replay capabilities.

---

## 🏗 Architecture & Monorepo Structure

```
conquor/
├── apps/
│   ├── web/                 # Next.js 14+ (App Router) Telegram Mini App frontend
│   └── api/                 # Express + Socket.IO real-time backend server
├── packages/
│   ├── shared/              # Canonical types, enums, and runtime Zod validation schemas
│   ├── engine/              # Pure server-authoritative Game Engine (38 unit tests)
│   ├── wallet/              # Double-entry ledger, staking, settlements, and platform reserve
│   ├── fraud/               # Real-time bot detection, collusion & chip-dumping scoring
│   └── replay/              # Step-by-step deterministic match recorder & replayer
├── prisma/
│   └── schema.prisma        # Complete PostgreSQL database schema
├── infrastructure/
│   ├── Dockerfile.api       # Container definition for API deployment
│   └── render.yaml          # Render Blueprints specification for backend
├── vercel.json              # Vercel deployment specification for frontend
└── README.md
```

---

## 🃏 Conquor Game Rules (Official Community Standard Edition v2.0)

1. **Players & Deck**:
   - 2 Players: 1 standard 52-card deck + 2 printed jokers (54 cards).
   - 3–4 Players: 2 standard 52-card decks + 4 printed jokers (108 cards).
2. **Dealing**:
   - All players receive 13 cards.
   - Previous winner receives 14 cards and acts/discards first.
3. **Card Values & Ace Rule**:
   - Ace = 1 (low, e.g. A-2-3) or 14 (high, e.g. Q-K-A). Ace = 14 for opening points.
   - J = 11, Q = 12, K = 13, number cards = face value. Jokers = 0 points.
   - Valid runs: A-2-3, Q-K-A. **K-A-2 is strictly invalid**.
4. **Called Joker System**:
   - Previous winner chooses 1 of 10 rules: `SAME`, `ONE_UP`, `TWO_UP`, `ONE_DOWN`, `TWO_DOWN`, or their `OPPOSITE` variants.
   - Bottom card is revealed face-up. Rank offset applies (wrapping 2..A). Opposite swaps Hearts ↔ Diamonds, Spades ↔ Clubs.
5. **Opening (41+ Points)**:
   - Opening is optional. Requires laying valid melds totaling ≥ 41 points in a single turn.
   - Opening permanently removes bottom-card eligibility.
6. **Closed vs Open Players**:
   - **Closed Player**: May draw from deck. Cannot draw discard pile (unless opening in the same turn), cannot extend melds, cannot replace jokers. Eligible for bottom card.
   - **Open Player**: May draw from deck or discard pile, extend melds, replace jokers on table. Ineligible for bottom card.
7. **Dobe**:
   - Special winning hand consisting of 5 pairs + 1 thrice (13 cards) + 1 final discard (14th card).
   - Awards 2× multiplier. Opening not required; may remain closed the entire match.
8. **Multipliers & Settlements**:
   - Normal Win: 1× multiplier.
   - Joker Finish, Called Joker Finish, Dobe, Streak Bonus (3rd win): 2× multiplier.
   - Multipliers never stack (maximum 2×).
   - House Commission: 10% of total pot.
   - Double-win payouts (extra 1× beyond pot) are funded from the Platform Reserve.
9. **Timers & Forfeits**:
   - Turn Timer: 15 seconds after drawing. On timeout, auto-discards random non-joker card.
   - Reconnect Window: 15 seconds. Unreconnected players forfeit; stake remains in pot.

---

## 🚀 Local Development Setup

### 1. Prerequisites
- Node.js >= 20
- pnpm (`npm install -g pnpm`)

### 2. Install Dependencies
```bash
git clone <repo-url>
cd conquor
pnpm install
```

### 3. Build Shared Packages
```bash
pnpm --filter @conquor/shared build
pnpm --filter @conquor/engine build
pnpm --filter @conquor/wallet build
pnpm --filter @conquor/fraud build
pnpm --filter @conquor/replay build
```

### 4. Run Unit Tests
```bash
pnpm --filter @conquor/engine test
pnpm --filter @conquor/wallet test
pnpm --filter @conquor/fraud test
pnpm --filter @conquor/replay test
```

### 5. Start Backend API & Socket Server
```bash
pnpm --filter @conquor/api dev
# Server will listen on http://localhost:3001
```

### 6. Start Next.js Frontend
```bash
pnpm --filter @conquor/web dev
# Frontend will be live on http://localhost:3000
```

---

## ☁️ Free-Tier Deployment Guide (Neon + Render + Vercel)

### 1. Neon Database (PostgreSQL)
1. Sign up at [neon.tech](https://neon.tech) (Free tier: 0.5 GB storage, serverless Postgres).
2. Create a project named `conquor-db`.
3. In the Neon dashboard, copy the pooled connection string:
   `postgresql://username:password@ep-xyz-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require`
4. In your terminal, push the Prisma schema to Neon:
   ```bash
   DATABASE_URL="postgresql://..." npx prisma db push --schema=prisma/schema.prisma
   ```

### 2. Render Backend (Node.js + Socket.IO)
1. Sign up at [render.com](https://render.com).
2. Click **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repository.
4. Select `infrastructure/render.yaml` or create a Web Service with:
   - **Environment**: Node
   - **Build Command**:
     ```bash
     npm install -g pnpm && pnpm install && pnpm --filter @conquor/shared build && pnpm --filter @conquor/engine build && pnpm --filter @conquor/wallet build && pnpm --filter @conquor/fraud build && pnpm --filter @conquor/replay build && pnpm --filter @conquor/api build
     ```
   - **Start Command**: `node apps/api/dist/index.js`
   - **Plan**: Free
5. Set the Environment Variables in Render:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string
   - `JWT_SECRET`: A secure random secret string
   - `TELEGRAM_BOT_TOKEN`: Your Telegram Bot token from @BotFather
   - `NODE_ENV`: `production`
   - `PORT`: `3001`
   - `CORS_ORIGIN`: Your Vercel frontend URL (e.g. `https://conquor.vercel.app`)

### 3. Vercel Frontend (Next.js Telegram Mini App)
1. Sign up at [vercel.com](https://vercel.com).
2. Click **Add New** → **Project** and import your repository.
3. Configure settings:
   - **Framework Preset**: Next.js
   - **Root Directory**: `.` (or select `apps/web`)
   - **Build Command**: `pnpm --filter @conquor/shared build && pnpm --filter @conquor/web build`
   - **Output Directory**: `apps/web/.next`
4. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL`: Your Render backend URL (e.g. `https://conquor-api.onrender.com`)
5. Click **Deploy**.

### 4. Telegram Mini App Configuration
1. Open Telegram and search for [@BotFather](https://t.me/BotFather).
2. Create your bot with `/newbot` (e.g. `ConquorGameBot`). Save your Bot Token into Render.
3. Enable Mini App mode:
   - Send `/newapp` to @BotFather.
   - Choose your bot.
   - Enter App Name: `Conquor`.
   - Enter Web App URL: Your Vercel deployment URL (e.g. `https://conquor.vercel.app`).
   - Enter short name: `play`.
4. Add Menu Button:
   - Send `/setmenubutton` to @BotFather.
   - Select your bot.
   - Set button text to: `🎮 Play Conquor`.
   - Set URL to your Vercel URL.
5. Users can now launch the game directly inside Telegram!
