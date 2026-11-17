# 🚀 Conquor Platform — Comprehensive End-to-End Deployment Guide

This guide walks through deploying the entire **Conquor Platform** using **100% free-tier services**:
- **Database**: [Neon](https://neon.tech) (Serverless PostgreSQL)
- **Backend & Socket.IO**: [Render](https://render.com) (Node.js Web Service)
- **Frontend & Telegram Mini App**: [Vercel](https://vercel.com) (Next.js 14+)
- **Telegram Bot Integration**: [@BotFather](https://t.me/BotFather)

---

## 📋 Table of Contents
1. [Architecture Overview & Prerequisites](#1-architecture-overview--prerequisites)
2. [Step 1: Push Code to GitHub](#step-1-push-code-to-github)
3. [Step 2: Provision Neon PostgreSQL Database](#step-2-provision-neon-postgresql-database)
4. [Step 3: Run Database Migrations](#step-3-run-database-migrations)
5. [Step 4: Deploy Backend API on Render](#step-4-deploy-backend-api-on-render)
6. [Step 5: Deploy Frontend on Vercel](#step-5-deploy-frontend-on-vercel)
7. [Step 6: Configure Telegram Mini App via @BotFather](#step-6-configure-telegram-mini-app-via-botfather)
8. [Step 7: Environment Variables Reference](#step-7-environment-variables-reference)
9. [Step 8: Health Checks & Production Verification](#step-8-health-checks--production-verification)
10. [Troubleshooting & Maintenance](#troubleshooting--maintenance)

---

## 1. Architecture Overview & Prerequisites

```
┌────────────────────────────────┐
│   Telegram Client / Browser    │
│  (Next.js App hosted on Vercel)│
└───────────────┬────────────────┘
                │
         HTTPS / WebSocket (WSS)
                │
                ▼
┌────────────────────────────────┐
│       Render Web Service       │
│  (Express + Socket.IO Backend) │
└───────────────┬────────────────┘
                │
          Database Driver
                │
                ▼
┌────────────────────────────────┐
│        Neon PostgreSQL         │
│     (Pooled Connection)        │
└────────────────────────────────┘
```

### Prerequisites
- [GitHub Account](https://github.com)
- [Neon Account](https://neon.tech) (free)
- [Render Account](https://render.com) (free)
- [Vercel Account](https://vercel.com) (free)
- [Telegram Account](https://telegram.org)
- Node.js >= 20 & pnpm installed locally (`npm install -g pnpm`)

---

## Step 1: Push Code to GitHub

1. Open a terminal in the project root:
   ```powershell
   cd C:\Users\tewod\.gemini\antigravity\scratch\conquor
   ```

2. Initialize Git, stage, and commit:
   ```bash
   git init
   git add .
   git commit -m "feat: complete conquor platform implementation"
   ```

3. Create a new repository on [GitHub](https://github.com/new) named `conquor` (can be public or private).

4. Link the remote and push:
   ```bash
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/conquor.git
   git branch -M main
   git push -u origin main
   ```

---

## Step 2: Provision Neon PostgreSQL Database

1. Go to [neon.tech](https://neon.tech) and sign in.
2. Click **Create Project**:
   - **Name**: `conquor-db`
   - **Postgres Version**: `16` (Default)
   - **Region**: Choose the region closest to your Render service (e.g. `US East (Ohio)` or `Europe (Frankfurt)`).
3. Once provisioned, you will be directed to the **Dashboard**.
4. In the **Connection Details** box, select:
   - Mode: **Pooled connection**
5. Copy the connection string. It will look like:
   ```
   postgresql://conquor_owner:xxxxxx@ep-cool-snowflake-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

---

## Step 3: Run Database Migrations

You now need to push the Prisma schema to your live Neon database.

1. In your local terminal, run `prisma db push`:
   ```powershell
   $env:DATABASE_URL="postgresql://conquor_owner:xxxxxx@ep-cool-snowflake-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
   npx prisma db push --schema=prisma/schema.prisma
   ```

2. You should see:
   ```
   🚀  Your database is now in sync with your Prisma schema. Done in 1.4s
   ```

3. (Optional) Inspect your tables in the Neon web dashboard under **Tables**:
   You should see: `User`, `Wallet`, `WalletTransaction`, `Room`, `Match`, `MatchPlayer`, `Move`, `MatchMeld`, `Settlement`, `Replay`, `FraudEvent`, etc.

---

## Step 4: Deploy Backend API on Render

Render will host the Node.js Express server + Socket.IO real-time engine.

### Method A: Blueprint Deployment (Recommended)
1. In [Render Dashboard](https://dashboard.render.com), click **New +** → **Blueprint**.
2. Connect your `conquor` repository.
3. Render will detect `infrastructure/render.yaml`.
4. Fill in the required environment variables when prompted:
   - `DATABASE_URL`: Your Neon pooled connection string.
   - `JWT_SECRET`: A long random secret string (e.g. run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `TELEGRAM_BOT_TOKEN`: Your Telegram Bot Token from `@BotFather` (or placeholder if not yet created).
   - `CORS_ORIGIN`: Set to `*` initially, or your Vercel URL once deployed.
5. Click **Apply**.

### Method B: Manual Web Service
1. In Render Dashboard, click **New +** → **Web Service**.
2. Connect your `conquor` repository.
3. Configure:
   - **Name**: `conquor-api`
   - **Region**: Oregon (or Frankfurt)
   - **Branch**: `main`
   - **Runtime**: `Node`
   - **Build Command**:
     ```bash
     npm install -g pnpm && pnpm install && pnpm --filter @conquor/shared build && pnpm --filter @conquor/engine build && pnpm --filter @conquor/wallet build && pnpm --filter @conquor/fraud build && pnpm --filter @conquor/replay build && pnpm --filter @conquor/api build
     ```
   - **Start Command**:
     ```bash
     node apps/api/dist/index.js
     ```
   - **Instance Type**: `Free`
4. In **Environment Variables**, add:
   | Key | Value |
   |---|---|
   | `DATABASE_URL` | `postgresql://...` (from Neon) |
   | `JWT_SECRET` | `your_secure_random_string` |
   | `TELEGRAM_BOT_TOKEN` | `your_bot_token` (from @BotFather) |
   | `NODE_ENV` | `production` |
   | `PORT` | `3001` |
   | `CORS_ORIGIN` | `*` (or your Vercel URL) |

5. Click **Create Web Service**.
6. Note your Render URL (e.g. `https://conquor-api.onrender.com`).
7. Test the health endpoint in your browser:
   `https://conquor-api.onrender.com/health` → Should return `{"status":"ok","app":"Conquor API"}`.

---

## Step 5: Deploy Frontend on Vercel

Vercel will host the Next.js 14 Telegram Mini App.

1. Go to [vercel.com](https://vercel.com) and click **Add New...** → **Project**.
2. Import your `conquor` GitHub repository.
3. In the project configuration page:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: Click edit and select `apps/web` (or leave as `.` since `vercel.json` handles build).
   - If Root Directory is set to `.`:
     - **Build Command**: `pnpm --filter @conquor/shared build && pnpm --filter @conquor/web build`
     - **Output Directory**: `apps/web/.next`
4. Expand **Environment Variables** and add:
   | Key | Value | Notes |
   |---|---|---|
   | `NEXT_PUBLIC_API_URL` | `https://conquor-api.onrender.com` | Your Render Backend URL without trailing slash |

5. Click **Deploy**.
6. When deployment finishes, copy your production URL:
   `https://conquor.vercel.app` (or custom domain).

---

## Step 6: Configure Telegram Mini App via @BotFather

1. Open Telegram and search for [@BotFather](https://t.me/BotFather).
2. Start the chat and send:
   ```
   /newbot
   ```
3. Enter your bot's name (e.g., `Conquor Ethiopian Card Game`).
4. Enter your bot's username (must end in `bot`, e.g., `ConquorGame_bot`).
5. BotFather will provide your **Bot Token**:
   `7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxx`
   *(Copy this and update `TELEGRAM_BOT_TOKEN` in your Render service!)*

6. Enable Mini App mode:
   - Send `/newapp` to `@BotFather`.
   - Select your bot.
   - Enter Title: `Conquor`.
   - Enter Description: `Play traditional Ethiopian Conquor with live multiplayer and ETB stakes!`.
   - Upload an icon/banner (or skip).
   - Enter Web App URL: Your Vercel frontend URL:
     `https://conquor.vercel.app`
   - Enter Short Name: `play`.

7. Set the Menu Button for instant 1-click launch:
   - Send `/setmenubutton` to `@BotFather`.
   - Select your bot.
   - Enter the button URL: `https://conquor.vercel.app`.
   - Enter button text: `🎮 Play Conquor`.

8. Done! Open your bot in Telegram and click **Play Conquor** to launch!

---

## Step 7: Environment Variables Reference

### Backend (`apps/api` / Render)
```ini
# Port for HTTP & WebSockets
PORT=3001

# Production Node Environment
NODE_ENV=production

# Neon PostgreSQL Connection String (pooled)
DATABASE_URL=postgresql://conquor_owner:xxxxxx@ep-cool-snowflake-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require

# Secure Random JWT Secret
JWT_SECRET=super_secret_production_key_replace_with_random_32_bytes

# Telegram Bot Token from @BotFather
TELEGRAM_BOT_TOKEN=7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxx

# Allowed CORS Origin (Vercel URL or * for wildcard)
CORS_ORIGIN=https://conquor.vercel.app
```

### Frontend (`apps/web` / Vercel)
```ini
# URL pointing to the Render backend service
NEXT_PUBLIC_API_URL=https://conquor-api.onrender.com
```

---

## Step 8: Health Checks & Production Verification

1. **Verify Database Connectivity**:
   - Run a query in Neon SQL Editor: `SELECT COUNT(*) FROM "User";`.
2. **Verify Backend Health & Socket.IO**:
   - Visit `https://conquor-api.onrender.com/health` in your browser.
   - Verify JSON output: `{"status":"ok","app":"Conquor API","version":"1.0.0"}`.
3. **Verify Telegram Auth & Web App Flow**:
   - Open your bot in Telegram on mobile or desktop.
   - Tap the **🎮 Play Conquor** menu button.
   - The WebApp should open in fullscreen, authenticate via `initData`, and display your Telegram username and avatar with initial ETB balance.
4. **Test Real-Time Multiplayer**:
   - Open the WebApp from two different Telegram accounts.
   - Both select `100 ETB` and join the same table.
   - Verify dealing (14 cards to first player, 13 to second), bottom card reveal, called joker resolution, and turn timer countdown.

---

## Troubleshooting & Maintenance

### 1. Render Free Tier Sleep
- **Behavior**: Free Render services go to sleep after 15 minutes of inactivity. The first request after sleep may take ~30–45 seconds to spin up.
- **Solution**: For production, upgrade to Render Starter ($7/month) or use a free uptime monitor (like [UptimeRobot](https://uptimerobot.com) pinging `/health` every 10 minutes to keep it warm).

### 2. WebSocket Connection Dropping
- Ensure `CORS_ORIGIN` on Render includes your exact Vercel URL (e.g. `https://conquor.vercel.app`).
- Socket.IO client in `apps/web/src/lib/socket.ts` supports automatic fallback from `websocket` to HTTP `polling`.

### 3. Telegram `initData` Validation Failing
- Verify that `TELEGRAM_BOT_TOKEN` in Render matches the exact token given by `@BotFather`.
- In development/mock testing, if `TELEGRAM_BOT_TOKEN` is set to `PLACEHOLDER_SET_ME`, validation automatically passes for local browser testing.
