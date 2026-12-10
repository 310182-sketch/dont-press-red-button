export const ROUND_DURATION_MS = 60_000;
export const ROUND_DURATIONS_MS = [30_000, 60_000, 90_000];
export const CHALLENGE_INTERVAL_MS = 10_000;
export const MAX_PLAYERS = 8;
export const PRESENCE_TIMEOUT_MS = 90_000;
export const CHALLENGE_CHOICES = [
  { id: "star", label: "星星", symbol: "✦" },
  { id: "moon", label: "月亮", symbol: "☾" },
  { id: "cloud", label: "雲朵", symbol: "☁" },
  { id: "diamond", label: "菱形", symbol: "◆" },
];
export const TAUNTS = [
  "偷偷按一下，應該沒人會發現吧？",
  "紅色的看起來好好按喔。",
  "你真的忍得住嗎？",
  "再撐一下下……還是按一下？",
];

export class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function normalizeName(value) {
  if (typeof value !== "string") throw new GameError("請輸入你的暱稱。");
  const name = [...value.replace(/[\u0000-\u001f\u007f]/g, "").trim()].slice(0, 16).join("");
  if (!name) throw new GameError("請輸入你的暱稱。");
  return name;
}

// The prompt is derived from shared room state so every client and the server agree.
export function currentChallenge(room, now) {
  if (room?.phase !== "playing" || !Number.isFinite(room.endsAt) || now >= room.endsAt) return null;
  const startedAt = room.endsAt - (room.durationMs ?? ROUND_DURATION_MS);
  const slot = Math.floor(Math.max(0, now - startedAt) / CHALLENGE_INTERVAL_MS);
  const seed = [...room.code].reduce((total, char) => total + char.charCodeAt(0), room.round);
  const target = CHALLENGE_CHOICES[(seed + slot) % CHALLENGE_CHOICES.length];
  const offset = (seed + slot * 3) % CHALLENGE_CHOICES.length;
  const choices = CHALLENGE_CHOICES.map((_, index) => CHALLENGE_CHOICES[(index + offset) % CHALLENGE_CHOICES.length]);
  return { slot, target, choices };
}

export function createRoom(code, host, now) {
  return {
    code,
    hostId: host.id,
    phase: "waiting",
    round: 0,
    durationMs: ROUND_DURATION_MS,
    endsAt: null,
    finishedAt: null,
    winnerIds: [],
    players: [{ ...host, name: normalizeName(host.name), eliminated: false, stars: 0, lastSeenAt: now }],
    taunts: [],
    createdAt: now,
  };
}

function finishRound(room, now) {
  room.phase = "finished";
  room.finishedAt = now;
  room.winnerIds = room.players.filter((player) => !player.eliminated).map((player) => player.id);
}

export function advanceRoom(room, now) {
  let changed = false;
  const activePlayers = room.players.filter((player) => now - (player.lastSeenAt ?? room.createdAt) < PRESENCE_TIMEOUT_MS);
  if (activePlayers.length !== room.players.length) {
    room.players = activePlayers;
    if (!activePlayers.some((player) => player.id === room.hostId)) room.hostId = activePlayers[0]?.id ?? null;
    if (room.phase === "playing" && activePlayers.filter((player) => !player.eliminated).length <= 1) {
      finishRound(room, now);
    }
    changed = true;
  }
  if (room.phase === "playing" && now >= room.endsAt) {
    finishRound(room, now);
    return true;
  }
  return changed;
}

export function joinRoom(room, player, now) {
  advanceRoom(room, now);
  if (room.phase === "playing") throw new GameError("遊戲進行中，請等這一局結束。", 409);
  if (room.players.length >= MAX_PLAYERS) throw new GameError("房間已滿。", 409);
  if (room.players.some((existing) => existing.id === player.id)) throw new GameError("玩家已在房間中。", 409);
  room.players.push({ ...player, name: normalizeName(player.name), eliminated: false, stars: 0, lastSeenAt: now });
  if (!room.hostId) room.hostId = player.id;
}

