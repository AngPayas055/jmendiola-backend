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
Consenting public page loads count once per visit UUID. Switching garage sections updates the same visit. GET /api/stats requires a verified admin session.

GET /api/portfolio reads the main document in the portfolios collection.
Use /admin → Website to manage About, Experience, Projects, Skills, Services
and Contact. Deploy the backend before the frontend. Existing records need
no migration. Absent sections use the frontend defaults. Empty arrays remain
empty. Until explicitly edited, Skills is derived from Experience.

GET /api/portfolio/editor and PUT /api/portfolio require an admin session.
A save sends { section, items, revision } and replaces only that array.
The first save can create the main document. Missing revisions start at zero.
Every save increments revision. A conflict returns 409 and requires a reload.
The public site uses bundled content if the API is unavailable.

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

- ADMIN_EMAIL only selects the account for the optional stats CLI. It grants no permissions.
- OTP_SECRET is a private random key (generate 32 bytes with the command above).
- AWS_ACCESS_KEY and AWS_SECRET_ACCESS_KEY are SES credentials with ses:SendEmail permission.
- AWS_SENDER is a verified sender in AWS_REGION. In the SES sandbox, verify
  the destination as well. See https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html.

### Accounts and access

Anyone can register at /admin by verifying their email and setting a password
of 10 to 128 characters. The users collection stores a unique lowercase email,
a salted scrypt hash, and a role that defaults to user. The API ignores any
role sent by a client. Password resets preserve roles.

To promote an account in Compass, open users and filter by the exact email,
for example { "email": "owner@example.com" }. Edit only role to "admin" and
save. To remove access set it back to "user". GET /api/stats and GET /api/visits
check the current database role on each request. Refresh /admin after a change.

For legacy databases run npm run build then npm run migrate-users once before
switching APIs. This copies missing adminaccounts into users as standard users,
preserves password hashes, and leaves existing users and legacy data untouched.
Do not promote an account until you have confirmed its email.

Registration, email login and recovery each use a separate code per email.
Codes expire after ten minutes with five attempts and a one-minute resend delay.
The service caps email sends at 100 per hour across accounts. Password sign-in
allows ten attempts per email per 15-minute window. Resetting a password
invalidates that account's sessions and pending codes. Rotating OTP_SECRET
invalidates all codes and sessions. The previous single-account JWTs expire
on upgrade and users must sign in again.

The Next.js /admin/session handler keeps the JWT in a host-only HttpOnly cookie
with Secure enabled in production. Closing the tab preserves the session until
its fixed expiry. Sign out revokes that session. Deploy the updated API before
the frontend.

The original stats document keeps its lifetime count and retained history unchanged.
The dashboard combines these with one document per new session in visits. No migration
is needed. Legacy rows have no visitor identity. Dates display in Manila time.

The Next.js /admin/session?view=track POST checks first-party preferences and forwards
the scoped session token to POST /api/visits for admin checks. Set FRONTEND_ORIGIN to
the exact public frontend origin. Deploy both services together. An excluded browser
(portfolio_exclude=1) or missing analytics consent (portfolio_analytics=yes required)
skips tracking. The owner switch and consent preference each last one year.

A consenting browser gets a random UUID cookie for one year. The API stores hashes,
browser and device categories, start time, visible seconds and up to 50 predefined
interaction labels. Updates are cumulative and idempotent. No form values are sent.
Reports currently load all sessions. Client reports can be forged and clearing cookies
starts a new identity.

### Source layout

- src/server.ts connects to MongoDB and starts Express.
- src/app.ts configures HTTP middleware, health and the public dashboard shell.
- src/routes and src/controllers handle API paths and HTTP responses.
- src/services and src/models manage portfolio and visit data.
- src/config, src/middleware and src/cli hold startup configuration,
  access checks, error handling and the stats command.
- npm test runs the HTTP tests with simulated database calls.

Deploy both repositories together after configuring SES. The old token-based dashboard cannot authenticate with the updated API.

### Contact messages

POST /api/contact accepts a name (80 characters), email (254) and message
(3000) from FRONTEND_ORIGIN. Visitors do not need an account. The server
ignores submissions with a filled website trap field and limits submissions
to five per supplied address and 100 overall per clock hour.

MongoDB retains messages in contactmessages until manually removed. After
saving, the API sends a separate plain-text email to each current admin in
users using the existing SES settings. Reply-To uses the visitor's unverified
email. No email is sent to the visitor. Notification status is pending, sent
(accepted by SES), partial or failed. There is no automatic retry.

GET /api/contact requires an active admin session. The inbox returns the
newest 20 messages first. Pass the next cursor as the before query parameter
to retrieve the next page. The dashboard is available under /admin → Inbox.
