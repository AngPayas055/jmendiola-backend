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

GET /api/portfolio reads the portfolios collection in the database selected by
MONGODB_URI. In Compass, find { "_id": "main" } and edit the projects and
experiences arrays. Changes are available on the next request. If the document
is missing the API returns 404. Startup never creates or overwrites it.
For a new database, import that document from a backup. The frontend has
its own static fallback for unavailable content.

### Render web service

Deploy this backend folder as its own repository with the service root at the repository root.

- Build with `npm ci --include=dev && npm run build`.
- Start with `npm start`. Use /health for the health check.
- Set MONGODB_URI to a hosted database accessible from the service,
  FRONTEND_ORIGIN to the exact frontend origin without a trailing slash,
  and STATS_TOKEN to a private random value. Leave PORT to Render.
- Set NEXT_PUBLIC_API_URL on the frontend to the HTTPS API origin and
  rebuild the frontend. The current portfolio also defaults to the Render API in production.
- With the matching STATS_TOKEN in .env, run
  `npm run stats -- https://your-service.onrender.com`.

### Private visit history

Open http://localhost:4000/admin or https://jmendiola-backend.onrender.com/admin
after deploying the backend. Enter the STATS_TOKEN for that server. Use a random
secret and keep it out of Vercel and the URL. The dashboard keeps it in memory.
Refresh retrieves new data. Lock clears the report and token.

GET /api/visits requires the same bearer token as GET /api/stats.
The stats document retains the latest 500 page loads under recent, along with
the lifetime total. Old totals remain intact. History begins with deployment.
A single update counts the visit, updates lastVisit and trims the list.
The dashboard uses Manila time.

POST /api/visits accepts an empty body or JSON with an optional session UUID v4.
The frontend generates it in sessionStorage. Reloads usually share the same
label until the tab closes. Duplicated tabs can share a label too.
The backend stores only a shortened hash, timestamp, browser family and device
category in each entry. No raw user agent, IP, URL or contact details are stored
in the visit record. Hosting logs are separate. A label cannot identify a person.
Client reports and origin headers can be forged. Counts include bots and reloads.

### Source layout

- src/server.ts connects to MongoDB and starts Express.
- src/app.ts configures HTTP middleware, health and the public dashboard shell.
- src/routes and src/controllers handle API paths and HTTP responses.
- src/services and src/models manage portfolio and visit data.
- src/config, src/middleware and src/cli hold startup configuration,
  access checks, error handling and the stats command.
- public/admin.html renders private results after authentication.
- npm test runs the HTTP tests with simulated database calls.

Deploy the backend first, including public/admin.html, then deploy the frontend
to enable tab labels. Existing Render build and start commands still apply.
