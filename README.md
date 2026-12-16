# Game Kit

A minimal web game collection: Twixt, Dots and Boxes, and Mini-chess. Private invite links or six-character codes, local play, and bots. No accounts.

Choose **Online** to invite a friend, **Local** to share one screen, or **Bot** for an Easy or Hard opponent. Local games turn the board to the current player’s perspective after every move, with fixed Player 1 and Player 2 seats. Local progress saves on the device; reload `/?local=1` or use **Resume local game** to return. Swapping sides, editing links, resigning, and rematches work in local play, too.

Dots and Boxes lives at `/dots-and-boxes` and Mini-chess at `/mini-chess`, with a game switcher in every game’s header.

## Mini-chess

Chess on a **5 × 5 board**, with **rook, knight, bishop, queen, king** from left to right on both back ranks and five pawns in front of each. White’s king starts at the bottom right (e1), Black’s at the top right (e5), and White moves first. Select a piece, then a highlighted destination. Arrow keys navigate the board; Enter or Space selects a piece or makes a move. Your color is assigned at random for each new game. The board automatically turns so your pieces are always at the bottom, playing up. Local play turns the board to the current player after each move.

Choose **Online** to share a private invite link or six-character code, **Local** to share a screen, or **Bot** to play a browser worker opponent. Online games use player names, private sessions, server-validated moves, and the existing version-checked room store. Local and Bot games save on this device and offer **Continue** from setup. Rematches swap colors and automatically update your view.

Standard chess movement, captures, check, checkmate, and stalemate apply. Pawns may advance two squares from their starting rank when the path is clear, capture en passant on the immediate reply, and promote to a queen, rook, bishop, or knight. The single rook allows queenside castling: the king moves from e1 to c1 (or e5 to c5), and the rook moves from a1 to d1 (or a5 to d5). Both pieces must be unmoved, all intervening squares empty, and the king cannot start in, cross, or land in check. Insufficient material, fivefold repetition, and the 75-move rule draw automatically. A **Claim draw** button appears on the current player’s turn for threefold repetition or the 50-move rule.

Existing Supabase deployments must apply `supabase/migrations/20261216201128_mini_chess_rooms.sql` to permit the new game kind. Local, Redis, and hosted D1 storage need no schema change. The hosted client, room API, and worker build include all three games.

## Dots and Boxes

Choose **Online**, **Local**, or **Bot**, then select **2, 3, or 4 players**. Online players enter a name when creating a game or joining by link or code. Names appear in the lobby, scoreboard, and turn messages, and stay with each player through reloads and rematches. Online games use one invite link or code for all friends; a lobby shows the joined count and each seat’s status, with the board hidden while people join. Once at least two people are present, the creator can start early with those players; empty seats close and the smaller table carries through rematches. Otherwise play begins automatically when all seats fill. Local games share one screen and follow the current person's turn. Bot mode fills every opponent seat with a bot. Online and Local games are people-only. Bots are available exclusively in Bot mode, with one strength setting.

Draw a horizontal or vertical line between neighboring dots. Closing a square scores one point and earns another turn; a shared fourth side can score two squares. Otherwise the turn rotates through the other active players. Rose, blue, green, and amber identify the seats, and the board border highlights the current turn. Most squares wins when every available square is claimed; players tied at the top share the win. Resigning sits a player out while the rest of the table continues. Rematches require all people to accept, automatically include bots, and rotate the starting player.

Each 8 × 8 board starts with a dense random crossword-inspired pattern of solid black sections and connected line runs. Roughly a third of the squares start black, with about half to seventy percent of the lines already drawn. Patterns have half-turn symmetry and no three-sided open squares. Black sections are neutral and never count toward a score. The home screen shows only the setup; a fresh board is generated when a game starts or rematches.

Use arrow keys to move between available lines and Enter or Space to draw one. Enlarge the board for more precise touch placement. Local and Bot games save on this device and offer a Continue link. Bot mode runs on this device in a worker. Online room creation rejects bot seats. Two-player endgames use bounded search; larger tables use captures, safe moves, and chain analysis without assuming a two-player zero-sum game.

All three games share the existing version-checked room API and storage. Existing Supabase deployments must apply `supabase/migrations/20261216000000_dots_rooms.sql` before they can create Dots and Boxes rooms. The 2–4 player seat configuration fits in the existing JSON room data and needs no further schema migration. Local, Redis, and hosted D1 storage need no schema changes.

## Run

```sh
npm install
npm run dev
```

Open http://localhost:3000, start a game, and send the invite to a friend. Use another browser or private window for a second local player. On the same Wi-Fi, both players can use the dev server’s network address; create the invite from that address.

