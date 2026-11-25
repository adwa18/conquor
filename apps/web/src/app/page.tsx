"use client";

import React, { useEffect, useState } from "react";
import { useGameStore } from "../lib/store";
import { getSocket } from "../lib/socket";
import { initTelegramApp, getTelegramWebApp } from "../lib/telegram";
import { LobbyView } from "../components/LobbyView";
import { GameBoard } from "../components/GameBoard";
import { sound } from "../lib/sound";

export default function Home() {
  const {
    activeRoom,
    setUser,
    setBalance,
    setActiveRoom,
    setMatchState,
    setPrivateHand,
    setTableMelds,
    setTurnTimer,
    setMatchResult,
    setErrorMessage,
    setSpectatorsCount,
    addChatMessage,
    addReaction,
  } = useGameStore();

  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    initTelegramApp();

    const authenticate = async () => {
      const twa = getTelegramWebApp();
      const initData = twa?.initData || "user=%7B%22id%22%3A99999999%2C%22username%22%3A%22ethio_player%22%2C%22first_name%22%3A%22Conquor%22%2C%22last_name%22%3A%22Master%22%7D&auth_date=1700000000&hash=mock";

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
      try {
        const res = await fetch(`${apiUrl}/api/auth/telegram`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
        });

        if (res.ok) {
          const data = await res.json();
          setUser(data.user, data.token);

          // Fetch balance
          const balRes = await fetch(`${apiUrl}/api/wallet/balance`, {
            headers: { Authorization: `Bearer ${data.token}` },
          });
          if (balRes.ok) {
            const balData = await balRes.json();
            setBalance(balData.balance);
          }

          // Initialize socket with token
          const socket = getSocket(data.token);
          socket.connect();

          // Socket event listeners
          socket.on("room_updated", (room) => {
            setActiveRoom(room);
          });

          socket.on("match_public_state", (state) => {
            setMatchState(state);
          });

          socket.on("private_hand", (data) => {
            setPrivateHand(data.cards || []);
          });

          socket.on("table_melds", (data) => {
            setTableMelds(data.melds || []);
          });

          socket.on("turn_timer", (timer) => {
            setTurnTimer(timer);
          });

          socket.on("match_finished", (result) => {
            setMatchResult(result);
          });

          socket.on("spectators_updated", (data: { count: number }) => {
            setSpectatorsCount(data.count);
          });

          socket.on("chat_message", (msg) => {
            addChatMessage(msg);
            sound.playTimerTick();
          });

          socket.on("table_reaction", (rx) => {
            addReaction(rx);
            sound.playReaction();
          });

          socket.on("referral_reward_unlocked", (data: { message: string }) => {
            sound.playJokerChime();
            alert(data.message);
          });

          socket.on("error_message", (err) => {
            alert(err.message);
          });
        }
      } catch (err) {
        console.warn("API offline or in offline demo mode:", err);
      } finally {
        setInitialized(true);
      }
    };

    authenticate();
  }, []);

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-felt text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full border-4 border-yellow-400 border-t-transparent animate-spin" />
          <div className="text-sm font-bold tracking-wide">Loading Conquor...</div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen">
      {activeRoom ? <GameBoard /> : <LobbyView />}
    </main>
  );
}
