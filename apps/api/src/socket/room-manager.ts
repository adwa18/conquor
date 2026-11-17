import {
  RoomState,
  RoomVisibility,
  type StakeAmount,
  CalledJokerRule,
} from "@conquor/shared";
import { initGame, type GameState } from "@conquor/engine";

export interface ConnectedPlayer {
  userId: string;
  username: string | null;
  socketId: string;
  isReady: boolean;
}

export interface GameRoom {
  id: string;
  stake: StakeAmount;
  visibility: RoomVisibility;
  status: RoomState;
  maxPlayers: number;
  players: ConnectedPlayer[];
  spectators: string[]; // socketIds
  createdAt: number;
  countdownEndsAt: number | null;
  activeGame: GameState | null;
  previousWinnerUserId: string | null;
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();

  createRoom(params: {
    stake: StakeAmount;
    visibility: RoomVisibility;
    creatorUserId: string;
  }): GameRoom {
    const id = `room_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const room: GameRoom = {
      id,
      stake: params.stake,
      visibility: params.visibility,
      status: RoomState.WAITING,
      maxPlayers: 4,
      players: [],
      spectators: [],
      createdAt: Date.now(),
      countdownEndsAt: null,
      activeGame: null,
      previousWinnerUserId: null,
    };
    this.rooms.set(id, room);
    return room;
  }

  getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId);
  }

  getPublicRooms(): GameRoom[] {
    return Array.from(this.rooms.values()).filter(
      (r) => r.visibility === RoomVisibility.PUBLIC && r.status === RoomState.WAITING
    );
  }

  joinRoom(
    roomId: string,
    player: { userId: string; username: string | null; socketId: string }
  ): { success: boolean; error?: string; room?: GameRoom } {
    const room = this.rooms.get(roomId);
    if (!room) return { success: false, error: "Room not found" };

    if (room.status === RoomState.PLAYING || room.status === RoomState.LOCKED) {
      // Check if this is a reconnecting player
      const existing = room.players.find((p) => p.userId === player.userId);
      if (existing) {
        existing.socketId = player.socketId;
        return { success: true, room };
      }
      return { success: false, error: "Room is currently in progress (no mid-game joins)" };
    }

    if (room.players.length >= room.maxPlayers) {
      return { success: false, error: "Room is full (maximum 4 players)" };
    }

    // Check if player already in room
    const existingIdx = room.players.findIndex((p) => p.userId === player.userId);
    if (existingIdx !== -1) {
      room.players[existingIdx]!.socketId = player.socketId;
    } else {
      room.players.push({
        userId: player.userId,
        username: player.username,
        socketId: player.socketId,
        isReady: true,
      });
    }

    // 60-second waiting phase timer (Rule 43)
    if (room.players.length >= 2 && !room.countdownEndsAt) {
      room.status = RoomState.COUNTDOWN;
      room.countdownEndsAt = Date.now() + 60000;
    }

    return { success: true, room };
  }

  leaveRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    if (room.status === RoomState.WAITING || room.status === RoomState.COUNTDOWN) {
      room.players = room.players.filter((p) => p.userId !== userId);
      if (room.players.length < 2) {
        room.status = RoomState.WAITING;
        room.countdownEndsAt = null;
      }
      if (room.players.length === 0) {
        this.rooms.delete(roomId);
      }
    }
  }

  startGame(roomId: string, calledJokerRule?: CalledJokerRule): GameState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Room not found");
    if (room.players.length < 2) throw new Error("At least 2 players required to start match");

    room.status = RoomState.PLAYING;
    room.countdownEndsAt = null;

    const game = initGame({
      matchId: `match_${room.id}_${Date.now()}`,
      roomId: room.id,
      players: room.players.map((p) => ({
        userId: p.userId,
        username: p.username,
      })),
      stake: room.stake,
      previousWinnerUserId: room.previousWinnerUserId,
      calledJokerRule: calledJokerRule || CalledJokerRule.SAME,
    });

    room.activeGame = game;
    return game;
  }
}

export const roomManager = new RoomManager();