## Play

- Connect your top and bottom edges with a continuous linked path. Each player sees their own sides at the top and bottom.
- Hover over a hole to preview its links; click or tap once to place the peg. The last move has a dotted ring. Use **Enlarge board** for precise placement on a small screen. Keyboard users can focus the board, use arrow keys to choose a hole, and press Enter or Space once to place.
- Friendly pegs a knight’s move apart link automatically. Neither color’s links may cross another link. You cannot place on your opponent’s edge rows. New games use a 16 × 16 board with no corner holes. Older local games retain their original board size.
- **Edit links** lets you remove your own links or select two existing friendly pegs to add a link. These edits commit together with your next peg; reset them with the undo button.
- The second player may swap sides after the opening peg. The opening stays; the original first player takes the next turn with the other color.
- After a win or resignation, both players can accept a rematch at the same table. Starting colors alternate.

The home screen shows just the mode selector; starting a game opens an empty board. Rules are available from the help button. Original game by Alex Randolph. [Rules reference](https://www.hexwiki.net/index.php/Twixt).

## Solo mode

Choose **Bot**, **Easy** or **Hard**, then **Play the bot**, for a browser-local game. Easy makes quick, varied moves with basic wins and blocks. Hard uses the stronger search described below. You can change the level during a game; the choice is saved with the game and kept for rematches. The bot uses iterative deepening with alpha-beta pruning, cached positions, alternate connection routes, and checks for winning forks at the search frontier. It takes immediate wins and blocks immediate losses. The bot always places a peg on its turn, including after a central opening; it never swaps sides automatically. Thinking is capped at about 2.2 seconds per move. It runs in a dedicated Web Worker. Solo progress saves on this device; **Play again** starts a rematch and alternates the starting side.

## Published version

The private source repository is [luketmillar/game-kit](https://github.com/luketmillar/game-kit). It is connected to the existing Vercel project **twixt** at https://twixt-phi.vercel.app. Pushes to `main` deploy to production; other branches and pull requests receive preview deployments. Keep the Supabase environment variables in Vercel project settings; they are not part of the repository. Use `.env.example` for local setup.

The Sites build uses `hosting/worker.ts` with D1 for persistent shared rooms and atomic version-checked updates. The client and bot use the same game rules as the Next.js app. `node hosting/build.mjs` builds the single Worker artifact; `hosting/drizzle` contains the schema migration. No Redis configuration is required for the published Sites version.

## Multiplayer storage

Next.js development stores rooms in `.data/rooms`, with atomic writes and serialized updates. Invites expire 48 hours after creation. Player tokens stay in browser local storage; invite links contain only the game code. Reopening an invite in the same browser restores that seat. Boards update about every 1.2 seconds while visible, and on returning to the page. Moves are validated on the server; version checks reject duplicate or stale actions.

For Vercel, the preferred store is the shared Supabase prototype project. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_TWIXT_TOKEN` as server-only environment variables. The `twixt_rooms` table uses RLS with a hashed app token; only the Twixt server can access rooms, and browser clients continue to use private player tokens. Postgres version-checked updates keep joins and moves atomic. New rooms expire after 48 hours, and creating a room removes expired Twixt records. Tables for other prototypes should use their product title as a prefix.

As an alternative, connect an Upstash Redis database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. `KV_REST_API_URL` and `KV_REST_API_TOKEN` are also supported. Redis uses atomic compare-and-set writes across server instances. Vercel requires Supabase or Redis; local files are only for a persistent single-server environment. No external services are required to run locally.

Run `node --import tsx scripts/benchmark-bot.mjs` to compare the current engine against the previous version on four fixed openings, with both colors.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

With the server running, `npm run test:rooms` checks the two-player API, invitations, join races, turn enforcement, duplicate moves, swaps, automatic links, restoration, and rematches. Set `TEST_BASE_URL` for a different server.

`npm run test:dots-rooms` checks a full Dots and Boxes round, shared patterns, player authentication, stale writes, scoring turns, restoration, and rematches. `npm run test:dots-multi` checks three- and four-player invite races, people-only online rooms, scoring, and rematches. The unit suite also validates 1,000 generated patterns, every seat combination, resignation, shared wins, legacy saves, and complete games.

`npm run test:chess-rooms` checks Mini-chess against the running Next.js server and its configured storage: invitations, authentication, turns, captures, stale writes, restoration, resignation, and rematches. The unit suite covers movement, king safety, castling, en passant, promotion, checkmate, stalemate, draw rules, bot games, and the hosted D1 API.
