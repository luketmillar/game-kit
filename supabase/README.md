# Shared prototype database

- Project: **Prototypes**
- Organization: **luketmillar's Org** (`dual-aqua-panther`)
- Project ref: `yhifpwfobmwbalspzcya`
- Dashboard: https://supabase.com/dashboard/project/yhifpwfobmwbalspzcya
- Region: US West (Northern California)

Reuse this project for new prototypes. Prefix every product's tables, indexes, and policies with its product name. Twixt uses `public.twixt_rooms` and `twixt_` indexes/policies.

Twixt's server uses a Supabase publishable key plus a separate app token in server-only Vercel environment variables. Row-level security checks the SHA-256 hash of that app token; no broad service-role key is needed. The app token must never be exposed to browser code or committed to this checkout. A new prototype should have its own token and policies rather than reusing Twixt's token.

Room updates compare the room version atomically. Player bearer tokens remain private in their browsers; the database stores only hashed player identities. Rooms expire after 48 hours and expired Twixt rows are cleaned when a new game is created.

Dots and Boxes and Mini-chess share this room store. Apply `migrations/20261216000000_dots_rooms.sql` after the original migration, then `migrations/20261216201128_mini_chess_rooms.sql`, to permit all three game kinds. The existing app token, RLS policies, and atomic version checks continue to apply to every game.
