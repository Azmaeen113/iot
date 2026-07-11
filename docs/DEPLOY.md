# Deploy web app to Netlify

The SPA lives in `webapp/`. Root `netlify.toml` points Netlify at that folder.

## Option A — Netlify CLI

```bash
cd webapp
npm install
npm run build
npx netlify-cli login
npx netlify-cli deploy --prod --dir=dist
```

From repo root (uses `netlify.toml`):

```bash
npx netlify-cli deploy --prod
```

## Option B — Drag and drop

1. `cd webapp && npm run build`
2. Open [Netlify Drop](https://app.netlify.com/drop)
3. Drag the `webapp/dist` folder

## Environment variables

In **Site configuration → Environment variables**, add:

| Variable | Example |
|----------|---------|
| `VITE_FIREBASE_API_KEY` | Your web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `iot-project-f9851.firebaseapp.com` |
| `VITE_FIREBASE_DATABASE_URL` | `https://iot-project-f9851-default-rtdb.firebaseio.com` |
| `VITE_FIREBASE_PROJECT_ID` | `iot-project-f9851` |
| `VITE_FIREBASE_APP_ID` | From Firebase web app config |
| `VITE_DEMO_BED_ID` | `bed-a101` |
| `VITE_DEMO_DEVICE_ID` | `ESP32-BED-A101` |

Redeploy after changing env vars.

## SPA routing

`netlify.toml` includes `/* → /index.html` (200) so `/room/room-a1` works on refresh.

## Firebase rules

Deploy rules separately:

```bash
cd firebase
firebase deploy --only database
```

Ensure **Anonymous authentication** is enabled or the web app cannot read data.
