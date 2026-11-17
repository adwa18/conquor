import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { roomManager } from "../socket/room-manager.js";
import { stakeAmountSchema, RoomVisibility } from "@conquor/shared";

export const roomsRouter = Router();

roomsRouter.get("/", requireAuth, (_req, res) => {
  const rooms = roomManager.getPublicRooms();
  res.json({ rooms });
});

roomsRouter.post("/", requireAuth, (req: AuthenticatedRequest, res) => {
  const parse = stakeAmountSchema.safeParse(req.body.stake);
  if (!parse.success) {
    res.status(400).json({ error: "Invalid stake amount. Must be 50, 100, 200, or 500 ETB." });
    return;
  }

  const visibility = req.body.visibility === "PRIVATE" ? RoomVisibility.PRIVATE : RoomVisibility.PUBLIC;
  const room = roomManager.createRoom({
    stake: parse.data,
    visibility,
    creatorUserId: req.user!.userId,
  });

  res.json({ room });
});

roomsRouter.get("/:id", requireAuth, (req, res) => {
  const roomId = req.params.id;
  if (!roomId) {
    res.status(400).json({ error: "Room ID is required" });
    return;
  }
  const room = roomManager.getRoom(roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  res.json({ room });
});
