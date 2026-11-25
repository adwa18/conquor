"use client";

import React from "react";
import { triggerHaptic } from "../lib/telegram";

interface CardViewProps {
  cardCode: string;
  cardId?: string;
  isWild?: boolean;
  isCalledJoker?: boolean;
  isSelected?: boolean;
  onClick?: () => void;
  small?: boolean;
  faceDown?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  animationDelay?: number;
  flip3D?: boolean;
}

const SUIT_SYMBOLS: Record<string, { symbol: string; color: string }> = {
  H: { symbol: "♥", color: "text-red-600" },
  D: { symbol: "♦", color: "text-red-500" },
  S: { symbol: "♠", color: "text-neutral-900" },
  C: { symbol: "♣", color: "text-neutral-900" },
};

export const CardView: React.FC<CardViewProps> = ({
  cardCode,
  isWild = false,
  isCalledJoker = false,
  isSelected = false,
  onClick,
  small = false,
  faceDown = false,
  draggable = false,
  onDragStart,
  onDragOver,
  onDrop,
  animationDelay = 0,
  flip3D = false,
}) => {
  const handleClick = () => {
    if (onClick) {
      triggerHaptic("light");
      onClick();
    }
  };

  const delayStyle = animationDelay ? { animationDelay: `${animationDelay}ms` } : undefined;

  if (faceDown) {
    return (
      <div
        style={delayStyle}
        className={`relative rounded-lg bg-gradient-to-br from-blue-900 to-indigo-950 border-2 border-indigo-400 card-shadow flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 ${
          small ? "w-10 h-14" : "w-14 h-20 sm:w-16 sm:h-24"
        }`}
      >
        <div className="w-6 h-10 border border-indigo-500/50 rounded flex items-center justify-center">
          <span className="text-indigo-400 font-bold text-xs">CQ</span>
        </div>
      </div>
    );
  }

  const isPrintedJoker = cardCode === "JOKER";
  let rank = cardCode.slice(0, -1);
  const suitChar = cardCode.slice(-1);
  const suitInfo = SUIT_SYMBOLS[suitChar] || { symbol: "?", color: "text-neutral-900" };

  if (isPrintedJoker) {
    return (
      <div
        onClick={handleClick}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        style={delayStyle}
        className={`relative rounded-lg bg-gradient-to-br from-amber-100 via-amber-50 to-yellow-200 border-2 card-shadow cursor-pointer transition-all duration-200 flex flex-col justify-between p-1 select-none card-3d-interactive ${
          flip3D ? "animate-flip-3d" : "animate-deal"
        } ${
          isSelected ? "card-selected border-yellow-500 -translate-y-3 scale-105" : "border-amber-400 hover:-translate-y-1"
        } ${isWild ? "wild-glow" : ""} ${
          small ? "w-10 h-14" : "w-14 h-20 sm:w-16 sm:h-24"
        }`}
      >
        <div className="flex justify-between items-center text-[10px] font-bold text-purple-700 leading-none">
          <span>JK</span>
          <span>★</span>
        </div>
        <div className="text-center font-black text-xs sm:text-sm text-purple-800 leading-tight">
          🃏
          <div className="text-[8px] uppercase tracking-tighter">Joker</div>
        </div>
        <div className="flex justify-between items-center text-[10px] font-bold text-purple-700 leading-none rotate-180">
          <span>JK</span>
          <span>★</span>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleClick}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      style={delayStyle}
      className={`relative rounded-lg bg-white card-shadow cursor-pointer transition-all duration-200 flex flex-col justify-between p-1 select-none card-3d-interactive ${
        flip3D ? "animate-flip-3d" : "animate-deal"
      } ${
        isSelected ? "card-selected border-2 border-yellow-500 -translate-y-3 scale-105 shadow-xl" : "border border-neutral-300 hover:-translate-y-1"
      } ${isWild ? "wild-glow border-yellow-400" : ""} ${
        small ? "w-10 h-14 text-xs" : "w-14 h-20 sm:w-16 sm:h-24 text-sm"
      }`}
    >
      {/* Top Left Corner */}
      <div className={`flex flex-col items-start leading-none font-bold ${suitInfo.color}`}>
        <span className="text-xs sm:text-sm">{rank}</span>
        <span className="text-[10px] sm:text-xs leading-none">{suitInfo.symbol}</span>
      </div>

      {/* Card Center */}
      <div className={`text-center font-bold ${suitInfo.color} ${small ? "text-base" : "text-xl sm:text-2xl"}`}>
        {suitInfo.symbol}
      </div>

      {/* Bottom Right Corner */}
      <div className={`flex flex-col items-end leading-none font-bold rotate-180 ${suitInfo.color}`}>
        <span className="text-xs sm:text-sm">{rank}</span>
        <span className="text-[10px] sm:text-xs leading-none">{suitInfo.symbol}</span>
      </div>

      {/* Wild / Called Joker Badge */}
      {isCalledJoker && (
        <div className="absolute -top-2 left-1/2 -translate-x-1/2 bg-yellow-400 text-yellow-950 font-black text-[8px] px-1 rounded-full shadow border border-yellow-600 whitespace-nowrap">
          ★ WILD
        </div>
      )}
    </div>
  );
};
