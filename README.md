# Portfolio API

Use Node 22.17+ and a running MongoDB instance. From the backend folder run
```powershell
npm ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```
Paste the generated value into STATS_TOKEN in .env. Set MONGODB_URI
to your MongoDB connection string including a database name. The example
uses local MongoDB. Keep credentials out of NEXT_PUBLIC variables.

Run `npm run dev` here and `npm run dev` in the frontend folder.
Open http://localhost:3000 and run `npm run stats`.
Each successful POST /api/visits increments a counter and updates the latest
timestamp. Refreshes count again, switching sections does not. Bots and
forged requests can affect the count. GET /api/stats requires the bearer
token and stays disabled when the token is empty.

The first API startup inserts the projects and experiences from
portfolio-data.ts into the portfolios collection under _id "main".
Edit those arrays in MongoDB to change GET /api/portfolio. Restarts preserve
edits. Keep the bundled fallback up to date separately.

### Render web service

Deploy this backend folder as its own repository with the service root at the repository root.

- Build with `npm ci --include=dev && npm run build`.
- Start with `npm start`. Use /health for the health check.
- Set MONGODB_URI to a hosted database accessible from the service,
  FRONTEND_ORIGIN to the exact frontend origin without a trailing slash,
  and STATS_TOKEN to a private random value. Leave PORT to Render.
- Set NEXT_PUBLIC_API_URL on the frontend to the HTTPS API origin and
  rebuild the frontend. Without this value production uses bundled content
  and skips tracking.
- With the matching STATS_TOKEN in .env, run
  `npm run stats -- https://your-service.onrender.com`.
