# SineTambay

SineTambay is a Filipino-inspired private streaming platform foundation. The frontend includes a responsive public landing page, Supabase email/password authentication, pending/active/inactive account states, an installable PWA shell, and a protected catalog experience.

## Supabase setup — copy and paste each step

Create a Supabase project, open **SQL Editor**, and run the SQL in order. Each block is also saved under `supabase/migrations/`.

### Step 1 — profiles and approval defaults

Copy all of [`001_profiles_and_approval.sql`](supabase/migrations/001_profiles_and_approval.sql) into the SQL Editor and run it. New signups automatically receive a profile with `role = user` and `account_status = pending`. Users can only change their own display/profile preferences; they cannot change their role or approval status.

### Step 2 — catalog metadata and personal watch data

Copy all of [`002_catalog_and_watch_state.sql`](supabase/migrations/002_catalog_and_watch_state.sql) into the SQL Editor and run it. It creates metadata tables, genres, watchlists, and playback progress. Do not put movie files, local filesystem paths, or service-role secrets in these browser-facing tables.

### Step 3 — configure the first superadmin

Register the administrator email through SineTambay (or create the Auth user in Supabase first). Open [`003_admin_bootstrap.sql`](supabase/migrations/003_admin_bootstrap.sql), replace `REPLACE_WITH_YOUR_ADMIN_EMAIL@example.com` with that exact address, then run the script in SQL Editor. Confirm the returned profile has `role = superadmin` and `account_status = active`. This setup changes no password and does not put credentials in the frontend.

### Step 4 — add media server source status

Copy all of [`004_media_server_sources.sql`](supabase/migrations/004_media_server_sources.sql) into the SQL Editor and run it. It stores source names and scan status; filesystem paths remain in the local media server's `data/sources.json` file.

### Step 5 — enable account approvals

Copy [`005_admin_account_approval_rpc.sql`](supabase/migrations/005_admin_account_approval_rpc.sql) into the SQL Editor and run it. It adds a protected function for active superadmins to approve or pause regular accounts. The function cannot change administrator roles.

### Step 6 — connect the frontend

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `frontend/.env` using the project URL and publishable/anon key from **Project Settings → API**. The local `.env` file is ignored by Git:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_TMDB_IMAGE_BASE_URL=https://image.tmdb.org/t/p
VITE_MEDIA_SERVER_URL=http://127.0.0.1:4317
```

Never use a service-role key for a `VITE_` variable. Supabase Auth email confirmation should be enabled in the project's Auth settings. Add the development and deployed app URLs to the Supabase Auth URL configuration.

## Run locally

```powershell
cd frontend
npm install
npm run dev
```

Use `npm run build` to create a production build. PWA service-worker registration is production-only, so verify install behavior from a production build served over localhost or HTTPS.

## Local media server

The media server runs on the administrator's computer. It scans configured folders and synchronizes metadata to Supabase; it does not upload video files.

1. Apply SQL steps 1–5 above and promote the first superadmin in step 3.
2. Copy `media-server/.env.example` to `media-server/.env`. Fill in the Supabase URL, publishable/anon key, service-role key, allowed folder roots, frontend origins, and optionally TMDB. Generate `MEDIA_SERVER_SECRET` with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. To enable HLS transcoding, install FFmpeg and set `FFMPEG_PATH` to `ffmpeg` on PATH or its full executable path. The service-role key and media-server secret are server-only and must never use a `VITE_` prefix.
3. From PowerShell, run:

   ```powershell
   cd media-server
   npm install
   npm run dev
   ```

4. Set `VITE_MEDIA_SERVER_URL=http://127.0.0.1:4317` in `frontend/.env`, restart Vite, sign in as the active superadmin, and open **Media Sources** in the library sidebar.
5. In **Media Sources**, choose **Browse** to select a folder beneath one of `MEDIA_ALLOWED_ROOTS`, then choose **Scan**. The external drive must be connected to the computer running the media server. The scanner recognizes common video formats and `S01E02`, `1x02`, or `Season 1/Episode 2` episode naming patterns. TMDB matching is optional; it only applies metadata when there is one exact normalized title match and, when a file year is known, an exact year match. Ambiguous or missing matches are listed for admin review. Duplicate candidates are reported from matching titles and file sizes; source file contents are not hashed. The media server checks registered folder availability every 30 seconds and marks its titles offline when a drive disconnects. After reconnecting the drive, run a scan to restore playback availability.

The API binds to `127.0.0.1` by default. For a deployed or LAN frontend, configure `MEDIA_SERVER_HOST`, add the exact web origin to `ALLOWED_ORIGINS`, and put the media server behind HTTPS before allowing remote access. Source management and scans require an active superadmin. Account approvals use the protected SQL function in step 5 and do not depend on the media server. Playback token requests require an active user; signed playback URLs expire after four hours, and user/source access is rechecked for every media request. Health status is public and contains no source paths.

The player streams local files with HTTP byte-range support and saves/resumes progress. If FFmpeg is available, unsupported browser formats can be transcoded to H.264/AAC HLS with a bounded cache and at most two active transcodes. Safari uses its native HLS support; other compatible browsers use hls.js. If FFmpeg is not configured or cannot start, playback falls back to direct streaming for browser-supported formats. Sidecar SRT/VTT subtitles are served through the authorized media endpoint and can be selected in the player. Series playback can autoplay the next available episode, with an in-player toggle. An audio selector appears for direct-play media when the browser exposes multiple tracks. The local FFmpeg HLS output currently maps only the source's first audio stream.

## Responsive and PWA notes

- Layouts use mobile safe-area insets, touch-sized controls, and small-screen navigation for iOS/Android.
- Wide desktop/TV sizes receive larger hero typography and spacing; keyboard focus is visible for remote/keyboard navigation.
- The web manifest, app icon, theme metadata, and service worker provide the installable app shell. The service worker caches only same-origin app-shell assets; authentication responses, Supabase API responses, and video are not cached.
- iOS installation is through Safari's **Share → Add to Home Screen**. Android browsers can offer their normal install flow. The app requires HTTPS outside localhost.

## Current foundation scope

Included now: Supabase auth, pending account approval, RLS setup, responsive branding and PWA, protected paginated catalog/search/detail pages, a user dashboard with watch progress and saved titles, an admin dashboard with account/catalog/source summaries, per-account subtitle and autoplay preferences, local Node media server, allowed-root source registration, incremental metadata sync, optional confidence-aware TMDB matching, duplicate candidate reports, offline drive status, signed playback authorization, protected HTTP Range streaming, optional FFmpeg/HLS transcoding, subtitle selection, direct-play audio track selection where supported, next-episode autoplay, and superadmin account approvals. Still to build: folder picker/desktop companion, alternate audio in transcoded HLS, and broader administration (analytics, settings). Video files remain local; only metadata is synchronized to Supabase.
