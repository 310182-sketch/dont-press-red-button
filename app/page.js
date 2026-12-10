"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { currentChallenge, ROUND_DURATION_MS, ROUND_DURATIONS_MS, TAUNTS } from "../lib/game.js";
import { playCue } from "../lib/sound.js";

const TEMPTATIONS = [
  { message: "只要按一下，就一下下。", label: "按我" },
  { message: "這麼漂亮的按鈕，不按可惜嗎？", label: "摸一下" },
  { message: "有傳聞說，按下去會有神秘獎勵……", label: "領獎" },
  { message: "偷偷按，其他人應該不會發現吧？", label: "偷偷按" },
  { message: "你確定你的手指沒有自己的想法？", label: "試試看" },
  { message: "按鈕表示：我等你很久了。", label: "點這裡" },
  { message: "限時寶箱出現！裡面會是什麼呢？", label: "開寶箱" },
  { message: "你的自制力還剩多少呢？", label: "測試一下" },
  { message: "也許這次按下去不會出局？", label: "真的嗎？" },
  { message: "不要看它。不要想它。不要……", label: "就一次" },
];

async function request(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "連線失敗，請再試一次。");
    error.status = response.status;
    throw error;
  }
  return data;
}

const jsonPost = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function ButtonMark() {
  return <span className="button-mark" aria-hidden="true"><span /></span>;
}

function PlayerList({ room, selfId }) {
  return (
    <div className="players">
      {room.players.map((player, index) => (
        <div className="player" key={player.id}>
          <span className={`avatar avatar-${index % 5}`}>{[...player.name][0]}</span>
          <span className="player-name">{player.name}{player.id === selfId && <span className="you">（你）</span>}</span>
          {player.id === room.hostId && <span className="host-tag">房主</span>}
          {room.phase !== "waiting" && <span className="player-stars" aria-label={`${player.stars ?? 0} 顆星`}>✦ {player.stars ?? 0}</span>}
          {room.phase !== "waiting" && <span className={`player-status ${player.eliminated ? "out" : "alive"}`}>
            {player.eliminated ? "出局" : "存活"}
          </span>}
        </div>
      ))}
      {Array.from({ length: Math.max(0, 2 - room.players.length) }, (_, i) => (
        <div className="empty-player" key={`empty-${i}`}><span>＋</span> 等待朋友加入</div>
      ))}
    </div>
  );
}

function RoundSettings({ room, isHost, busy, onChange }) {
  const duration = room.durationMs ?? ROUND_DURATION_MS;
  return <div className="round-settings">
    <span>{isHost ? "設定每局時間" : "本局時間由房主設定"}</span>
    <div className="round-options" role="group" aria-label="回合時間">
      {ROUND_DURATIONS_MS.map((value) => <button key={value} type="button" aria-pressed={duration === value} disabled={!isHost || !!busy} onClick={() => onChange(value)}>{value / 1_000} 秒</button>)}
    </div>
  </div>;
}

