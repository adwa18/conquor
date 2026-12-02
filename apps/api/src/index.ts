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
import { setupGameSocket } from "./socket/game-socket.js";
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
app.use(express.json());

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
app.use("/api/auth", authRouter);
app.use("/api/wallet", walletRouter);
app.use("/api/admin", adminRouter);
app.use("/api/rooms", roomsRouter);

// Socket.IO Server
const io = new Server(server, {
  cors: {
    origin: config.corsOrigin === "*" ? true : config.corsOrigin,
    credentials: true,
  },
});

setupGameSocket(io);
settlementReconciliation.startBackgroundWorker(new WalletService(defaultLedgerStore));

server.listen(config.port, () => {
  console.log(`[Conquor API] Server running on port ${config.port} (${config.nodeEnv})`);
});

export { app, server, io };
