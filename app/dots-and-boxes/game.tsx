"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Check, Copy, Globe, HelpCircle, LoaderCircle, Maximize2, Minimize2, RotateCcw, Users, X } from "lucide-react";
import { createDotsRoom, currentDotsPlayer, DOTS_COLORS, dotsScore, dotsSeat, dotsSeats, drawEdge, isDotsBot, joinDotsRoom, newSeed, rematchDots, resignDots, winningDotsColors, type DotsPlayer, type DotsRoom, type DotsView, type Edge, type SeatType } from "@/lib/dots";
import DotsBoard from "./board";

type Mode = "online" | "local" | "bot";
type LocalMode = "local" | "bot";
const PATH = "/dots-and-boxes";
const SAVE = "dots:local:v1";
const TOKEN = "dots:player:";
function localView(game: DotsRoom, mode: LocalMode): DotsView {
  const active = currentDotsPlayer(game);
  return { ...game, me: mode === "local" && active && !isDotsBot(active) ? active.id : game.players.find(p => !isDotsBot(p))!.id };
}
function savedGame(): { room: DotsRoom; mode: LocalMode } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE) ?? "null");
    if (saved?.mode === "local" && Array.isArray(saved.room?.players) && saved.room.players.some(isDotsBot)) return null;
    return saved && ["bot", "local"].includes(saved.mode) && saved.room?.kind === "dots" && saved.room.size === 8 && Array.isArray(saved.room.players) && saved.room.players.length >= 2 && saved.room.players.length <= 4 && Array.isArray(saved.room.edges) && saved.room.edges.length === 144 && Array.isArray(saved.room.boxes) && saved.room.boxes.length === 64 ? saved : null;
  } catch { return null; }
}
async function api(path: string, body?: object, token?: string) {
  const response = await fetch(`/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", signal: AbortSignal.timeout(12000) });
  const data = await response.json();
  if (data.room?.kind === "mini-chess" || data.kind === "mini-chess") { location.assign(`/mini-chess?room=${data.room?.code ?? path.slice(1)}`); throw new Error("Opening your Mini-chess table…"); }
  if (data.room?.kind === "twixt" || data.kind === "twixt") { location.assign(`/?room=${data.room?.code ?? path.slice(1)}`); throw new Error("Opening your Twixt table…"); }
  return { ...data, ok: response.ok, status: response.status };
}

export default function DotsAndBoxes() {
  const [room, setRoom] = useState<DotsView | null>(null);
  const [mode, setMode] = useState<Mode>("online");
  const [playMode, setPlayMode] = useState<Mode>("online");
  const [playerCount, setPlayerCount] = useState(2);
  const seats: SeatType[] = Array.from({ length: playerCount }, (_, i) => playMode === "bot" && i > 0 ? "bot" : "human");
  const [seed, setSeed] = useState(72683);
  const [joinCode, setJoinCode] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [invite, setInvite] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState("");
  const [dialog, setDialog] = useState<"rules" | "leave" | "resign" | null>(null);
  const [zoom, setZoom] = useState(false);
  const [savedMode, setSavedMode] = useState<LocalMode | null>(null);
  const gameRef = useRef<DotsRoom | null>(null);
  const roomRef = useRef<DotsView | null>(null);
  const token = useRef("");
  const busyRef = useRef(false);
  const session = useRef(0);
  const modalRef = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  roomRef.current = room;
  const accept = useCallback((next: DotsView) => setRoom(old => old && old.code === next.code && old.version > next.version ? old : next), []);

  useEffect(() => {
    let active = true;
    const epoch = session.current;
    const params = new URLSearchParams(location.search);
    setSeed(newSeed());
    const saved = savedGame();
    if (saved && saved.room.status !== "finished") setSavedMode(saved.mode);
    if (params.has("solo") || params.has("local")) {
      try {
        const wanted = params.has("solo") ? "bot" : "local";
        if (saved?.mode === wanted) {
          gameRef.current = saved.room; setMode(wanted); accept(localView(saved.room, wanted));
        }
      } catch {}
      setRestoring(false); return;
    }
    const code = params.get("room")?.toUpperCase();
    if (!code) { setRestoring(false); return; }
    setJoinCode(code); setInvite(true);
    (async () => {
      try {
        let savedToken = ""; try { savedToken = localStorage.getItem(TOKEN + code) ?? ""; } catch {}
        const data = await api(`/${encodeURIComponent(code)}`, undefined, savedToken);
        if (!active || session.current !== epoch) return;
        if (!data.ok) throw new Error(data.error);
        if (data.room && savedToken) { token.current = savedToken; setPlayerName(data.room.players.find((p: DotsPlayer) => p.id === data.room.me).name); accept(data.room); setInvite(false); }
        else if (data.full) setError("This game is full. Reopen it in the browser you joined with.");
      } catch (e) { if (active && session.current === epoch) setError((e as Error).message); }
      finally { if (active) setRestoring(false); }
    })();
    return () => { active = false; };
  }, [accept]);

  useEffect(() => {
    if (!room || mode !== "online") return;
    let active = true, polling = false;
    const code = room.code;
    const poll = async () => {
      if (document.hidden || polling || busyRef.current) return;
      polling = true;
      try {
        const data = await api(`/${code}`, undefined, token.current);
        if (!data.ok) throw new Error(data.error);
        if (active) { accept(data.room); setOffline(false); }
      } catch { if (active) setOffline(true); }
      finally { polling = false; }
    };
    const timer = setInterval(poll, 1200);
    document.addEventListener("visibilitychange", poll); window.addEventListener("online", poll);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", poll); window.removeEventListener("online", poll); };
  }, [room?.code, mode, accept]);

  useEffect(() => {
    if (!room || mode === "online") { setThinking(false); return; }
    const game = gameRef.current;
    if (!game) return;
    try { localStorage.setItem(SAVE, JSON.stringify({ mode, room: game })); } catch {}
    setSavedMode(game.status === "finished" ? null : mode);
    const bot = currentDotsPlayer(game);
    if (mode !== "bot" || game.status !== "playing" || !bot || !isDotsBot(bot)) { setThinking(false); return; }
    setThinking(true);
    const version = game.version;
    let worker: Worker;
    try { worker = new Worker("/dots-bot-worker.js"); }
    catch { setThinking(false); setError("The bot couldn’t load. Reload to try again."); return; }
    worker.onmessage = ({ data }) => {
      if (gameRef.current !== game || game.version !== version) return;
      try {
        if (!data.edge) throw new Error(data.error ?? "The bot couldn’t choose a line.");
        const claimed = drawEdge(game, bot.id, data.edge);
        setMessage(claimed ? `${bot.name} claimed ${claimed === 1 ? "a box" : "two boxes"} and goes again.` : "");
        accept(localView(game, mode));
      } catch (e) { setError((e as Error).message); }
      setThinking(false); worker.terminate();
    };
    worker.onerror = () => { setThinking(false); setError("The bot couldn’t load. Reload to try again."); worker.terminate(); };
    const timer = setTimeout(() => worker.postMessage(game), 400);
    return () => { clearTimeout(timer); worker.terminate(); };
  }, [room?.code, room?.version, mode, accept]);

  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; modalRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDialog(null);
      if (e.key !== "Tab") return;
      const elements = modalRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]');
      if (!elements?.length) return;
      const first = elements[0], last = elements[elements.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [dialog]);

  function changeMode(next: Mode) { setPlayMode(next); }
  function changeCount(count: number) { setPlayerCount(count); }
  function startLocal(next: LocalMode) {
    session.current++;
    const game = createDotsRoom(next === "bot" ? "SOLO" : "LOCAL", "human", seed, { seats });
    while (game.status === "waiting") joinDotsRoom(game, `local:${game.players.length}`);
    gameRef.current = game; setMode(next); accept(localView(game, next)); setMessage(""); setError(""); setOffline(false); setThinking(false); setInvite(false);
    history.replaceState(null, "", `${PATH}?${next === "bot" ? "solo" : "local"}=1`);
  }
  async function prepareJoin() {
    if (busyRef.current) return;
    const code = joinCode.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { setError("Enter the six-character game code."); return; }
    let savedToken = ""; try { savedToken = localStorage.getItem(TOKEN + code) ?? ""; } catch {}
    if (savedToken) { await begin(true); return; }
    const epoch = ++session.current;
    busyRef.current = true; setBusy(true); setError("");
    try {
      const data = await api(`/${code}`);
      if (session.current !== epoch) return;
      if (!data.ok) throw new Error(data.error);
      if (data.full) throw new Error("This game is full. Reopen it in the browser you joined with.");
      setJoinCode(code); setInvite(true);
      history.replaceState(null, "", `${PATH}?room=${code}`);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function begin(join = false) {
    if (busyRef.current) return;
    if (!join && playMode !== "online") { startLocal(playMode); return; }
    const code = joinCode.trim().toUpperCase();
    if (join && !/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { setError("Enter the six-character game code."); return; }
    let savedToken = ""; if (join) try { savedToken = localStorage.getItem(TOKEN + code) ?? ""; } catch {}
    const name = playerName.trim().replace(/\s+/g, " ");
    if (!savedToken && (!name || name.length > 20)) { setError("Use a name of 1–20 characters."); nameInput.current?.focus(); return; }
    const epoch = ++session.current;
    busyRef.current = true; setBusy(true); setError("");
    try {
      const data = savedToken ? await api(`/${code}`, undefined, savedToken) : await api(join ? `/${code}` : "", join ? { action: "join", name } : { kind: "dots", seed, seats, name });
      if (session.current !== epoch) return;
      if (!data.ok) throw new Error(data.error);
      token.current = data.token ?? savedToken;
      const actualName = data.room.players.find((p: DotsPlayer) => p.id === data.room.me).name;
      setPlayerName(actualName);
      try { localStorage.setItem(TOKEN + data.room.code, token.current); } catch { setError("Keep this tab open. Your browser cannot save this session."); }
      setMode("online"); accept(data.room); setInvite(false); setJoinCode(""); setMessage(""); setOffline(false);
      history.replaceState(null, "", `${PATH}?room=${data.room.code}`);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function act(action: "move" | "rematch" | "resign" | "start", edge?: Edge) {
    const current = roomRef.current;
    if (!current || busyRef.current) return;
    const epoch = session.current;
    busyRef.current = true; setBusy(true); setError("");
    try {
      if (mode !== "online" && gameRef.current) {
        const game = gameRef.current;
        if (action === "move" && edge) {
          const claimed = drawEdge(game, current.me, edge);
          setMessage(claimed ? `${mode === "local" ? current.players.find(p => p.id === current.me)!.name : "You"} claimed ${claimed === 1 ? "a box" : "two boxes"}. Go again!` : "");
        }
        if (action === "rematch") { for (const p of game.players.filter(p => !isDotsBot(p))) rematchDots(game, p.id); setMessage(""); }
        if (action === "resign") resignDots(game, current.me);
        accept(localView(game, mode)); return;
      }
      const data = await api(`/${current.code}`, { action, version: current.version, ...edge }, token.current);
      if (session.current !== epoch) return;
      if (data.room) accept(data.room);
      if (action === "start" && data.status === 409 && data.room?.status === "playing") return;
      if (!data.ok) throw new Error(data.error);
      setOffline(false);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function home() {
    session.current++; gameRef.current = null; token.current = "";
    setRoom(null); setZoom(false); setThinking(false); setError(""); setOffline(false); setMessage(""); setInvite(false); setJoinCode(""); setDialog(null);
    setSeed(newSeed()); history.replaceState(null, "", PATH);
  }
  async function copy(kind: "code" | "link") {
    if (!room) return;
    const text = kind === "code" ? room.code : `${location.origin}${PATH}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(text); setCopied(kind);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(""), 2400);
    } catch { setError(`Copy this ${kind}: ${text}`); }
  }
  const me = room?.players.find(p => p.id === room.me);
  const current = room ? currentDotsPlayer(room) : null;
  const myTurn = !!room && room.status === "playing" && !!current && !isDotsBot(current) && !current.resigned && (mode === "local" || current.id === room.me);
  const black = room?.boxes.filter(b => b === "black").length ?? 0;
  const remaining = room?.boxes.filter(b => !b).length;
  const winners = room ? winningDotsColors(room) : [];
  const openSeats = room ? dotsSeats(room).length - room.players.length : 0;
  const isHost = !!room && room.players[0]?.id === room.me;
  function nameOf(player: DotsPlayer) { return mode === "bot" && player.id === room?.me ? "You" : player.name; }
  const title = !room ? "Start a game." : room.status === "waiting" ? "Waiting for\neveryone." : room.status === "finished" ? winners.length > 1 ? "A shared victory." : winners.includes(me!.color) && mode !== "local" ? "Nicely boxed." : `${room.players.find(p => p.color === winners[0])?.name ?? "A player"} wins.` : current && isDotsBot(current) ? `${current.name}’s line.` : mode === "local" ? `${current?.name}’s turn.` : myTurn ? "Your line." : `${current?.name}’s line.`;
  const result = room?.status === "finished" ? room.players.filter(p => winners.includes(p.color)).map(nameOf).join(" & ") + (winners.length > 1 ? " share first place." : winners[0] === me?.color && mode === "bot" ? " take the round." : " takes the round.") : "";

  const nameField = <div className="dots-name-field"><label className="input-label" htmlFor="dots-player-name">YOUR NAME</label><input ref={nameInput} id="dots-player-name" name="nickname" value={playerName} onChange={e => { setPlayerName(e.target.value); setError(""); }} placeholder="What should we call you?" required maxLength={20} autoComplete="nickname" autoCapitalize="words" spellCheck={false} aria-describedby="dots-name-hint"/><span id="dots-name-hint">Shown to everyone in this game · 1–20 characters</span></div>;

  return <div className="app-shell dots-shell">
    <header className="site-header">
      <a className="dots-wordmark" href={PATH} onClick={e => { e.preventDefault(); room ? setDialog("leave") : home(); }} aria-label="Dots and Boxes home"><svg viewBox="0 0 28 28" width="27" height="27" aria-hidden="true"><path d="M5 5H23V23H5Z" stroke="currentColor" strokeWidth="2" fill="none"/>{[[5,5],[23,5],[5,23],[23,23]].map(([x,y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="3.5" fill="currentColor"/>)}</svg><span>dots <span className="dots-amp">&</span> boxes<span className="brand-dot">.</span></span></a>
      <nav className="game-switcher" aria-label="Choose game"><a href="/">Twixt</a><a href={PATH} aria-current="page">Dots & boxes</a><a href="/mini-chess">Mini-chess</a></nav>
      <button className="text-button help-button" onClick={() => setDialog("rules")}><HelpCircle size={16}/><span>How to play</span></button>
    </header>
    <main className={`game-layout dots-layout ${!room || room.status === "waiting" ? "dots-home-layout" : ""}`}>
      {room && room.status !== "waiting" && <section className="board-section" aria-label="Game area">
        <div className="board-topline"><div className="board-title"><span className={`status-dot ${room?.status === "playing" ? "live" : ""}`}/>{`ROUND ${room.round} · ${room.status === "finished" ? "COMPLETE" : `MOVE ${room.moveCount + 1}`}`}</div><div className="board-tools"><span className="board-size">8 × 8</span><button className="icon-button" aria-label={zoom ? "Fit board" : "Enlarge board"} title={zoom ? "Fit board" : "Enlarge board"} onClick={() => setZoom(!zoom)}>{zoom ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button></div></div>
        <div className={`board-scroll ${zoom ? "zoomed" : ""}`}><div className={`board-frame dots-frame ${room?.status === "playing" ? `is-playing ${room.turn}` : ""}`}><DotsBoard game={room} color={room.turn} interactive={myTurn && !busy && !offline} onDraw={edge => void act("move", edge)}/></div></div>
        <div className="board-bottomline"><span className="dots-black-key"><i/>{black} black squares · nobody’s points</span><span className="board-caption">{room ? `${remaining} BOXES TO CLAIM` : "A PATTERN. A POSSIBILITY."}</span></div>
      </section>}
      <aside className="game-panel dots-panel">
        <div className="panel-heading"><span className="eyebrow">{room ? `${dotsSeats(room).length} PLAYERS · ${mode === "online" ? "CONNECTED FROM ANYWHERE" : mode === "local" ? "ONE SCREEN. A FEW GOOD MINDS." : "A LITTLE FRIENDLY COMPETITION"}` : "A LITTLE ROOM FOR EVERYONE"}</span><h1 aria-live="polite">{title}</h1><p className="panel-description">{!room ? "2–4 players. Pick your way to play." : room.status === "waiting" ? dotsSeats(room).length > 2 ? isHost ? "Wait for everyone, or start with the players already here." : `Waiting for everyone, or for ${room.players[0].name} to start early.` : "Share the link below. The game starts when everyone is here." : room.status === "finished" ? result : "Finish a box, score a point, and go again."}</p></div>
        {!room ? <div className="start-card dots-setup-card">
          {restoring ? <div className="restoring"><LoaderCircle size={22} className="spin"/>Finding your table…</div> : invite ? <><div className="invite-heading"><span className="invite-icon"><Users size={22}/></span><div><strong>You’re invited.</strong><p>Game {joinCode}</p></div></div><form onSubmit={e => { e.preventDefault(); void begin(true); }}>{nameField}<button className="primary-button" type="submit" disabled={busy || !!error}>Take a seat<ArrowRight size={18}/></button></form><button className="text-button center-button" onClick={home}>Start your own game</button></> : <>
            <form onSubmit={e => { e.preventDefault(); void begin(); }}><div className="dots-setup-label">HOW ARE WE PLAYING?</div>
            <div className="dots-segmented dots-mode-picker" role="group" aria-label="Play mode">{(["online", "local", "bot"] as const).map(value => <button key={value} type="button" aria-pressed={playMode === value} onClick={() => changeMode(value)}>{value === "online" ? <Globe size={15}/> : value === "local" ? <Users size={15}/> : <Bot size={15}/>}<span>{value === "online" ? "Online" : value === "local" ? "Local" : "Bot"}</span></button>)}</div>
            <p className="dots-mode-description">{playMode === "online" ? "Invite friends with a link." : playMode === "local" ? "Pass one screen between players." : "You against the bots. Pick your table size."}</p>
            {playMode === "online" && nameField}
            <div className="dots-count-row"><span>Players</span><div className="dots-segmented dots-count-picker" role="group" aria-label="Number of players">{[2,3,4].map(count => <button key={count} type="button" aria-label={`${count} players`} aria-pressed={seats.length === count} onClick={() => changeCount(count)}>{count}</button>)}</div></div>
            <div className="dots-seat-list">{seats.map((_, i) => <div key={i} className={`dots-seat-row ${DOTS_COLORS[i]}`}><span className="dots-player-square"/><strong title={i === 0 && playMode === "online" ? playerName.trim() : undefined}>{i === 0 ? playMode === "online" ? playerName.trim() || "You" : "You" : `Player ${i + 1}`}</strong><span className="dots-seat-fixed">{i === 0 ? playMode === "local" ? "Person" : "Your seat" : playMode === "bot" ? <><Bot size={14}/>Bot</> : playMode === "online" ? "Friend" : "Person"}</span></div>)}</div>
            <button className="primary-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={18} className="spin"/> : <>{playMode === "online" ? "Create invite game" : "Start game"}<ArrowRight size={18}/></>}</button></form>
            <div className="or-divider"><span>already have a seat?</span></div><form onSubmit={e => { e.preventDefault(); void prepareJoin(); }}><label htmlFor="dots-code" className="input-label">JOIN WITH A CODE</label><div className="code-input"><input id="dots-code" value={joinCode} onChange={e => { setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6)); setError(""); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={6} placeholder="Enter game code"/><button aria-label="Join game with code" disabled={busy || joinCode.length !== 6}><ArrowRight size={19}/></button></div></form>
          </>}
        </div> : <>
          {room.status !== "waiting" && <div className={`dots-scores ${dotsSeats(room).length > 2 ? "dots-scores-multi" : ""}`} aria-label="Scores">{dotsSeats(room).map((_, seat) => {
            const player = room.players.find(p => dotsSeat(p) === seat);
            const color = player?.color ?? DOTS_COLORS[seat];
            return <div key={seat} className={`dots-score ${color} ${room.status === "playing" && room.turn === color ? "active" : ""} ${player?.resigned ? "resigned" : ""}`}><div><span className="dots-player-square"/><strong title={player?.name}>{player ? nameOf(player) : `Open seat ${seat + 1}`}</strong>{player && isDotsBot(player) && <Bot size={12} className="dots-bot-mark"/>}{room.status === "playing" && room.turn === color && <span className="dots-turn-dot"/>}</div><span className="dots-score-number">{player ? dotsScore(room, color) : "–"}<small>{player?.resigned ? "out" : "boxes"}</small></span></div>;
          })}</div>}
          {room.status === "waiting" ? <><div className="dots-lobby">
            <div className="dots-lobby-count" role="status"><strong>{room.players.length} of {dotsSeats(room).length}</strong><span>players joined</span></div>
            <div className="dots-lobby-progress" role="progressbar" aria-label="Players joined" aria-valuemin={0} aria-valuemax={dotsSeats(room).length} aria-valuenow={room.players.length}><span style={{ width: `${room.players.length / dotsSeats(room).length * 100}%` }}/></div>
            <div className="dots-lobby-seats" role="list" aria-label="Player seats">{dotsSeats(room).map((_, seat) => {
              const player = room.players.find(p => dotsSeat(p) === seat);
              return <div key={seat} role="listitem" className={`dots-lobby-seat ${player?.color ?? DOTS_COLORS[seat]} ${player ? "joined" : "open"}`}><span className="dots-player-square"/><strong title={player?.name}>{player ? nameOf(player) : `Player ${seat + 1}`}</strong>{player?.id === room.me && <span className="dots-you-label">you</span>}<span className="dots-lobby-seat-status">{player ? <><Check size={13}/>Joined</> : "Waiting to join"}</span></div>;
            })}</div>
          </div>{isHost && dotsSeats(room).length > 2 && <div className="dots-early-start"><button className="secondary-button" disabled={busy || offline || room.players.length < 2} aria-describedby="dots-early-start-note" onClick={() => void act("start")}>Start with joined players<ArrowRight size={16}/></button><p id="dots-early-start-note">{room.players.length < 2 ? "At least two players need to join." : `${room.players.length} players will play. The ${openSeats === 1 ? "empty seat will" : "empty seats will"} close.`}</p></div>}<div className="invite-card"><div className="invite-card-label"><Users size={15}/>{openSeats} open {openSeats === 1 ? "seat" : "seats"} for friends</div><button className="invite-code" aria-label="Copy game code" onClick={() => void copy("code")}><span>{room.code}</span>{copied === "code" ? <Check size={17}/> : <Copy size={16}/>}</button><button className="primary-button" onClick={() => void copy("link")}>{copied === "link" ? "Link copied" : "Copy invite link"}<ArrowUpRight size={18}/></button><p className="tiny-note">Everyone uses the same invite link.</p></div></> : room.status === "finished" ? <div className="finish-card"><button className="primary-button" disabled={busy || room.rematch.includes(room.me)} onClick={() => void act("rematch")}>{room.rematch.includes(room.me) ? "Waiting for the other players…" : room.rematch.length ? "Accept rematch" : "Play a fresh pattern"}<RotateCcw size={17}/></button><button className="text-button center-button" onClick={home}>Set up another game<ArrowRight size={14}/></button></div> : <div className="dots-turn-card"><div className="dots-turn-heading">{thinking ? <LoaderCircle size={17} className="spin"/> : <span className={`dots-player-square ${room.turn}`}/>}<strong>{thinking ? `${current?.name} is thinking.` : myTurn ? "Make your next line." : me?.resigned ? "You’re watching this round." : `${current?.name} is thinking.`}</strong></div><p>{myTurn ? "Tap between two dots to draw a line." : "The board updates automatically."}</p><span className="dots-scoring-note">Close the fourth side. Keep the turn.</span></div>}
          <div className="dots-room-controls"><span>{mode === "online" ? `GAME ${room.code}` : mode === "bot" ? `${room.players.length - 1} ${room.players.length === 2 ? "BOT" : "BOTS"}` : `LOCAL · ${room.players.length} PLAYERS`}</span><button className="text-button" onClick={() => setDialog("leave")}>Leave table<ArrowUpRight size={13}/></button></div>{room.status === "playing" && !me?.resigned && <button className="text-button dots-resign" disabled={busy} onClick={() => setDialog("resign")}>Resign round</button>}
        </>}
        {!room && !invite && !restoring && savedMode && <a className="text-button dots-resume" href={`${PATH}?${savedMode === "bot" ? "solo" : "local"}=1`}>Continue your saved game<ArrowRight size={14}/></a>}
        {(error || offline) && <div className="notice" role="alert">{offline ? "Reconnecting… Your board is saved." : error}<button aria-label="Dismiss message" onClick={() => setError("")}><X size={14}/></button></div>}
        <p className="dots-live-message" role="status">{message}</p>
      </aside>
    </main>
    <footer className="site-footer"><span>A LITTLE ROOM FOR EVERYONE.</span><span>Connect. Claim. Go again.</span><span>FAMILIAR RULES / FRESH PATTERNS</span></footer>
    {dialog && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDialog(null); }}><div className="modal dots-modal" role="dialog" aria-modal="true" aria-labelledby="dots-dialog-title" ref={modalRef}><button className="icon-button modal-close" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={19}/></button><span className="eyebrow">{dialog === "rules" ? "SMALL LINES. SATISFYING SQUARES." : "UNTIL THE NEXT LINE"}</span><h2 id="dots-dialog-title">{dialog === "rules" ? "Think inside the box." : dialog === "leave" ? "Step away?" : "Leave this round?"}</h2>{dialog === "rules" ? <>
      <div className="dots-rule-picture" aria-hidden="true"><svg viewBox="0 0 300 100"><path d="M35 20H95V80H35Z" fill="#e11d4825" stroke="#e11d48" strokeWidth="4"/>{[[35,20],[95,20],[35,80],[95,80]].map(([x,y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="5" fill="#252b38"/>)}<text x="135" y="48">One box. One point.</text><text x="135" y="69">And another turn.</text></svg></div>
      <div className="rule"><span>01</span><p><strong>Two to four players.</strong> Invite friends online, pass one screen between people locally, or face a table of bots in Bot mode.</p></div>
      <div className="rule"><span>02</span><p><strong>One line per turn.</strong> Connect two neighboring dots horizontally or vertically. The highlighted board border shows whose turn it is.</p></div>
      <div className="rule"><span>03</span><p><strong>The fourth side makes it yours.</strong> Finish a square to claim a point and another turn. Complete two at once to score both. Otherwise the turn passes to the next player.</p></div>
      <div className="rule"><span>04</span><p><strong>Most boxes wins.</strong> Black sections are neutral. Play until all available squares are claimed; players tied for the highest score share the win. Rematches use a fresh pattern and rotate the starting player.</p></div><button className="primary-button" onClick={() => setDialog(null)}>Let’s play<ArrowRight size={17}/></button>
    </> : <><p className="dialog-description">{dialog === "leave" ? "Your progress is saved. Reopen this game in the same browser to return to your seat." : "You’ll sit out the rest of this round. The other players keep playing; you can return for the rematch."}</p><button className="primary-button" onClick={() => { if (dialog === "leave") home(); else { void act("resign"); setDialog(null); } }}>{dialog === "leave" ? "Leave table" : "Resign round"}<ArrowRight size={17}/></button><button className="text-button center-button" onClick={() => setDialog(null)}>Keep playing</button></>}</div></div>}
  </div>;
}