export default function Home() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [room, setRoom] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [clockTick, setClockTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState("day");
  const [soundEnabled, setSoundEnabled] = useState(false);
  const identityRef = useRef(null);
  const revisionRef = useRef(0);
  const clockRef = useRef({ serverNow: 0, at: 0 });
  const audioRef = useRef(null);
  const soundRef = useRef(false);
  const previousSoundState = useRef(null);
  const previousSecond = useRef(null);

  useEffect(() => {
    try {
      if (localStorage.getItem("red-button-theme") === "night") {
        document.documentElement.dataset.theme = "night";
        setTheme("night");
      }
    } catch { /* The game still works when browser storage is unavailable. */ }
    return () => { if (audioRef.current) audioRef.current.close().catch(() => {}); };
  }, []);

  const toggleTheme = () => {
    const next = theme === "day" ? "night" : "day";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("red-button-theme", next); } catch { /* Appearance remains available for this visit. */ }
  };

  const sound = useCallback((name) => {
    if (!soundRef.current) return;
    try { playCue(audioRef.current, name); } catch { /* Sound is optional; gameplay must continue. */ }
  }, []);

  const toggleSound = async () => {
    if (soundRef.current) {
      soundRef.current = false;
      setSoundEnabled(false);
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Audio unavailable");
      const context = audioRef.current ?? new AudioContextClass();
      audioRef.current = context;
      if (context.state === "suspended") await context.resume();
      if (context.state !== "running") throw new Error("Audio unavailable");
      soundRef.current = true;
      setSoundEnabled(true);
      sound("enable");
    } catch {
      soundRef.current = false;
      setSoundEnabled(false);
      setNotice("音效暫時無法使用，仍可正常遊玩。");
    }
  };

  const reset = useCallback((message = "") => {
    identityRef.current = null;
    revisionRef.current = 0;
    try { sessionStorage.removeItem("red-button-session"); } catch { /* The browser may restrict storage. */ }
    setIdentity(null);
    setRoom(null);
    setNotice(message);
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url);
  }, []);

  const accept = useCallback((data, expectedCode) => {
    if (identityRef.current?.code !== expectedCode || data.version < revisionRef.current) return;
    if (data.version === revisionRef.current && data.serverNow < clockRef.current.serverNow) return;
    if (!data.room.players.some((player) => player.id === identityRef.current.playerId)) {
      reset("你已離開房間，或因長時間沒有連線而離開。請重新加入。");
      return;
    }
    revisionRef.current = data.version;
    clockRef.current = { serverNow: data.serverNow, at: performance.now() };
    setRoom(data.room);
    setNotice("");
  }, [reset]);

  useEffect(() => {
    const invite = new URL(window.location.href).searchParams.get("room")?.toUpperCase() || "";
    setCode(invite);
    try {
      const saved = JSON.parse(sessionStorage.getItem("red-button-session") || "null");
      if (saved?.code && saved?.playerId && saved?.token && (!invite || invite === saved.code)) {
        identityRef.current = saved;
        setIdentity(saved);
        setName(saved.name || "");
        setCode(saved.code);
        request(`/api/rooms/${saved.code}`).then((data) => accept(data, saved.code)).catch((error) => {
          if (identityRef.current?.playerId !== saved.playerId) return;
          if (error.status === 404 || error.status === 400) reset(error.message);
          else setNotice("連線暫時中斷，正在重新連線……");
        });
      }
    } catch { try { sessionStorage.removeItem("red-button-session"); } catch { /* Storage is optional. */ } }
  }, [accept, reset]);

  useEffect(() => {
    if (!identity?.code) return;
    let stopped = false;
    const endpoint = `/api/rooms/${identity.code}`;
    const poll = async () => {
      try {
        const data = await request(endpoint);
        if (!stopped) accept(data, identity.code);
      } catch (error) {
        if (stopped) return;
        if (error.status === 404) reset(error.message);
        else setNotice("連線有點不穩，正在重新連線……");
      }
    };
    const ping = async () => {
      try {
        const data = await request(endpoint, jsonPost({ ...identity, action: { type: "ping" } }));
        if (!stopped) accept(data, identity.code);
      } catch (error) {
        if (!stopped && error.status === 401) reset(error.message);
      }
    };
    const pollTimer = setInterval(poll, 1_500);
    const pingTimer = setInterval(ping, 15_000);
    const tickTimer = setInterval(() => setClockTick((tick) => tick + 1), 200);
    return () => { stopped = true; clearInterval(pollTimer); clearInterval(pingTimer); clearInterval(tickTimer); };
  }, [identity, accept, reset]);

  const enter = async (mode) => {
    if (!name.trim()) { setNotice("先幫自己取個暱稱吧！"); return; }
    if (mode === "join" && !/^[A-HJ-NP-Z2-9]{6}$/.test(code.trim().toUpperCase())) {
      setNotice("請輸入六位房間碼。"); return;
    }
    setBusy(mode);
    setNotice("");
    try {
      const normalizedCode = code.trim().toUpperCase();
      const data = mode === "create"
        ? await request("/api/rooms", jsonPost({ name }))
        : await request(`/api/rooms/${normalizedCode}`, jsonPost({ type: "join", name }));
      const credentials = { code: data.room.code, playerId: data.playerId, token: data.token, name: name.trim() };
      identityRef.current = credentials;
      revisionRef.current = 0;
      try { sessionStorage.setItem("red-button-session", JSON.stringify(credentials)); } catch { /* This tab can still play without storage. */ }
      setIdentity(credentials);
      setCode(data.room.code);
      const url = new URL(window.location.href);
      url.searchParams.set("room", data.room.code);
      window.history.replaceState({}, "", url);
      accept(data, data.room.code);
    } catch (error) { setNotice(error.message); }
    finally { setBusy(""); }
  };

  const action = async (type, extra = {}) => {
    if (!identity || busy) return;
    setBusy(type);
    try {
      const data = await request(`/api/rooms/${identity.code}`, jsonPost({ ...identity, action: { type, ...extra } }));
      if (type === "leave") reset();
      else accept(data, identity.code);
    } catch (error) {
      if (error.status === 401 || error.status === 404) reset(error.message);
      else setNotice(error.message);
    } finally { setBusy(""); }
  };

  const copyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("room", room.code);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch { setNotice(`邀請網址：${url.toString()}`); }
  };

  const me = room?.players.find((player) => player.id === identity?.playerId);
  const isHost = room?.hostId === identity?.playerId;
  const now = clockRef.current.serverNow + (typeof performance !== "undefined" ? performance.now() - clockRef.current.at : 0);
  void clockTick;
  const roundSeconds = (room?.durationMs ?? ROUND_DURATION_MS) / 1_000;
  const seconds = room?.phase === "playing" ? Math.max(0, Math.ceil((room.endsAt - now) / 1_000)) : roundSeconds;
  const temptationIndex = Math.floor(Math.max(0, roundSeconds - seconds) / 6) % TEMPTATIONS.length;
  const temptation = TEMPTATIONS[temptationIndex];
  const challenge = currentChallenge(room, now);
  const challengeAnswered = challenge && me?.lastChallengeSlot === challenge.slot;
  const winners = room?.players.filter((player) => room.winnerIds.includes(player.id)).map((player) => player.name) || [];

  useEffect(() => {
    const previous = previousSoundState.current;
    if (!room || !me) { previousSoundState.current = null; return; }
    if (previous) {
      if (room.phase === "playing" && (previous.phase !== "playing" || previous.round !== room.round)) sound("start");
      else if (!previous.eliminated && me.eliminated) sound("out");
      else if (previous.phase === "playing" && room.phase === "finished") sound("finish");
      else if (previous.round === room.round && (me.stars ?? 0) > previous.stars) sound("star");
    }
    previousSoundState.current = { phase: room.phase, round: room.round, eliminated: me.eliminated, stars: me.stars ?? 0 };
  }, [room?.phase, room?.round, me?.eliminated, me?.stars, sound]);

  useEffect(() => {
    if (room?.phase !== "playing") { previousSecond.current = null; return; }
    if (seconds > 0 && seconds <= 5 && previousSecond.current !== seconds) sound("tick");
    previousSecond.current = seconds;
  }, [room?.phase, seconds, sound]);

  return (
    <main className="site-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="不要按紅色按鈕首頁"><ButtonMark /><span>不要按<span className="brand-red">紅色</span>按鈕</span></a>
        <div className="header-actions"><span className="header-note"><span className="status-dot" /> 一起玩的心理戰</span><button className="header-control" type="button" onClick={toggleTheme} aria-label={`切換至${theme === "day" ? "夜晚" : "日間"}風格`}>{theme === "day" ? "☾ 夜晚" : "☼ 日間"}</button><button className="header-control" type="button" aria-pressed={soundEnabled} onClick={toggleSound}>♪ 音效{soundEnabled ? "開" : "關"}</button></div>
      </header>

      {!room && identity ? (
        <section className="reconnect-panel" role="status" aria-live="polite">
          <div className="eyebrow"><span>✦</span> 房間 {identity.code}</div>
          <h1>正在找回房間</h1>
          <p>{notice || "正在重新連線，請稍等一下。"}</p>
          <button className="secondary-button" type="button" onClick={() => reset()}>返回首頁</button>
          <small>若離線太久，可能需要重新加入房間。</small>
        </section>
      ) : !room ? (
        <section className="landing">
          <div className="intro">
            <div className="eyebrow"><span>✦</span> 一場關於自制力的挑戰</div>
            <h1>拜託，<br /><span>不要按下去。</span></h1>
            <p className="lead">一顆紅色按鈕，一群忍耐中的朋友。<br />你能撐到最後嗎？</p>
            <div className="rule-strip"><span>👥 <b>2–8 人</b></span><span>⏱ <b>30–90 秒</b></span><span>✕ <b>按下就出局</b></span></div>
            <div className="landing-button" aria-hidden="true"><span className="button-ring"><span className="red-button decorative"><span /></span></span><span className="button-caption">真的不要按喔！</span><span className="spark spark-one">✦</span><span className="spark spark-two">✳</span></div>
          </div>
          <div className="join-card">
            <span className="card-kicker">READY TO PLAY?</span>
            <h2>找朋友一起忍住</h2>
            <p>開一個房間，或用房間碼加入朋友。</p>
            <label htmlFor="name">你的暱稱</label>
            <input id="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="大家要怎麼稱呼你？" maxLength={32} autoComplete="nickname" />
            <button className="primary-button" onClick={() => enter("create")} disabled={!!busy}>{busy === "create" ? "建立中…" : "建立新房間"}<span>→</span></button>
            <div className="divider"><span>或加入朋友的房間</span></div>
            <label htmlFor="room-code">房間碼</label>
            <div className="join-row"><input id="room-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="例如 ABC234" maxLength={6} autoCapitalize="characters" /><button className="secondary-button" onClick={() => enter("join")} disabled={!!busy}>{busy === "join" ? "加入中…" : "加入"}</button></div>
            {notice && <p className="notice" role="status">{notice}</p>}
            <p className="tiny-note">不用註冊，揪朋友來一場就好。</p>
          </div>
        </section>
      ) : (
        <section className="room-page">
          <div className="room-topline"><div><div className="eyebrow"><span>✦</span> {room.phase === "waiting" ? "房間已準備好" : room.phase === "playing" ? "挑戰進行中" : "這一局結束了"}</div><h1>{room.phase === "waiting" ? "揪團忍住！" : room.phase === "playing" ? "忍住，別按。" : "結果揭曉！"}</h1></div><button className="text-button" onClick={() => action("leave")} disabled={!!busy}>離開房間 ↗</button></div>
          <div className={`room-layout ${room.phase === "playing" ? "is-playing" : ""}`}>
            <aside className="room-sidebar">
              <div className="room-code-box"><div><span className="label-small">房間碼</span><strong>{room.code}</strong></div><button className="copy-button" onClick={copyInvite}>{copied ? "已複製 ✓" : "複製邀請連結 ↗"}</button></div>
              <div className="players-heading"><h2>房間裡的朋友</h2><span>{room.players.length} / 8</span></div>
              <PlayerList room={room} selfId={identity?.playerId} />
              <div className="sidebar-hint">✦ 房間碼分享給朋友，大家就能一起玩。</div>
            </aside>
            <div className="game-panel">
              {room.phase === "waiting" ? (
                <><span className="phase-pill">準備好了嗎？</span><h2>人到齊就開始</h2><p>至少 2 人才能開始。<br />記住：按下紅色按鈕就會出局。</p><RoundSettings room={room} isHost={isHost} busy={busy} onChange={(durationMs) => action("configure", { durationMs })} /><div className="waiting-art" aria-hidden="true"><span className="button-ring"><span className="red-button decorative"><span /></span></span></div>{isHost ? <button className="primary-button start-button" disabled={!!busy || room.players.length < 2} onClick={() => action("start")}>開始挑戰 <span>→</span></button> : <div className="waiting-label"><span className="status-dot" /> 等待房主開始遊戲</div>}</>
              ) : room.phase === "playing" ? (
                <><span className="phase-pill">{me?.eliminated ? "你已出局，繼續觀戰" : "手指，請冷靜。"}</span><div className="timer" aria-label={`剩下 ${seconds} 秒`}><span>{String(seconds).padStart(2, "0")}</span><small>秒</small></div><div className="timer-track"><span style={{ width: `${(seconds / roundSeconds) * 100}%` }} /></div><p className="temptation" aria-live="polite">「{temptation.message}」</p><div className={`game-button-wrap effect-${temptationIndex % 3}`}><span className="spark spark-one">✦</span><span className="spark spark-two">✳</span><span className="button-ring"><button className="red-button" aria-label="按下紅色按鈕會立即出局" disabled={!!busy || me?.eliminated} onClick={() => action("press", { round: room.round })}><span>{temptation.label}</span></button></span></div>{me?.eliminated ? <div className="taunt-area"><p>傳個訊息，干擾還在忍的人：</p><div className="taunt-buttons">{TAUNTS.map((message) => <button key={message} disabled={!!busy} onClick={() => action("taunt", { message })}>{message}</button>)}</div></div> : <><p className="bottom-hint">按下紅色按鈕就會出局，你可以忍住的！</p>{challenge && <div className="challenge-card"><div className="challenge-heading"><span>✧ 小挑戰</span><strong>✦ {me?.stars ?? 0}</strong></div><p>找到「{challenge.target.label}」{challenge.target.symbol}</p><div className="challenge-choices">{challenge.choices.map((choice) => <button key={choice.id} aria-label={`選擇${choice.label}`} disabled={!!busy || challengeAnswered} onClick={() => action("challenge", { round: room.round, slot: challenge.slot, choice: choice.id })}><span aria-hidden="true">{choice.symbol}</span><small>{choice.label}</small></button>)}</div><span className="challenge-note" role="status">{challengeAnswered ? (me.lastChallengeCorrect ? "答對了，獲得一顆星！" : "答錯了，等等再試下一題。") : "每 10 秒換題，星星不影響勝負。"}</span></div>}</>}{room.taunts.length > 0 && <div className="latest-taunt"><strong>{room.taunts.at(-1).name}</strong>：{room.taunts.at(-1).message}</div>}</>
              ) : (
                <><span className="phase-pill">本回合結束</span><div className="result-emoji" aria-hidden="true">✺</div><h2>{winners.length ? (winners.length === 1 ? "最後的忍者！" : "一起忍住了！") : "這次沒有人留下"}</h2><p className="winners">{winners.length ? winners.join("、") : "再來一局看看？"}</p><p>恭喜每一位努力忍住的朋友。</p><RoundSettings room={room} isHost={isHost} busy={busy} onChange={(durationMs) => action("configure", { durationMs })} />{isHost ? <button className="primary-button start-button" disabled={!!busy || room.players.length < 2} onClick={() => action("start")}>再玩一次 <span>↻</span></button> : <div className="waiting-label"><span className="status-dot" /> 等待房主開始下一局</div>}</>
              )}
              {notice && <p className="notice room-notice" role="status">{notice}</p>}
            </div>
          </div>
        </section>
      )}
      <footer>一個考驗自制力的小遊戲 <span>✳</span> 和朋友一起，才好玩。</footer>
    </main>
  );
}
