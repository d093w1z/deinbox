# ![logo](src/app/favicon.ico) DeInbox 🧹📬

**DeInbox** is a privacy-focused, smart Gmail inbox cleaner that helps you take control of your cluttered inbox. From bulk deletion and one-click unsubscription to intelligent cleanup recommendations, DeInbox simplifies email management for a healthier digital life.

---

## ✨ Features

- Sign in with Google (OAuth 2.0)
- Dashboard of inbox totals, unread counts, categories and sizes
- Search with Gmail-style operators (`from:`, `older_than:`, `is:unread`, ...)
- Group mail by sender or category
- Move to Trash or archive in bulk, with undo
- Cleanup suggestions from fixed rules (no AI service receives your mail)
- Unsubscribe from mailing lists: one-click where the sender supports it, otherwise their page opens in a new tab

---

## 🛡️ Privacy

DeInbox copies your mailbox's metadata into the database of whoever hosts it, so only sign in to an instance you trust.

**Stored:** your name, email address and picture; Google tokens (encrypted); for each message its subject, sender, recipients, date, size, labels, preview snippet and some headers; statistics and suggestions derived from these. Message bodies and attachments are not stored.

**Deleting it:** _Settings → Delete my data_ removes all of the above and revokes the app's access to your Google account. Signing out alone keeps your data and the refresh token. Backups made by the host are not covered.

The app never permanently deletes mail: "delete" moves it to Gmail's Trash.

---

## 🧪 Tech Stack

Next.js (App Router), TypeScript, Tailwind CSS, PostgreSQL, Redis, and a Bull worker that syncs mail in the background.

---

## 🚀 Getting Started

The Docker setup below runs the development server. A hardened production setup is not provided yet.

### 1. Create a Google OAuth client

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Create an OAuth client of type _Web application_.
3. Add the redirect URI `http://localhost:3000/api/auth/callback/google` (replace the origin with your public URL when hosting).
4. While the consent screen is in _Testing_, add each user as a test user. Google then expires their sign-in after 7 days.

### 2. Create `.env`

```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=        # openssl rand -base64 32
ENCRYPTION_KEY=         # openssl rand -hex 32

POSTGRES_USER=deinbox
POSTGRES_PASSWORD=      # choose one
POSTGRES_DB=deinbox
DATABASE_URL=postgresql://deinbox:<password>@postgres:5432/deinbox
REDIS_CACHE_URL=redis://redis:6379
REDIS_BULLMQ_URL=redis://redis-bullmq:6379
```

### 3. Start

```bash
docker compose up
```

Open http://localhost:3000, sign in and start a sync. The first one reads the whole mailbox and can take a while.

### Without Docker

You need Node 24, PostgreSQL and two Redis instances (a cache, and a queue with `maxmemory-policy noeviction`). Set `REDIS_URL` in place of `REDIS_CACHE_URL`, point the URLs at your servers, then:

```bash
npm install
npx tsx --env-file=.env src/db/migrate.ts
npm run dev
npx tsx --env-file=.env src/workers/email-sync.worker.ts   # second terminal
```

A database on another machine needs `?sslmode=require` at the end of `DATABASE_URL`.

### Upgrading an existing install

`docker compose up` applies database migrations by itself (without Docker, run the migrate command again); back up first. To repair data synced by an older version, run `UPDATE users SET history_id = NULL;` once, then sync again.

---

## 🤝 Contributing

Contributions, feature requests, and bug reports are welcome!

1. Fork the repository
2. Create a new branch (`git checkout -b feature-xyz`)
3. Commit your changes (`git commit -m 'Add new feature'`)
4. Push to the branch (`git push origin feature-xyz`)
5. Open a pull request

---

## 📜 License

[MIT](LICENSE)

---

## 📬 Contact

Created by [d093w1z](https://d093w1z.com)
Feel free to reach out at: [contact-github@d093w1z.com](mailto:contact-github@d093w1z.com)