function requirePlayer(room, id, tokenHash) {
  const player = room.players.find((item) => item.id === id && item.tokenHash === tokenHash);
  if (!player) throw new GameError("你的房間身分已失效，請重新加入。", 401);
  return player;
}

export function applyAction(room, id, tokenHash, action, now) {
  advanceRoom(room, now);
  const player = requirePlayer(room, id, tokenHash);

  switch (action.type) {
    case "ping":
      player.lastSeenAt = now;
      break;
    case "configure": {
      if (id !== room.hostId) throw new GameError("只有房主可以調整時間。", 403);
      if (room.phase === "playing") throw new GameError("這一局已經開始，請等下一局再調整。", 409);
      if (!ROUND_DURATIONS_MS.includes(action.durationMs)) throw new GameError("請選擇可用的回合時間。");
      room.durationMs = action.durationMs;
      break;
    }
    case "start": {
      if (id !== room.hostId) throw new GameError("只有房主可以開始遊戲。", 403);
      if (room.phase === "playing") throw new GameError("這一局已經開始。", 409);
      if (room.players.length < 2) throw new GameError("至少需要兩位玩家才能開始。", 409);
      room.phase = "playing";
      room.round += 1;
      room.durationMs = ROUND_DURATIONS_MS.includes(room.durationMs) ? room.durationMs : ROUND_DURATION_MS;
      room.endsAt = now + room.durationMs;
      room.finishedAt = null;
      room.winnerIds = [];
      room.taunts = [];
      for (const member of room.players) {
        member.eliminated = false;
        member.stars = 0;
        member.lastChallengeSlot = null;
        member.lastChallengeCorrect = null;
        member.lastTauntAt = null;
      }
      break;
    }
    case "challenge": {
      if (room.phase !== "playing" || player.eliminated) throw new GameError("只有本局存活的玩家可以挑戰。", 403);
      if (action.round !== room.round) throw new GameError("這個回合已經結束。", 409);
      const challenge = currentChallenge(room, now);
      if (!challenge || action.slot !== challenge.slot) throw new GameError("這一題已經結束，試試下一題。", 409);
      if (!CHALLENGE_CHOICES.some((choice) => choice.id === action.choice)) throw new GameError("請選擇畫面上的符號。");
      if (player.lastChallengeSlot === challenge.slot) throw new GameError("這一題已經回答過了。", 409);
      player.lastChallengeSlot = challenge.slot;
      player.lastChallengeCorrect = action.choice === challenge.target.id;
      if (player.lastChallengeCorrect) player.stars = (player.stars ?? 0) + 1;
      break;
    }
    case "press": {
      if (room.phase !== "playing") throw new GameError("目前沒有進行中的回合。", 409);
      if (action.round !== room.round) throw new GameError("這個回合已經結束。", 409);
      if (player.eliminated) throw new GameError("你已經出局了。", 409);
      player.eliminated = true;
      if (room.players.filter((member) => !member.eliminated).length <= 1) finishRound(room, now);
      break;
    }
    case "taunt": {
      if (room.phase !== "playing" || !player.eliminated) {
        throw new GameError("出局後才能傳送干擾訊息。", 403);
      }
      if (!TAUNTS.includes(action.message)) throw new GameError("請選擇預設訊息。");
      if (player.lastTauntAt && now - player.lastTauntAt < 2_000) {
        throw new GameError("等等再傳送訊息。", 429);
      }
      player.lastTauntAt = now;
      room.taunts.push({ name: player.name, message: action.message, at: now });
      room.taunts = room.taunts.slice(-6);
      break;
    }
    case "leave": {
      room.players = room.players.filter((member) => member.id !== id);
      if (id === room.hostId) room.hostId = room.players[0]?.id ?? null;
      if (room.phase === "playing" && room.players.filter((member) => !member.eliminated).length <= 1) {
        finishRound(room, now);
      }
      break;
    }
    default:
      throw new GameError("不支援的操作。");
  }
}

export function publicRoom(room) {
  return {
    ...room,
    players: room.players.map(({ tokenHash, lastTauntAt, lastSeenAt, ...player }) => player),
  };
}
