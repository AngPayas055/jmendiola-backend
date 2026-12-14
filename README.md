# Portfolio API

Use Node 22.17+ and a running MongoDB instance. From the backend folder run
```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```
Paste the generated value into OTP_SECRET in .env. Set MONGODB_URI
to your MongoDB connection string including a database name. The example
uses local MongoDB. Keep credentials out of NEXT_PUBLIC variables.

Run `npm run dev` here and `npm run dev` in the frontend folder.
Open http://localhost:3000 and run `npm run stats`.
Each successful POST /api/visits increments a counter and updates the latest
timestamp. Refreshes count again, switching sections does not. Bots and
forged requests can affect the count. GET /api/stats requires a verified session.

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
  and configure email sign-in below. Leave PORT to Render.
- Set NEXT_PUBLIC_API_URL on the frontend to the HTTPS API origin and
  rebuild the frontend. The current portfolio also defaults to the Render API in production.
- With your ADMIN_EMAIL in .env, run
  `npm run stats -- https://your-service.onrender.com`.

### Private visit history

Open /admin on the portfolio frontend. The backend /admin redirects there.
Set the following in backend/.env and Render only. Use separate secrets per environment.

- ADMIN_EMAIL is the only inbox that can access the dashboard.
- OTP_SECRET is a private random key (generate 32 bytes with the command above).
- AWS_ACCESS_KEY and AWS_SECRET_ACCESS_KEY are SES credentials with ses:SendEmail permission.
- AWS_SENDER is a verified sender in AWS_REGION. In the SES sandbox, verify
  the destination as well. See https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html.

On the first visit to /admin, choose Register and enter ADMIN_EMAIL. Enter the
registration code from SES, choose a password with 10 to 128 characters, then sign in.
Forgot password sends a separate reset code. Registration cannot overwrite an
account. Password reset invalidates existing sessions and pending codes.
Email-only sign-in remains available and the CLI uses it.

Each purpose has its own six-digit code, ten-minute lifetime, five attempts and
one-minute resend delay. Passwords use salted scrypt hashes. Password login is
limited to ten attempts per 15-minute window for this single-admin site.

GET /api/visits and GET /api/stats require a seven-day JWT with an active
MongoDB session. The signing key is derived from OTP_SECRET, the configured
inbox and the password salt. Rotating OTP_SECRET invalidates outstanding codes
and sessions. No additional environment variable is required.

The Next.js /admin/session handler keeps the JWT in a host-only HttpOnly cookie
with Secure enabled in production. Closing the tab preserves the session until
its fixed expiry. Sign out revokes that session. Deploy the updated API before
the frontend. Existing opaque sessions will require another sign-in.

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
- npm test runs the HTTP tests with simulated database calls.

Deploy both repositories together after configuring SES. The old token-based dashboard cannot authenticate with the updated API.
