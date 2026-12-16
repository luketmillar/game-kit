"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, ArrowDownUp, ArrowRight, ArrowUpRight, Check, ChevronRight, Copy, Flag, Globe, HelpCircle, Link2, LoaderCircle, Maximize2, Minimize2, MoreHorizontal, RotateCcw, Undo2, Users, X } from "lucide-react";
import Tutorial from "./tutorial";
import { createLocalGame, rematchLocalGame, viewLocalGame } from "@/lib/local-twixt";
import Board, { coordinate } from "./board";
import { canLink, Color, Link, linkKey, Point, RoomView, samePoint, Room, createRoom, joinRoom, placePeg, swapSides, resign, requestRematch, viewRoom, BotDifficulty } from "@/lib/game";

const TUTORIAL_KEY = "twixt:tutorial:v1";
const LOCAL_KEY = "twixt:local:v1";
type Mode = "remote" | "local" | "bot";
const TOKEN_KEY = "twixt:player:";
type Modal = "tutorial" | "rules" | "leave" | "resign" | null;
function Mark({ small = false }: { small?: boolean }) {
  return <svg width={small ? 22 : 28} height={small ? 22 : 28} viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="m7 21 7-14 7 14" stroke="currentColor" strokeWidth="2.7"/><circle cx="7" cy="21" r="3.5" fill="currentColor"/><circle cx="14" cy="7" r="3.5" fill="currentColor"/><circle cx="21" cy="21" r="3.5" fill="currentColor"/></svg>;
}
function DifficultyPicker({ value, onChange }: { value: BotDifficulty; onChange: (value: BotDifficulty) => void }) {
  return <div className="bot-options"><span>Bot level</span><div className="difficulty-picker" role="group" aria-label="Bot difficulty">{(["easy", "hard"] as const).map(level => <button key={level} type="button" aria-pressed={value === level} onClick={() => onChange(level)}>{level === "easy" ? "Easy" : "Hard"}</button>)}</div></div>;
}
async function api(path: string, body?: object, token?: string) {
  const response = await fetch(`/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", signal: AbortSignal.timeout(12000) });
  const data = await response.json();
  if (data.room?.kind === "mini-chess" || data.kind === "mini-chess") { location.assign(`/mini-chess?room=${data.room?.code ?? path.slice(1)}`); throw new Error("Opening your Mini-chess table…"); }
  if (data.room?.kind === "dots" || data.kind === "dots") { location.assign(`/dots-and-boxes?room=${data.room?.code ?? path.slice(1)}`); throw new Error("Opening your Dots and Boxes table…"); }
  return { ...data, ok: response.ok, status: response.status };
}
export default function Twixt() {
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>("hard");
  const [mode, setMode] = useState<Mode>("remote");
  const [playMode, setPlayMode] = useState<Mode>("remote");
  const [savedLocal, setSavedLocal] = useState(false);
  const solo = mode === "bot";
  const local = mode === "local";
  const deviceGame = useRef<Room | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [invite, setInvite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [copied, setCopied] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [editing, setEditing] = useState(false);
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<Link[]>([]);
  const token = useRef("");
  const busyRef = useRef(false);
  const roomRef = useRef<RoomView | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const tutorialChecked = useRef(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acceptRoom = useCallback((next: RoomView) => setRoom(old => old && old.code === next.code && old.version > next.version ? old : next), []);
  roomRef.current = room;

  useEffect(() => {
    try { if (localStorage.getItem("twixt:difficulty") === "easy") setBotDifficulty("easy"); } catch {}
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null") as Room | null;
      if (saved?.kind === "twixt" && saved.code === "LOCAL" && saved.players?.length === 2 && saved.status === "playing") setSavedLocal(true);
      if (new URLSearchParams(location.search).has("local")) {
        if (saved?.kind === "twixt" && saved.code === "LOCAL" && [12, 16, 24].includes(saved.size) && saved.players?.length === 2) {
          deviceGame.current = saved; setMode("local"); setPlayMode("local"); acceptRoom(viewLocalGame(saved));
        } else setPlayMode("local");
        setRestoring(false); return;
      }
    } catch {
      if (new URLSearchParams(location.search).has("local")) { setPlayMode("local"); setRestoring(false); return; }
    }
    if (new URLSearchParams(location.search).has("solo")) {
      setPlayMode("bot");
      try { const saved = localStorage.getItem("twixt:solo"); if (saved) { const game = JSON.parse(saved) as Room; if (game.kind === "twixt" && [12, 16, 24].includes(game.size) && game.players.some(p => p.id === "bot")) { game.botDifficulty = game.botDifficulty === "easy" ? "easy" : "hard"; setBotDifficulty(game.botDifficulty); deviceGame.current = game; setMode("bot"); acceptRoom(viewRoom(game,"human")); } } } catch {}
      setRestoring(false); return;
    }
    const code = new URLSearchParams(location.search).get("room")?.toUpperCase();
    if (!code) { setRestoring(false); return; }
    setJoinCode(code); setInvite(true);
    let active = true;
    (async () => {
      try {
        let saved = "";
        try { saved = localStorage.getItem(TOKEN_KEY + code) ?? ""; } catch {}
        const data = await api(`/${encodeURIComponent(code)}`, undefined, saved);
        if (!active) return;
        if (!data.ok) throw new Error(data.error);
        if (data.room && saved) { token.current = saved; acceptRoom(data.room); setInvite(false); }
        else if (data.full) setError("This game is full. Reopen it in the browser you joined with.");
      } catch (e) { if (active) setError((e as Error).message); }
      finally { if (active) setRestoring(false); }
    })();
    return () => { active = false; };
  }, [acceptRoom]);

  useEffect(() => {
    if (restoring || modal || tutorialChecked.current) return;
    tutorialChecked.current = true;
    try { if (localStorage.getItem(TUTORIAL_KEY) === "seen") return; } catch {}
    setModal("tutorial");
  }, [restoring, modal]);

  function finishTutorial(next: Modal = null) {
    tutorialChecked.current = true;
    try { localStorage.setItem(TUTORIAL_KEY, "seen"); } catch {}
    setModal(next);
  }
  function dismissModal() {
    if (modal === "tutorial") finishTutorial();
    else setModal(null);
  }

  useEffect(() => {
    if (!room || mode !== "remote") return;
    const code = room.code;
    let active = true, polling = false;
    const poll = async () => {
      if (document.hidden || polling) return;
      polling = true;
      try { const data = await api(`/${code}`, undefined, token.current); if (!data.ok) throw new Error(data.error); if (active) { acceptRoom(data.room); setOffline(false); } }
      catch { if (active) setOffline(true); }
      finally { polling = false; }
    };
    const timer = setInterval(poll, 1200);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", poll); window.removeEventListener("online", poll); };
  }, [room?.code, mode, acceptRoom]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!local || !deviceGame.current) return;
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(deviceGame.current)); } catch {}
    setSavedLocal(deviceGame.current.status === "playing");
  }, [local, room?.code, room?.version]);

  useEffect(() => {
    const game = deviceGame.current;
    if (!solo || !game) return;
    try { localStorage.setItem("twixt:solo", JSON.stringify(game)); } catch {}
    const bot = game.players.find(p => p.id === "bot");
    if (game.status !== "playing" || game.turn !== bot?.color) { setBotThinking(false); return; }
    setBotThinking(true);
    const version = game.version;
    const worker = new Worker("/bot-worker.js");
    worker.onmessage = ({data}) => {
      if (deviceGame.current !== game || game.version !== version) return;
      if (data.point) {
        try { placePeg(game,"bot",data.point); acceptRoom(viewRoom(game,"human")); setError(""); } catch (e) { setError((e as Error).message); }
      } else setError(data.error || "The bot has no legal move.");
      setBotThinking(false); worker.terminate();
    };
    worker.onerror = () => { setBotThinking(false); setError("The bot couldn’t load. Reopen the game to retry."); worker.terminate(); };
    const timer = setTimeout(() => worker.postMessage(game), 350);
    return () => { clearTimeout(timer); worker.terminate(); };
  }, [solo, room?.version, acceptRoom]);

  useEffect(() => { setEditing(false); setAnchor(null); setRemoved([]); setAdded([]); }, [room?.code, room?.version]);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modalRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissModal();
      if (e.key === "Tab") {
        const elements = modalRef.current?.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex="0"]');
        if (!elements?.length) return;
        const first = elements[0], last = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", key); previous?.focus(); };
  }, [modal]);

  const me = room?.players.find(p => p.id === room.me);
  const friend = room?.players.find(p => p.id !== room.me);
  const color: Color = me?.color ?? "red";
  const myTurn = !!room && room.status === "playing" && room.turn === color;
  const links = useMemo(() => room ? [...room.links.filter(l => !removed.includes(linkKey(l))), ...added] : [], [room, removed, added]);
  const draftChanges = removed.length + added.length;

  function changeDifficulty(next: BotDifficulty) {
    if (next === botDifficulty) return;
    setBotDifficulty(next);
    try { localStorage.setItem("twixt:difficulty", next); } catch {}
    const game = deviceGame.current;
    if (solo && game) {
      game.botDifficulty = next; game.version++;
      acceptRoom(viewRoom(game,"human"));
    }
  }
  function beginLocal() {
    if (busyRef.current) return;
    const game = createLocalGame();
    deviceGame.current = game; setMode("local"); setOffline(false); setError(""); setInvite(false); setBotThinking(false);
    acceptRoom(viewLocalGame(game)); history.replaceState(null, "", "?local=1");
  }
  function beginSolo() {
    if (busyRef.current) return;
    const game = createRoom("SOLO", "human"); joinRoom(game,"bot","Bot"); game.botDifficulty = botDifficulty;
    deviceGame.current = game; setMode("bot"); setOffline(false); setError(""); setInvite(false);
    acceptRoom(viewRoom(game,"human")); history.replaceState(null,"","?solo=1");
  }
  async function begin(join = false) {
    if (busyRef.current) return;
    if (!join && playMode !== "remote") { if (playMode === "local") beginLocal(); else beginSolo(); return; }
    const code = joinCode.trim().toUpperCase();
    if (join && !/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { setError("Enter the six-character code from your friend."); return; }
    busyRef.current = true; setBusy(true); setError("");
    try {
      let saved = "";
      if (join) try { saved = localStorage.getItem(TOKEN_KEY + code) ?? ""; } catch {}
      if (join && !saved) { const info = await api(`/${code}`); if (!info.ok) throw new Error(info.error); }
      const data = saved ? await api(`/${code}`, undefined, saved) : await api(join ? `/${code}` : "", join ? { action: "join" } : {});
      if (!data.ok) throw new Error(data.error);
      token.current = data.token ?? saved;
      try { localStorage.setItem(TOKEN_KEY + data.room.code, token.current); } catch { setError("Keep this tab open. Your browser cannot save this session."); }
      setMode("remote"); deviceGame.current = null; acceptRoom(data.room); setInvite(false); setJoinCode("");
      history.replaceState(null, "", `?room=${data.room.code}`);
    } catch (e) { setError((e as Error).message || "Could not connect. Try again."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function act(action: string, extra: object = {}) {
    const current = roomRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    try {
      if (local && deviceGame.current) {
        const game = deviceGame.current;
        if (action === "move") placePeg(game, current.me, extra as Point);
        if (action === "swap") swapSides(game, current.me);
        if (action === "resign") resign(game, current.me);
        if (action === "rematch") rematchLocalGame(game);
        acceptRoom(viewLocalGame(game)); return;
      }
      if (solo && deviceGame.current) {
        const game = deviceGame.current;
        if (action === "move") placePeg(game,"human",extra as Point);
        if (action === "swap") swapSides(game,"human");
        if (action === "resign") resign(game,"human");
        if (action === "rematch") { requestRematch(game,"human"); requestRematch(game,"bot"); }
        acceptRoom(viewRoom(game,"human")); return;
      }
      const data = await api(`/${current.code}`, { action, version: current.version, ...extra }, token.current);
      if (data.room) acceptRoom(data.room);
      if (!data.ok) throw new Error(data.error);
      setOffline(false);
    } catch (e) { setError((e as Error).message || "Could not connect. Try again."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function place(point: Point) { if (myTurn && !editing && !offline) void act("move", { ...point, removeLinks: removed, addLinks: added.map(({ a, b }) => ({ a, b })) }); }
  async function copy(kind: "link" | "code") {
    if (!room) return;
    const value = kind === "code" ? room.code : `${location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(value); setCopied(kind);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(""), 2400);
    } catch { setError(`Copy this ${kind}: ${value}`); }
  }
  function home() {
    setMode("remote"); deviceGame.current = null; setBotThinking(false); setOffline(false);
    setRoom(null); token.current = ""; setInvite(false); setJoinCode(""); setError(""); setZoom(false); setMenu(false); history.replaceState(null, "", "/"); setModal(null);
  }
  function toggleLink(link: Link) {
    const key = linkKey(link);
    if (added.some(l => linkKey(l) === key)) setAdded(added.filter(l => linkKey(l) !== key));
    else setRemoved([...removed, key]);
    setAnchor(null);
  }
  function selectPeg(p: Point) {
    if (!anchor) { setAnchor(p); return; }
    if (samePoint(anchor, p)) { setAnchor(null); return; }
    const existing = links.find(l => linkKey(l) === linkKey({ a: anchor, b: p }));
    if (existing) toggleLink(existing);
    else if (room && canLink(room.pegs, links, anchor, p, color, room.size)) {
      const link = { a: anchor, b: p, color }, key = linkKey(link);
      if (removed.includes(key)) setRemoved(removed.filter(k => k !== key));
      else setAdded([...added, link]);
      setAnchor(null); setError("");
    } else { setError("Choose a friendly peg a knight’s move away, with no crossing link."); setAnchor(p); }
  }
  const opponent = local ? friend?.name ?? "Player 2" : solo ? "The bot" : "Your friend";
  const won = room?.status === "finished" && room.winner === color;
  const status = !room ? "A meeting of minds." : room.status === "waiting" ? "Better with a friend." : room.status === "finished" ? room.winner === null ? "A game well played." : local ? `${room.players.find(p => p.color === room.winner)?.name} wins.` : won ? "Beautifully connected." : "A worthy opponent." : local ? `${me?.name}’s move.` : myTurn ? "Your move." : "Their move.";

  return <div className="app-shell twixt-shell">
    <header className="site-header">
      <button className="wordmark" onClick={() => room ? setModal("leave") : home()} aria-label="Twixt home"><Mark/><span>twixt<span className="brand-dot">.</span></span></button>
      <nav className="game-switcher" aria-label="Choose game"><a href="/" aria-current="page">Twixt</a><a href="/dots-and-boxes">Dots & boxes</a><a href="/mini-chess">Mini-chess</a></nav>
      <button className="text-button help-button" onClick={() => setModal("tutorial")}><HelpCircle size={16}/><span>How to play</span></button>
    </header>

    <main className={`game-layout ${!room ? "twixt-home-layout" : ""}`}>
      {room && <section className="board-section" aria-label="Game area">
        <div className="board-topline"><div className="board-title"><span className={`status-dot ${room.status === "playing" ? "live" : ""}`}/>{room.status === "waiting" ? "YOUR TABLE IS READY" : room.status === "finished" ? `ROUND ${room.round} · COMPLETE` : `ROUND ${room.round} · MOVE ${room.moveCount + 1}`}</div><div className="board-tools"><span className="board-size">{room.size} × {room.size}</span><button className="icon-button" onClick={() => setZoom(!zoom)} aria-label={zoom ? "Fit board" : "Enlarge board"} title={zoom ? "Fit board" : "Enlarge board"}>{zoom ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button></div></div>
        <div className={`board-scroll ${zoom ? "zoomed" : ""}`}><div className="board-frame">
          <Board key={`${room.code}:${color}`} room={{ ...room, links }} color={color} interactive={myTurn && !busy && !offline} onPlace={place} editing={editing} onPeg={selectPeg} onLink={toggleLink} anchor={anchor}/>
        </div></div>
        <div className="board-bottomline"><span className={`orientation ${color}`}><ArrowDownUp size={14}/>{local ? `${me?.name}’s sides. Top to bottom.` : "Your sides. Your perspective."}</span><span className="board-caption">{room.lastMove ? `LAST PEG · ${coordinate(room.lastMove)}` : "MAKE A CONNECTION"}</span></div>
      </section>}

      <aside className="game-panel" ref={cardRef}>
        {room ? <div className="panel-heading"><span className="eyebrow">{!room ? "THE TWO-PLAYER CONNECTION GAME" : room.status === "waiting" ? "AN OPEN INVITATION" : room.status === "finished" ? "UNTIL THE NEXT ONE" : myTurn ? "TAKE YOUR TIME. FIND YOUR LINE." : "A LITTLE PATIENCE. A LITTLE STRATEGY."}</span><h1 aria-live="polite">{status}</h1><p className="panel-description">{!room ? "A peg. A link. A way across." : room.status === "waiting" ? "Send an invite. Let the thinking begin." : room.status === "finished" ? room.winner === null ? "Every route has its match." : local ? "A connection worth celebrating." : won ? "You found your way across." : "Every game is a fresh perspective." : editing ? "Refine your links, then place a peg." : local ? "Connect top to bottom. Pass the screen after your move." : myTurn ? "Connect your top and bottom edges." : "Your next connection is worth the wait."}</p></div> : <h1 className="twixt-home-title">Play Twixt</h1>}

        {!room ? <div className="start-card">
          {restoring ? <div className="restoring"><LoaderCircle className="spin" size={22}/><span>Finding your table…</span></div> : invite ? <><div className="invite-heading"><span className="invite-icon"><Users size={22}/></span><div><strong>You’re invited.</strong><p>Game {joinCode}</p></div></div><button className="primary-button" disabled={busy || !!error} onClick={() => void begin(true)}>{busy ? <LoaderCircle size={18} className="spin"/> : <>Take a seat<ArrowRight size={18}/></>}</button><button className="text-button center-button" onClick={() => { setInvite(false); setError(""); setJoinCode(""); history.replaceState(null, "", "/"); }}>Start your own game</button></> : <><div className="twixt-mode-picker" role="group" aria-label="Play mode">{(["remote", "local", "bot"] as const).map(value => <button key={value} aria-pressed={playMode === value} disabled={busy} onClick={() => setPlayMode(value)}>{value === "remote" ? <Globe size={17}/> : value === "local" ? <Users size={17}/> : <Bot size={17}/>}<span>{value === "remote" ? "Online" : value === "local" ? "Local" : "Bot"}</span></button>)}</div><p className="twixt-mode-description">{playMode === "remote" ? "Invite a friend with a link or code." : playMode === "local" ? "Two players. One screen. Take turns." : "You against the bot. Choose your level."}</p>{playMode === "bot" && <div className="twixt-setup-difficulty"><DifficultyPicker value={botDifficulty} onChange={changeDifficulty}/></div>}<button className="primary-button" disabled={busy} onClick={() => void begin()}>{busy ? <LoaderCircle size={18} className="spin"/> : <>{playMode === "remote" ? "Create invite game" : playMode === "local" ? "Start local game" : "Play the bot"}<ArrowRight size={18}/></>}</button>{playMode === "local" && savedLocal && <a className="text-button center-button twixt-resume" href="/?local=1">Resume local game<RotateCcw size={13}/></a>}{playMode === "remote" && <><div className="or-divider"><span>or pull up a chair</span></div><form onSubmit={e => { e.preventDefault(); void begin(true); }}><label htmlFor="game-code" className="input-label">HAVE A CODE?</label><div className="code-input"><input id="game-code" value={joinCode} onChange={e => { setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6)); setError(""); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Enter game code" maxLength={6}/><button type="submit" aria-label="Join game with code" disabled={busy || joinCode.length !== 6}><ArrowRight size={19}/></button></div></form></>}</>}
        </div> : <>
          {solo && <div className="in-game-difficulty"><DifficultyPicker value={botDifficulty} onChange={changeDifficulty}/></div>}
          <div className="players-card">
            {(local ? room.players : [me, friend]).map((player, index) => {
              const piece = player?.color ?? (color === "red" ? "blue" : "red");
              const active = room.status === "playing" && room.turn === piece;
              return <div className="player-seat" key={player?.id ?? "open"}>{index > 0 && <div className="players-divider"/>}<div className={`player-row ${piece} ${active ? "active" : ""}`}><span className={`player-piece ${piece} ${!player ? "empty-piece" : ""}`}/><div><strong>{local ? player?.name : player?.id === room.me ? "You" : player ? opponent : "Open seat"}<span className="player-tag">{piece === "red" ? "ROSE" : "BLUE"}</span></strong><span className="player-caption">{!player ? "Waiting to join" : room.status === "finished" ? room.winner === piece ? "Winner" : "Well played" : active ? local ? "Your turn" : player.id === room.me ? "Your turn" : "Thinking…" : local ? "Up next" : player.id === room.me ? "Top ↕ bottom" : "Left ↔ right"}</span></div>{player ? <span className="player-count">{room.pegs.filter(p => p.color === piece).length}<span>pegs</span></span> : <Users size={17} className="muted"/>}{active && <span className="turn-indicator"/>}</div></div>;
            })}
          </div>
          {room.status === "waiting" ? <div className="invite-card"><div className="invite-card-label"><Link2 size={15}/><span>A seat for someone you know</span></div><button className="invite-code" onClick={() => void copy("code")} aria-label="Copy game code"><span>{room.code}</span>{copied === "code" ? <Check size={17}/> : <Copy size={16}/>}</button><button className="primary-button" onClick={() => void copy("link")}>{copied === "link" ? <><Check size={17}/>Link copied</> : <>Copy invite link<ArrowUpRight size={18}/></>}</button><p className="tiny-note">Share the link or the six-character code.</p></div> : room.status === "finished" ? <div className="finish-card"><div className="finish-mark"><Mark/></div><button className="primary-button" disabled={busy || room.rematch.includes(room.me)} onClick={() => void act("rematch")}>{busy ? <LoaderCircle className="spin" size={18}/> : room.rematch.includes(room.me) ? <>Waiting for your friend<span className="waiting-dots">…</span></> : <>{room.rematch.length ? "Accept rematch" : "Play again"}<RotateCcw size={17}/></>}</button><button className="text-button center-button" onClick={home}>{solo || local ? "Choose another game" : "Find a new opponent"}<ArrowRight size={14}/></button></div> : <div className="move-card">
            {myTurn ? <><div className="move-prompt"><span className={`mini-peg ${color}`}/><div><strong>{busy ? "Placing your peg…" : editing ? "Make a little room." : "Where to next?"}</strong><span>{editing ? "Tap a link to remove. Tap two pegs to link." : "Tap an empty hole to place a peg."}</span></div>{busy && <LoaderCircle className="spin" size={18}/>}</div>{room.moveCount === 1 && !room.swapped && color === "blue" && <button className="secondary-button" disabled={busy || offline} onClick={() => void act("swap")}><ArrowDownUp size={15}/>Swap sides<span className="swap-label">PIE RULE</span></button>}<div className="edit-links-row"><button className={`text-button ${editing ? "selected-tool" : ""}`} onClick={() => { setEditing(!editing); setAnchor(null); setError(""); }} disabled={busy || !room.pegs.some(p => p.color === color)}><Link2 size={14}/>{editing ? "Done editing" : "Edit links"}{draftChanges > 0 && <span className="draft-count">{draftChanges}</span>}</button>{draftChanges > 0 && <button className="icon-button" aria-label="Reset link edits" title="Reset link edits" onClick={() => { setAdded([]); setRemoved([]); setAnchor(null); }}><Undo2 size={14}/></button>}</div></> : <div className="waiting-turn"><div className="thinking-symbol"><span/><span/><span/></div><strong>{solo && botThinking ? "The bot is thinking." : "A moment to think ahead."}</strong><span>The board updates automatically.</span></div>}
          </div>}
          <div className="room-utility"><button className="text-button" onClick={() => { if (mode === "remote") void copy("code"); }}>{copied ? <Check size={12}/> : <span className={`connection-dot ${offline ? "offline" : ""}`}/>}<span role="status">{local ? "LOCAL · 2 PLAYERS" : solo ? `YOU vs BOT · ${botDifficulty.toUpperCase()}` : copied === "link" ? "INVITE LINK COPIED" : copied === "code" ? "GAME CODE COPIED" : `GAME ${room.code}`}</span></button><div className="menu-wrap"><button className="icon-button" aria-label="Game options" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={19}/></button>{menu && <><button className="menu-backdrop" aria-label="Close game options" onClick={() => setMenu(false)}/><div className="options-menu">{mode === "remote" && <button onClick={() => { void copy("link"); setMenu(false); }}><Copy size={14}/>Copy game link</button>}<button onClick={() => { setModal("leave"); setMenu(false); }}><ArrowUpRight size={14}/>Leave table</button>{room.status === "playing" && <button onClick={() => { setModal("resign"); setMenu(false); }}><Flag size={14}/>Resign game</button>}</div></>}</div></div>
        </>}

        {(error || offline) && <div className="notice" role="status">{offline ? "Reconnecting… Your board is saved." : error}{error && !offline && <button onClick={() => setError("")} aria-label="Dismiss message"><X size={13}/></button>}</div>}
        {room && <div className="little-lesson"><div className="lesson-diagram"><svg viewBox="0 0 58 44" aria-hidden="true"><g fill="#cbd2de">{[0, 1, 2].flatMap(x => [0, 1].map(y => <circle key={`${x}${y}`} cx={13+x*16} cy={13+y*18} r="2"/>))}</g><path d="m13 31 32-18" stroke="var(--red)" strokeWidth="2.5"/><circle cx="13" cy="31" r="4.5" fill="var(--red)"/><circle cx="45" cy="13" r="4.5" fill="var(--red)"/></svg></div><p>Two over. One across.<br/><span>Small moves. Long connections.</span></p><button className="icon-button" aria-label="Learn how links work" onClick={() => setModal("rules")}><ChevronRight size={16}/></button></div>}
      </aside>
    </main>
    <footer className="site-footer"><span>A QUIET GAME FOR TWO.</span><span>Connect. Consider. Repeat.</span><span>AN ALEX RANDOLPH ORIGINAL <span className="footer-year">/ 1962</span></span></footer>

    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) dismissModal(); }}><div className={`modal ${modal === "tutorial" ? "tutorial-modal" : modal === "rules" ? "rules-modal" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={modalRef}><button className="icon-button modal-close" onClick={dismissModal} aria-label="Close dialog"><X size={19}/></button>{modal === "tutorial" ? <Tutorial color={color} onFinish={() => finishTutorial()} onRules={() => finishTutorial("rules")}/> : modal === "rules" ? <><span className="eyebrow">A MINUTE TO LEARN. A LIFETIME TO MASTER.</span><h2 id="modal-title">Find your way across.</h2><div className="rules-visual"><svg viewBox="0 0 300 110" aria-hidden="true"><path d="M35 12H265M35 98H265" stroke="var(--red)" strokeWidth="2"/><path d="m112 12 16 28 32 14 16 28-32 16" stroke="var(--red)" strokeWidth="3" fill="none"/>{[[112,12],[128,40],[160,54],[176,82],[144,98]].map(([x,y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="6" fill="var(--red)"/>)}<path d="m55 65 28-14 16 28" stroke="var(--blue)" strokeWidth="3" fill="none"/>{[[55,65],[83,51],[99,79]].map(([x,y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="6" fill="var(--blue)"/>)}</svg></div><div className="rule"><span>01</span><p><strong>One peg per turn.</strong> Join your top and bottom edges. Your friend connects left and right. Their edge rows are off limits.</p></div><div className="rule"><span>02</span><p><strong>Two over, one across.</strong> Friendly pegs a knight’s move apart link automatically. Links can’t cross. Edit your own links before placing a peg.</p></div><div className="rule"><span>03</span><p><strong>First connection wins.</strong> Make an unbroken linked path between your edges. After the opening peg, the second player may swap sides.</p></div><button className="primary-button" onClick={() => setModal(null)}>Let’s play<ArrowRight size={17}/></button><a className="rules-source" href="https://www.hexwiki.net/index.php/Twixt" target="_blank" rel="noreferrer">The classic rules<ArrowUpRight size={11}/></a></> : <><span className="eyebrow">{modal === "leave" ? "SAME TABLE, WHENEVER YOU’RE READY" : "UNTIL THE NEXT GAME"}</span><h2 id="modal-title">{modal === "leave" ? "Step away?" : "Call this one?"}</h2><p className="dialog-description">{modal === "leave" ? "Your game stays here. Reopen it in this browser to return to your seat." : local ? `${me?.name} resigns. ${friend?.name} wins this round.` : "Your opponent wins this round. You can play again."}</p><button className="primary-button" onClick={() => { if (modal === "leave") home(); else { void act("resign"); setModal(null); } }}>{modal === "leave" ? "Leave table" : "Resign game"}<ArrowRight size={17}/></button><button className="text-button center-button" onClick={() => setModal(null)}>Keep playing</button></>}</div></div>}
  </div>;
}
