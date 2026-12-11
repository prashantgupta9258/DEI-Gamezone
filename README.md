# DEI Gamezone

A curated web game platform where administrators upload games (name, gameplay link, poster photo, and details) and visitors can instantly play them in full screen with zero sign-up.

## Deploy to Vercel via GitHub

1. **Push this repository to GitHub.**
2. **Import the GitHub repo in [Vercel](https://vercel.com/new).**
   - Framework Preset: **Vite** (configured automatically by `vercel.json`)
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. **Add Environment Variables in Vercel (`Project Settings → Environment Variables`):**
   - `ADMIN_DASHBOARD_PASSWORD` — your secret password for unlocking the Admin Panel.
   - **Recommended for permanent game storage on Vercel:** Connect **Upstash Redis** from the Vercel Storage tab (automatically sets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` and `KV_REST_API_TOKEN`). Without Redis connected, Vercel serverless instances fall back to temporary `/tmp` storage.
4. **Deploy.** Your site and `/api/*` endpoints will run automatically on Vercel.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.
