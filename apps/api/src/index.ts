import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { Server } from "socket.io";
import { config } from "./config.js";
import { authRouter } from "./routes/auth.routes.js";
import { walletRouter } from "./routes/wallet.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { roomsRouter } from "./routes/rooms.routes.js";
import { playerRouter } from "./routes/player.routes.js";
import { rateLimit } from "./middleware/rate-limit.js";
import { setupGameSocket, recoverActiveMatches } from "./socket/game-socket.js";
import { WalletService } from "@conquor/wallet";
import { defaultLedgerStore } from "./prisma-ledger.js";
import { settlementReconciliation } from "./services/reconciliation.js";

const app = express();
const server = http.createServer(app);

// Security & Middlewares
app.use(helmet());
app.use(
  cors({
    origin: config.corsOrigin === "*" ? true : config.corsOrigin,
    credentials: true,
  })
);
app.set("trust proxy", 1);
app.use(express.json({ limit: "100kb" }));
app.use("/api", rateLimit("api", 300));

// Health check endpoint
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    app: "Conquor API",
    version: "1.0.0",
    env: config.nodeEnv,
    time: new Date().toISOString(),
  });
});

// REST Routes
app.use("/api/auth", rateLimit("auth", 15), authRouter);
app.use("/api/wallet", rateLimit("wallet", 30), walletRouter);
app.use("/api/admin", rateLimit("admin", 120), adminRouter);
app.use("/api/player", playerRouter);
app.use("/api/rooms", roomsRouter);

// Socket.IO Server
const io = new Server(server, {
  cors: {
    origin: config.corsOrigin === "*" ? true : config.corsOrigin,
    credentials: true,
  },
});

setupGameSocket(io);
recoverActiveMatches(io).catch((err) => console.error("[Recovery] failed", err));
settlementReconciliation.startBackgroundWorker(new WalletService(defaultLedgerStore));

server.listen(config.port, () => {
  console.log(`[Conquor API] Server running on port ${config.port} (${config.nodeEnv})`);
});

export { app, server, io };
