"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Check, Copy, Flag, Globe, HelpCircle, LoaderCircle, RotateCcw, Users, X } from "lucide-react";
import { canClaimDraw, claimChessDraw, createChessRoom, inCheck, joinChessRoom, moveChess, opposite, PIECE_NAMES, PROMOTIONS, rematchChess, resignChess, type ChessMove, type ChessRoom, type ChessView } from "@/lib/mini-chess";
import ChessBoard, { ChessPiece } from "./board";
import "./mini-chess.css";

type Mode = "online" | "local" | "bot";
type Saved = { mode: "local" | "bot"; room: ChessRoom };
const PATH = "/mini-chess", SAVE = "mini-chess:local:v1", TOKEN = "mini-chess:player:";
function localView(room: ChessRoom, mode: Mode): ChessView { return { ...room, me: mode === "local" ? room.players.find(p => p.color === room.turn)!.id : "human" }; }
function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE) ?? "null");
    if (!saved || !["local", "bot"].includes(saved.mode) || saved.room?.kind !== "mini-chess" || saved.room.board?.length !== 25 || saved.room.players?.length !== 2 || !Array.isArray(saved.room.positions) || !Array.isArray(saved.room.moves)) return null;
    return saved;
  } catch { return null; }
}
async function api(path: string, body?: object, token?: string) {
  const response = await fetch(`/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", signal: AbortSignal.timeout(12000) });
  const data = await response.json();
  const kind = data.room?.kind ?? data.kind;
  if (kind && kind !== "mini-chess") {
    location.assign(`${kind === "dots" ? "/dots-and-boxes" : "/"}?room=${data.room?.code ?? path.slice(1)}`);
    throw new Error("Opening your game…");
  }
  return { ...data, ok: response.ok };
}

export default function MiniChess() {
  const [room, setRoom] = useState<ChessView | null>(null);
  const [mode, setMode] = useState<Mode>("online");
  const [playMode, setPlayMode] = useState<Mode>("online");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [modal, setModal] = useState<"rules" | "resign" | "leave" | "promotion" | null>(null);
  const [promotion, setPromotion] = useState<ChessMove | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const game = useRef<ChessRoom | null>(null);
  const current = useRef<ChessView | null>(null);
  const token = useRef("");
  const lock = useRef(false);
  const session = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  current.current = room;
  const accept = useCallback((next: ChessView) => setRoom(old => old?.code === next.code && old.version > next.version ? old : next), []);

  useEffect(() => {
    let active = true;
    const epoch = session.current, params = new URLSearchParams(location.search), stored = readSaved();
    setSaved(stored);
    const wanted = params.has("solo") ? "bot" : params.has("local") ? "local" : null;
    if (wanted) {
      setPlayMode(wanted);
      if (stored?.mode === wanted) { game.current = stored.room; setMode(wanted); accept(localView(stored.room, wanted)); }
      setRestoring(false); return;
    }
    const roomCode = params.get("room")?.toUpperCase();
    if (!roomCode) { setRestoring(false); return; }
    setCode(roomCode); setInvite(true);
    (async () => {
      try {
        let storedToken = ""; try { storedToken = localStorage.getItem(TOKEN + roomCode) ?? ""; } catch {}
        let data = await api(`/${encodeURIComponent(roomCode)}`, undefined, storedToken);
        if (!active || session.current !== epoch) return;
        if (!data.ok && storedToken) { storedToken = ""; data = await api(`/${encodeURIComponent(roomCode)}`); }
        if (!active || session.current !== epoch) return;
        if (!data.ok) throw new Error(data.error);
        if (data.room && storedToken) { token.current = storedToken; accept(data.room); setInvite(false); }
        else if (data.full) setError("This game is full. Reopen it in the browser you joined with.");
      } catch (e) { if (active && session.current === epoch) setError((e as Error).message); }
      finally { if (active) setRestoring(false); }
    })();
    return () => { active = false; };
  }, [accept]);

  useEffect(() => {
    if (!room || mode !== "online") return;
    let active = true, polling = false;
    const poll = async () => {
      if (document.hidden || polling || lock.current) return;
      polling = true;
      try { const data = await api(`/${room.code}`, undefined, token.current); if (!data.ok) throw new Error(data.error); if (active) { accept(data.room); setOffline(false); } }
      catch { if (active) setOffline(true); }
      finally { polling = false; }
    };
    const interval = setInterval(poll, 1200);
    document.addEventListener("visibilitychange", poll); window.addEventListener("online", poll);
    return () => { active = false; clearInterval(interval); document.removeEventListener("visibilitychange", poll); window.removeEventListener("online", poll); };
  }, [room?.code, mode, accept]);

  useEffect(() => {
    if (!room || mode === "online" || !game.current) return;
    const local = game.current;
    try { localStorage.setItem(SAVE, JSON.stringify({ mode, room: local })); } catch {}
    setSaved({ mode, room: local });
    if (mode !== "bot" || local.status !== "playing" || local.players.find(p => p.color === local.turn)?.id !== "bot") { setThinking(false); return; }
    setThinking(true);
    if (canClaimDraw(local)) { claimChessDraw(local, "bot"); accept(localView(local, mode)); setThinking(false); return; }
    let worker: Worker;
    try { worker = new Worker("/chess-bot-worker.js"); }
    catch { setThinking(false); setError("The bot couldn’t load. Reload to try again."); return; }
    worker.onmessage = ({ data }) => {
      if (game.current !== local) return;
      try { if (!data.move) throw new Error(data.error ?? "The bot couldn’t choose a move."); moveChess(local, "bot", data.move); accept(localView(local, mode)); }
      catch (e) { setError((e as Error).message); }
      setThinking(false); worker.terminate();
    };
    worker.onerror = () => { setThinking(false); setError("The bot couldn’t load. Reload to try again."); worker.terminate(); };
    const timer = setTimeout(() => worker.postMessage(local), 300);
    return () => { clearTimeout(timer); worker.terminate(); };
  }, [room?.code, room?.version, mode, accept]);

  useEffect(() => {
    const element = dialog.current;
    if (modal && !element?.open) element?.showModal();
    else if (!modal && element?.open) element.close();
    if (!modal) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [modal]);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  function startLocal(next: "local" | "bot", resume = false) {
    session.current++;
    const local = resume && saved?.mode === next ? saved.room : createChessRoom(next === "bot" ? "SOLO" : "LOCAL", "human", next === "bot" ? "You" : "Player 1");
    if (local.status === "waiting") joinChessRoom(local, next === "bot" ? "bot" : "second", next === "bot" ? "Bot" : "Player 2");
    game.current = local; setMode(next); accept(localView(local, next)); setError(""); setOffline(false); setThinking(false); setInvite(false);
    history.replaceState(null, "", `${PATH}?${next === "bot" ? "solo" : "local"}=1`);
  }
  async function begin(join = false) {
    if (lock.current) return;
    if (!join && playMode !== "online") { startLocal(playMode); return; }
    const roomCode = code.trim().toUpperCase();
    if (join && !/^[A-HJ-NP-Z2-9]{6}$/.test(roomCode)) { setError("Enter the six-character game code."); return; }
    let storedToken = ""; if (join) try { storedToken = localStorage.getItem(TOKEN + roomCode) ?? ""; } catch {}
    if (!storedToken && (!name.trim() || name.trim().length > 20)) { setError("Use a name of 1–20 characters."); return; }
    const epoch = ++session.current;
    lock.current = true; setBusy(true); setError("");
    try {
      const data = storedToken ? await api(`/${roomCode}`, undefined, storedToken) : await api(join ? `/${roomCode}` : "", join ? { action: "join", name: name.trim() } : { kind: "mini-chess", name: name.trim() });
      if (session.current !== epoch) return;
      if (!data.ok) throw new Error(data.error);
      token.current = data.token ?? storedToken;
      try { localStorage.setItem(TOKEN + data.room.code, token.current); } catch { setError("Keep this tab open. Your browser cannot save this session."); }
      game.current = null; setMode("online"); accept(data.room); setInvite(false); setOffline(false);
      history.replaceState(null, "", `${PATH}?room=${data.room.code}`);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function prepareJoin() {
    if (lock.current) return;
    const roomCode = code.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(roomCode)) { setError("Enter the six-character game code."); return; }
    lock.current = true; setBusy(true); setError("");
    const epoch = ++session.current;
    try {
      let storedToken = ""; try { storedToken = localStorage.getItem(TOKEN + roomCode) ?? ""; } catch {}
      const data = await api(`/${roomCode}`, undefined, storedToken);
      if (session.current !== epoch) return;
      if (!data.ok) throw new Error(data.error);
      if (data.room) { token.current = storedToken; setMode("online"); accept(data.room); setInvite(false); }
      else { if (data.full) throw new Error("This game is full. Reopen it in the browser you joined with."); setInvite(true); }
      history.replaceState(null, "", `${PATH}?room=${roomCode}`);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function act(action: "move" | "resign" | "rematch" | "draw", move?: ChessMove) {
    const view = current.current;
    if (!view || lock.current) return;
    const epoch = session.current;
    lock.current = true; setBusy(true); setError("");
    try {
      if (mode !== "online" && game.current) {
        const local = game.current;
        if (action === "move" && move) moveChess(local, view.me, move);
        if (action === "resign") resignChess(local, view.me);
        if (action === "draw") claimChessDraw(local, view.me);
        if (action === "rematch") for (const player of local.players) rematchChess(local, player.id);
        accept(localView(local, mode)); return;
      }
      const data = await api(`/${view.code}`, { action, version: view.version, ...move }, token.current);
      if (session.current !== epoch) return;
      if (data.room) accept(data.room);
      if (!data.ok) throw new Error(data.error);
      setOffline(false);
    } catch (e) { if (session.current === epoch) setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  function home() {
    session.current++; game.current = null; token.current = "";
    setRoom(null); setModal(null); setPromotion(null); setThinking(false); setError(""); setOffline(false); setInvite(false); setCode("");
    history.replaceState(null, "", PATH);
  }
  async function copy(kind: "code" | "link") {
    if (!room) return;
    const value = kind === "code" ? room.code : `${location.origin}${PATH}?room=${room.code}`;
    try { await navigator.clipboard.writeText(value); setCopied(kind); if (copyTimer.current) clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(""), 2400); }
    catch { setError(`Copy this ${kind}: ${value}`); }
  }
  function selectMove(move: ChessMove) {
    if (move.promotion) { setPromotion(move); setModal("promotion"); }
    else void act("move", move);
  }
  const me = room?.players.find(p => p.id === room.me);
  const turn = room?.players.find(p => p.color === room.turn);
  const bottomColor = (mode === "local" ? room?.turn : me?.color) ?? "white";
  const flipped = bottomColor === "black";
  const myTurn = !!room && room.status === "playing" && (mode === "local" || me?.color === room.turn);
  const checked = !!room && inCheck(room);
  const title = !room ? "Small board.\nBig possibilities." : room.status === "waiting" ? "A seat for\na good rival." : room.status === "finished" ? room.winner ? `${room.players.find(p => p.color === room.winner)?.name} wins.` : "An even match." : checked ? "Check." : thinking ? "A little thinking." : myTurn ? mode === "local" ? `${turn?.name}’s move.` : "Your move." : `${turn?.name}’s move.`;
  const nameField = <div className="dots-name-field"><label htmlFor="chess-name" className="input-label">YOUR NAME</label><input id="chess-name" value={name} onChange={e => { setName(e.target.value); setError(""); }} placeholder="What should we call you?" required maxLength={20} autoComplete="nickname"/><span>Shown to your opponent · 1–20 characters</span></div>;
  return <div className="app-shell dots-shell chess-shell">
    <header className="site-header"><a className="dots-wordmark" href={PATH} onClick={e => { e.preventDefault(); room ? setModal("leave") : home(); }} aria-label="Mini-chess home"><ChessPiece piece={{ type: "knight", color: "black" }}/><span>mini-chess<span className="brand-dot">.</span></span></a><nav className="game-switcher" aria-label="Choose game"><a href="/">Twixt</a><a href="/dots-and-boxes">Dots & boxes</a><a href={PATH} aria-current="page">Mini-chess</a></nav><button className="text-button help-button" onClick={() => setModal("rules")}><HelpCircle size={16}/><span>How to play</span></button></header>
    <main className={`game-layout dots-layout chess-layout ${!room || room.status === "waiting" ? "dots-home-layout" : ""}`}>
      {room && room.status !== "waiting" && <section className="board-section" aria-label="Game area"><div className="board-topline"><span className="board-title"><span className={`status-dot ${room.status === "playing" ? "live" : ""}`}/>ROUND {room.round} · {room.status === "finished" ? "COMPLETE" : `MOVE ${Math.floor(room.moveCount / 2) + 1}`}</span><div className="board-tools"><span className="board-size">5 × 5</span></div></div><ChessBoard game={room} interactive={myTurn && !busy && !offline && !thinking} flipped={flipped} onMove={selectMove}/>{room.status === "finished" && <div className="chess-rematch"><button className="primary-button" disabled={busy || room.rematch.includes(room.me)} onClick={() => void act("rematch")}>{room.rematch.includes(room.me) ? "Waiting for your friend…" : room.rematch.length ? "Accept rematch" : "Play again"}<RotateCcw size={17}/></button></div>}<div className="board-bottomline"><span className="orientation">{flipped ? "Black" : "White"} at the bottom</span><span className="board-caption">A LITTLE ROOM FOR STRATEGY.</span></div></section>}
      <aside className="game-panel dots-panel"><div className="panel-heading"><span className="eyebrow">{room ? `TWO PLAYERS · ${mode === "online" ? "CONNECTED FROM ANYWHERE" : mode === "bot" ? "A LITTLE FRIENDLY COMPETITION" : "ONE SCREEN. TWO GOOD MINDS."}` : "ALL THE CHESS. A LITTLE LESS SPACE."}</span><h1 aria-live="polite">{title}</h1><p className="panel-description">{!room ? "Five by five. The familiar pieces. Your next good move." : room.status === "waiting" ? "Share your invite. White moves first when your friend joins." : room.status === "finished" ? `${room.reason}${room.winner ? ". A game well played." : ". This round is a draw."}` : checked ? `${turn?.name}’s king is under attack. Move out of check.` : "Choose a piece, then one of its highlighted squares."}</p></div>
        {!room ? <div className="start-card dots-setup-card">{restoring ? <div className="restoring"><LoaderCircle size={22} className="spin"/>Finding your table…</div> : invite ? <><div className="invite-heading"><Users size={22}/><div><strong>You’re invited.</strong><p>Mini-chess · {code}</p></div></div><form onSubmit={e => { e.preventDefault(); void begin(true); }}>{nameField}<button className="primary-button" disabled={busy}>Take a seat<ArrowRight size={18}/></button></form><button className="text-button center-button" onClick={home}>Start your own game</button></> : <><form onSubmit={e => { e.preventDefault(); void begin(); }}><div className="dots-setup-label">HOW ARE WE PLAYING?</div><div className="dots-segmented dots-mode-picker" role="group" aria-label="Play mode">{(["online", "local", "bot"] as const).map(value => <button key={value} type="button" aria-pressed={playMode === value} onClick={() => { setPlayMode(value); setError(""); }}>{value === "online" ? <Globe size={15}/> : value === "local" ? <Users size={15}/> : <Bot size={15}/>}<span>{value === "online" ? "Online" : value === "local" ? "Local" : "Bot"}</span></button>)}</div><p className="dots-mode-description">{playMode === "online" ? "Invite a friend with a private link. No accounts." : playMode === "local" ? "Share a screen and take turns. White starts." : "A worthy opponent. Random colors. White moves first."}</p>{playMode === "online" && nameField}<div className="chess-setup-pieces" aria-label="Each side has a rook, knight, bishop, queen, king and five pawns"><div>{(["rook", "knight", "bishop", "queen", "king"] as const).map(type => <ChessPiece key={type} piece={{ type, color: "white" }}/>)}</div><span>10 pieces each. Every move matters.</span></div><button className="primary-button" disabled={busy}>{busy ? <LoaderCircle size={18} className="spin"/> : <>{playMode === "online" ? "Create invite game" : playMode === "bot" ? "Play the bot" : "Start game"}<ArrowRight size={18}/></>}</button></form>{saved && <button className="text-button center-button dots-resume" onClick={() => startLocal(saved.mode, true)}>Continue {saved.mode === "bot" ? "bot" : "local"} game<ArrowRight size={14}/></button>}<div className="or-divider"><span>already have a seat?</span></div><form onSubmit={e => { e.preventDefault(); void prepareJoin(); }}><label htmlFor="chess-code" className="input-label">JOIN WITH A CODE</label><div className="code-input"><input id="chess-code" value={code} onChange={e => { setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6)); setError(""); }} placeholder="Enter game code" autoComplete="off" autoCapitalize="characters" maxLength={6} spellCheck={false}/><button aria-label="Join game with code" disabled={busy || code.length !== 6}><ArrowRight size={19}/></button></div></form></>}</div> : room.status === "waiting" ? <div className="start-card"><div className="invite-card-label"><Users size={15}/>One open seat for a friend</div><button className="invite-code" aria-label="Copy game code" onClick={() => void copy("code")}><span>{room.code}</span>{copied === "code" ? <Check size={17}/> : <Copy size={16}/>}</button><button className="primary-button" onClick={() => void copy("link")}>{copied === "link" ? "Link copied" : "Copy invite link"}<ArrowUpRight size={18}/></button><p className="tiny-note">You’re {me?.color === "black" ? "Black" : "White"}. Your friend will play {me?.color === "black" ? "White" : "Black"}.</p></div> : <>
          <div className="chess-players" aria-label="Players">{[opposite(bottomColor), bottomColor].map(color => { const player = room.players.find(p => p.color === color)!; return <div className={`chess-player ${room.status === "playing" && room.turn === color ? "active" : ""}`} key={color}><ChessPiece piece={{ color, type: "king" }}/><div><strong>{player.name}{mode === "online" && player.id === room.me && <small> you</small>}</strong><span>{color === "white" ? "White" : "Black"} · {room.board.filter(p => p?.color === color).length} pieces</span></div>{room.status === "playing" && room.turn === color && <span className="chess-turn-mark">{thinking ? <LoaderCircle size={14} className="spin"/> : "To move"}</span>}</div>; })}</div>
          {room.status === "finished" ? <div className="finish-card"><button className="text-button center-button" onClick={home}>Set up another game<ArrowRight size={14}/></button></div> : <div className="chess-turn-card"><strong>{thinking ? "The bot is thinking…" : myTurn ? `${room.turn === "white" ? "White" : "Black"} to move.` : `You’re playing ${me?.color}.`}</strong><p>{myTurn ? "Tap a piece to see where it can go." : "The board updates when your opponent moves."}</p>{myTurn && canClaimDraw(room) && <button className="secondary-button" disabled={busy || offline} onClick={() => void act("draw")}>Claim draw</button>}</div>}
          {room.moves.length > 0 && <div className="chess-history"><span className="input-label">THE GAME SO FAR</span><ol aria-label="Move history">{Array.from({ length: Math.ceil(room.moves.length / 2) }, (_, i) => <li key={i}><span>{i + 1}.</span><span>{room.moves[i * 2]}</span><span>{room.moves[i * 2 + 1] ?? "—"}</span></li>)}</ol></div>}
        </>}
        {error && <div className="notice" role="alert">{error}</div>}{offline && <div className="notice" role="status">Reconnecting… Your board will update automatically.</div>}
        {room && <div className="dots-room-controls"><span>{mode === "online" ? `TABLE ${room.code}` : "SAVED ON THIS DEVICE"}</span><button className="text-button" onClick={() => setModal("leave")}>Back to setup<ArrowRight size={13}/></button></div>}
        {room?.status === "playing" && <button className="text-button dots-resign" disabled={busy || thinking || offline} onClick={() => setModal("resign")}><Flag size={12}/>Resign game</button>}
      </aside>
    </main>
    <footer className="site-footer"><span>A LITTLE ROOM FOR STRATEGY.</span><span>5 × 5 · TWO PLAYERS · ENDLESS POSSIBILITIES</span><span className="footer-year">GAME KIT</span></footer>
    <dialog ref={dialog} className="modal chess-modal" aria-labelledby="chess-dialog-title" onCancel={() => { setModal(null); setPromotion(null); }} onClick={e => { if (e.target === e.currentTarget) { setModal(null); setPromotion(null); } }}><button className="icon-button modal-close" aria-label="Close dialog" onClick={() => { setModal(null); setPromotion(null); }}><X size={18}/></button>
      <span className="eyebrow">MINI-CHESS</span><h2 id="chess-dialog-title">{modal === "rules" ? "The whole game,\na little closer." : modal === "promotion" ? "A pawn’s next chapter." : modal === "resign" ? "Concede this round?" : "Back to the beginning?"}</h2>
      {modal === "rules" ? <><div className="chess-rules"><p>Standard chess on a 5 × 5 board. Each side starts with a rook, knight, bishop, queen, and king from left to right, with five pawns in front. White’s king is on e1; Black’s is on e5. Colors are assigned at random, and White moves first. Your pieces always start at the bottom, moving up the board.</p><p><strong>Move, capture, checkmate.</strong> Pieces move just as in chess. You must escape check and cannot expose your king. Checkmate wins; a player with no legal move who is not in check draws.</p><p><strong>Pawns keep their tricks.</strong> Move one square forward, or two from your starting rank if both squares are clear. Capture diagonally. En passant is available immediately after an opposing pawn advances two squares past your pawn. Reach the far rank to choose a queen, rook, bishop, or knight.</p><p><strong>Castle toward your rook.</strong> With the king and rook unmoved and all three squares between them empty, move the king two squares toward the rook. The rook crosses to the other side of the king. You cannot castle out of, through, or into check.</p><p><strong>Draws.</strong> Insufficient material, stalemate, fivefold repetition, and 75 moves by each side without a pawn move or capture end the game. You can claim a draw on your turn after threefold repetition or 50 such moves by each side.</p></div><button className="primary-button" onClick={() => setModal(null)}>Let’s play<ArrowRight size={18}/></button></> : modal === "promotion" && promotion && room ? <><p className="dialog-description">Choose a piece for your pawn.</p><div className="chess-promotion">{PROMOTIONS.map(type => <button key={type} onClick={() => { setModal(null); setPromotion(null); void act("move", { ...promotion, promotion: type }); }}><ChessPiece piece={{ color: room.turn, type }}/><span>{PIECE_NAMES[type]}</span></button>)}</div></> : <><p className="dialog-description">{modal === "resign" ? `${mode === "local" ? turn?.name : "You"} will resign, and ${room?.players.find(p => p.color === opposite(mode === "local" ? room.turn : me?.color ?? "white"))?.name} will win this round.` : mode === "online" ? "You can return to this table using its invite link in this browser." : "Your game is saved on this device. Continue it from setup."}</p><div className="dialog-actions"><button className="secondary-button" onClick={() => setModal(null)}>Keep playing</button><button className="primary-button" onClick={() => { if (modal === "resign") { setModal(null); void act("resign"); } else home(); }}>{modal === "resign" ? "Resign game" : "Back to setup"}<ArrowRight size={17}/></button></div></>}
    </dialog>
  </div>;
}
