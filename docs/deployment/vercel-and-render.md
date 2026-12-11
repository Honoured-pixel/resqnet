# Deploying ResQNet: GitHub + Render (Backend) + Vercel (Frontend)

ResQNet splits cleanly across **Render** and **Vercel** via **GitHub**:

- **Vercel** hosts the React + Vite frontend (`@resqnet/web`) using [vercel.json](../../vercel.json).
  - *Why not run the backend on Vercel Serverless?* `@resqnet/api` uses persistent Socket.IO WebSocket connections (`/realtime`) and BullMQ queue workers, which require a long-running Node process.
- **Render** hosts the stateful NestJS backend (`@resqnet/api`), PostgreSQL + PostGIS database (`resqnet-postgres`), and Redis Key Value store (`resqnet-redis`) using [render.yaml](../../render.yaml).

---

## 1. Push the Repository to GitHub

Run from `C:\Users\manis\Music\resqnet`:

```powershell
git init
git branch -M main
git add .
git commit -m "chore: ResQNet platform ready for Render and Vercel deployment"
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/resqnet.git
git push -u origin main
```

`.gitignore` excludes `.env`, `node_modules/`, `dist/`, and uploaded files so secrets are never pushed.

---

## 2. Deploy the Backend on Render (from GitHub)

1. Log in to Render and choose **New -> Blueprint**.
2. Connect your GitHub repository (`<YOUR_GITHUB_USERNAME>/resqnet`). Render detects [render.yaml](../../render.yaml) automatically.
3. When prompted for `CORS_ORIGINS`, temporarily enter `http://localhost:5173` (you will update it with your live Vercel URL right after Step 3).
4. Click **Apply**. Render will provision:
   - `resqnet-postgres` (PostgreSQL 16; startup runs `prisma migrate deploy`, executing `CREATE EXTENSION IF NOT EXISTS postgis;` and seeding RBAC roles, permissions, skills, and resource definitions).
   - `resqnet-redis` (Managed Redis / Key Value wired via `REDIS_URL`).
   - `resqnet-api` (`prisma migrate deploy && prisma seed && node apps/api/dist/main.js`, health-checked at `/api/v1/health` — works on Free plan where Render `preDeployCommand` is paid-only).
5. Copy your backend URL from Render, e.g.:
   `https://resqnet-api.onrender.com`
6. *(Optional — staging test accounts only)* Set `SEED_DEMO_ACCOUNTS=true` on `resqnet-api` in Render Environment Variables and trigger a deploy once if you want the 4 `@resqnet.local` test users created, then change it back to `false`.

---

## 3. Deploy the Frontend on Vercel (from GitHub)

1. Log in to Vercel and choose **Add New -> Project**, selecting the same GitHub repository.
2. Leave **Root Directory** as `.` (monorepo root) — [vercel.json](../../vercel.json) automatically installs pnpm workspace packages, builds `@resqnet/shared-types` / `@resqnet/validation` / `@resqnet/ui`, builds `apps/web/dist`, and rewrites SPA routes to `index.html`.
3. Add these **Environment Variables** in Vercel before clicking **Deploy**:

| Variable | Value |
|---|---|
| `VITE_API_BASE_URL` | `https://<YOUR-RENDER-API>.onrender.com/api/v1` |
| `VITE_SOCKET_URL` | `https://<YOUR-RENDER-API>.onrender.com` |
| `VITE_APP_NAME` | `ResQNet` |
| `VITE_EMERGENCY_HOTLINE` | `112` |
| `VITE_OSM_TILE_URL` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |

4. Deploy and copy your Vercel URL, e.g.:
   `https://resqnet-web.vercel.app`

---

## 4. Connect Vercel & Render CORS + Cross-Origin Cookies

1. Go back to **Render -> `resqnet-api` -> Environment**.
2. Set **`CORS_ORIGINS`** to your exact Vercel origin (no trailing slash):
   ```
   https://resqnet-web.vercel.app
   ```
   *(You can comma-separate multiple allowed origins, e.g. `https://resqnet-web.vercel.app,https://customdomain.com`.)*
3. Verify these Render env vars from [render.yaml](../../render.yaml) remain set:
   - `COOKIE_SECURE=true`
   - `COOKIE_SAME_SITE=none` (required so browser `HttpOnly` refresh cookies work across `vercel.app` and `onrender.com`)
4. Save changes so Render restarts `resqnet-api`.

---

## 5. Point Mobile (`apps/mobile`) at Render (Optional)

In your mobile build / `.env` / EAS profile, point Expo to the live Render backend:

```env
EXPO_PUBLIC_API_BASE_URL=https://<YOUR-RENDER-API>.onrender.com/api/v1
EXPO_PUBLIC_SOCKET_URL=https://<YOUR-RENDER-API>.onrender.com
```

---

## Operational Notes on Render Free Tier

- **Cold starts**: Free Render Web Services sleep after 15 minutes of inactivity (`~30-50s` cold start on first request).
- **Local uploads**: `STORAGE_DRIVER=local` writes to `./uploads`, which resets on redeploy/sleep on Free instances. Upgrade `resqnet-api` to a paid Render plan with a persistent disk (`UPLOAD_DIR=/var/data/uploads`) for durable attachment storage.
- **Database expiry**: Render Free PostgreSQL databases expire after 30 days unless upgraded to a paid plan or replaced with an external managed PostGIS database via `DATABASE_URL`.
