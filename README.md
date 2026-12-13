# GlobalPulse — Netlify + Supabase

Free hosting for globalpulse.co.in. You only pay GoDaddy for the domain renewal.

| Part | Where it runs | Cost |
|---|---|---|
| Website (pages, design) | Netlify | Free plan |
| Articles, categories, images, admin login | Supabase | Free plan |
| Auto-publish (RSS feeds, every hour) | GitHub Actions | Free |
| AI rewrite of RSS stories (optional) | Anthropic API | Paid per use — off unless you add a key |

## Folder layout

```
public/                 the website (HTML, CSS, JS, logo)
  index.html            homepage
  profile.html          reader account + saved stories → /profile
  archive.html          news archive by month/day → /archive
  category.html         /world, /india, /sports …
  admin/                admin panel  → globalpulse.co.in/admin
  assets/js/config.js   site settings (Supabase keys come from Netlify, no editing needed)
netlify/functions/      article pages (/article/…), sitemap, "Run now" button
scripts/autopublish.mjs RSS auto-publish job
scripts/backup.mjs      weekly backup of all articles
scripts/newsletter.mjs  daily top-stories email
scripts/social.mjs      Telegram / Facebook posting
scripts/instagram.mjs   Instagram auto-posting (draws the image, publishes)
scripts/fonts/          fonts used to draw Instagram images
scripts/feeds.mjs       list of RSS feeds (edit freely)
supabase/schema.sql     database tables + security rules (run once)
.github/workflows/      hourly auto-publish schedule
```

---

## Step 1 — Supabase (database)

1. Go to **supabase.com** → sign up → **New project**. Name: `globalpulse`, region: **Mumbai (ap-south-1)**. Save the database password somewhere safe.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, click **Run**.
3. **Authentication → Users → Add user → Create new user**: your email + a strong password. Tick "Auto confirm".
4. Back in **SQL Editor**, run (with your email):
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
   ```
5. **Authentication → URL Configuration**: set **Site URL** to `https://globalpulse.co.in` and add `https://globalpulse.co.in/**` under **Redirect URLs** (also add your `…netlify.app/**` address while testing). This makes the "confirm your email" and "reset password" links open your site.
6. **Project Settings → API**: copy the **Project URL** and the **anon public** key.
   You don't edit any file: the website reads them from Netlify (Step 3).
   Also copy the **service_role** key for Step 4. ⚠️ Never share the service_role key or put it anywhere except Netlify/GitHub secrets.

## Step 2 — GitHub (stores the code, runs auto-publish)

1. Sign up at **github.com** → **New repository** → name `globalpulse` → Create.
2. Click **uploading an existing file** and drag in **everything inside this folder** (including the hidden `.github` folder; if it doesn't upload, create the file `.github/workflows/autopublish.yml` in GitHub and paste its contents).
   Don't upload `node_modules` if it exists.
3. Public or private repo? **Public** gives unlimited free Actions minutes. A **private** repo gets 2,000 free minutes a month, which is enough for the hourly schedule. No passwords or keys are in the code either way: they go in Secrets (below).

## Step 3 — Netlify (website hosting)

1. Sign up at **netlify.com** with your GitHub account.
2. **Add new site → Import an existing project → GitHub → globalpulse**. Leave the build settings as they are (they come from `netlify.toml`) → **Deploy**.
3. **Site configuration → Environment variables → Add**:
   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL |
   | `SUPABASE_ANON_KEY` | your anon public key |
   | `SITE_URL` | `https://globalpulse.co.in` |
   | `GITHUB_REPO` | `your-github-username/globalpulse` |
   | `GITHUB_TOKEN` | a GitHub token (see below) — only needed for the admin "Run now" button |
   | `SUPABASE_SERVICE_ROLE_KEY` | your service_role key — needed for newsletter sign-ups (kept secret on Netlify's server) |
   | `BREVO_API_KEY` | from Step 6 (newsletter) |
   | `NEWSLETTER_FROM` | the sender address you verified in Brevo, e.g. `news@globalpulse.co.in` |

   GitHub token: GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate → Repository access: only `globalpulse` → Permissions: **Actions: Read and write** → copy the token.
4. **Deploys → Trigger deploy** so the variables take effect.
5. Open the `…netlify.app` address Netlify gives you. The site should load, empty until Step 4 runs.

## Step 4 — Turn on auto-publish

GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | your Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | your service_role key |
| `ANTHROPIC_API_KEY` | *(optional)* turns on AI rewriting |

Then **Actions → Auto-publish news → Run workflow**. In 1–3 minutes, stories appear on the site. After that it runs **every hour** by itself.
- To change how often: edit the `cron:` line in `.github/workflows/autopublish.yml` (`'*/30 * * * *'` = every 30 min).
- To change how many stories per run: Settings → Secrets and variables → Actions → **Variables** → `MAX_NEW` (default 12).

**Without an Anthropic key**, each story is published as a short summary with a clear "Read the original report" link to the source. This costs nothing.
**With a key**, Claude rewrites each story into a full article (still crediting and linking the source). Every story costs a small API charge, so watch your usage at console.anthropic.com.

## Step 5 — Connect globalpulse.co.in (GoDaddy DNS)

1. Netlify → **Domain management → Add a domain** → `globalpulse.co.in` → Verify → choose **"Set up Netlify DNS" OR "external DNS"**. The simplest option is **external DNS**: keep everything at GoDaddy.
2. In **GoDaddy → My Products → globalpulse.co.in → DNS**, set exactly what Netlify shows you. It's normally:
   - `A` record, name `@` → `75.2.60.5`
   - `CNAME` record, name `www` → `your-site-name.netlify.app`
   - Delete any old `A`/`CNAME` records for `@` and `www` that point to GoDaddy's website builder.
3. Wait 10 min to a few hours. Netlify then adds free HTTPS automatically.
4. Once it works on Netlify, you can cancel the GoDaddy Website Builder / Airo plan. **Keep the domain renewal.**

## Step 6 — Newsletter, Telegram, Facebook (optional, do any time)

### Daily email newsletter (Brevo, free: 300 emails/day)
1. Sign up at **brevo.com**. Under **Senders, Domains & Dedicated IPs → Domains**, add `globalpulse.co.in` and copy the DNS records it shows into **GoDaddy → DNS**. This stops your emails landing in spam. Then add the sender `news@globalpulse.co.in`.
2. **SMTP & API → API keys → Generate**. Copy the key.
3. Put it in two places:
   - **Netlify** environment variables: `BREVO_API_KEY`, `NEWSLETTER_FROM`, and `SUPABASE_SERVICE_ROLE_KEY` (table in Step 3), then redeploy.
   - **GitHub** → Settings → Secrets and variables → Actions: secret `BREVO_API_KEY`; variable `NEWSLETTER_FROM`.
4. That's it. Readers subscribe from the box above the footer or under each article, confirm by email, and get the top stories every morning at about **6:50 am IST**. Every email has an unsubscribe link. To send one now: GitHub → Actions → **Daily newsletter → Run workflow**.
   You can see subscribers in **Admin → Subscribers**. Past 300 subscribers, upgrade Brevo or change `DAILY_LIMIT`.

### Telegram channel auto-posting (free)
1. In Telegram, open **@BotFather** → `/newbot` → follow the steps → copy the **bot token**.
2. Create your channel (e.g. `@globalpulse_news`) → Channel settings → **Administrators → Add admin** → add your bot with "Post messages".
3. GitHub → Settings → Secrets and variables → Actions:
   - secret `TELEGRAM_BOT_TOKEN` = the bot token
   - variable `TELEGRAM_CHAT_ID` = `@globalpulse_news` (your channel's @name)

### Facebook Page auto-posting
1. Go to **developers.facebook.com** → My Apps → **Create app** (type "Business") → add the product **Facebook Login for Business**.
2. Open **Graph API Explorer** → pick your app → **Get Page Access Token** → tick `pages_manage_posts` and `pages_read_engagement` → choose your GlobalPulse Page.
3. Make it long-lived: open the **Access Token Debugger** → paste the token → **Extend Access Token**. Then in Graph API Explorer run `me/accounts` with that token. Copy your Page's `access_token` and `id`. A Page token made this way doesn't expire unless you change your password or remove the app.
4. GitHub → secrets: `FB_PAGE_TOKEN` = the page access_token; variables: `FB_PAGE_ID` = the page id.

How it works: after each hourly auto-publish, up to **4 new stories** (including ones you write in admin) go to your Telegram channel and Facebook Page. Each story is posted only once, and only stories from the last 6 hours are posted. To post only Featured/Breaking stories, add a GitHub variable `SOCIAL_ONLY_FEATURED` = `1`.

### Instagram auto-posting (@globalpulse.in_)
Already done together on 13 Dec 2026: @globalpulse.in_ is a professional account, the Meta app **GlobalPulse Poster** (App ID 1669022468021811) uses the Instagram API with Unified login, it's linked to the Globalpulse.in business portfolio, and @globalpulse.in_ is an Instagram Tester.

What's left (once GitHub is set up):
1. Meta app → **Use cases → Instagram API → Customize → API setup with Unified login → 2. Generate access tokens → Generate token** next to globalpulse.in_. Copy the token. **Never share it or paste it in chat.**
2. GitHub → Settings → Secrets and variables → Actions:
   - secret `IG_ACCESS_TOKEN` = that token
   - variable `IG_USER_ID` = `17841422674331018`
   - optional variable `IG_DAILY_MAX` (default **6** posts per 24 h) and `IG_ALL_STORIES` = `1` to post every story instead of only Featured/Breaking.
3. Netlify → Environment variables: add `IG_USER_ID` = `17841422674331018` (for the admin **Post to Instagram** button), then redeploy.
4. GitHub → Actions → **Auto-publish news → Run workflow**. Any Featured or Breaking story from the last 12 hours is posted with the GlobalPulse image and caption. After that it runs every hour automatically.

How it works:
- **Automatic:** after each hourly run, up to 2 Featured/Breaking stories are posted, at most 6 in any 24 hours. Each story is posted only once. If a token starts with "IG" it's refreshed automatically before it expires; a system-user token never expires.
- **One-click:** Admin → **Instagram** (or the **IG** button next to any story) → adjust the headline/size/photo → **📤 Post to Instagram**. You can also **Download image** and **Copy caption** to post by hand.
- Captions say "Full story: link in bio" (Instagram doesn't allow links in posts), so keep **globalpulse.co.in** in your bio.
- If posting stops, check GitHub → Actions → the latest run's "Post … to Instagram" step. A token error means you should generate a new token (step 1) and update the `IG_ACCESS_TOKEN` secret.

## Reader accounts (Sign In / Join Free)

Readers can create a free account from the **Join Free** button, sign in, and tap **☆ Save story** on any article. Their saved stories are at `globalpulse.co.in/profile`. A reader account can only save stories. It can't open the admin panel, because only accounts in the `admins` table can.

⚠️ **Emails:** Supabase's built-in email sender only sends a few emails per hour and is meant for testing. Before you announce sign-ups publicly, pick one:
- **Easiest:** Supabase → Authentication → Sign In / Providers → Email → turn **off "Confirm email"**. Readers can then sign in straight away without an email. Password-reset emails still use the limited sender.
- **Better:** Supabase → Authentication → Emails → **SMTP Settings**, and connect a free email service (for example Brevo or Resend) using your own address, such as `no-reply@globalpulse.co.in`.

## Comments

Readers must be signed in to comment, and each person can post at most 5 comments in 10 minutes. Comments appear straight away. Remove bad ones in **Admin → Comments**: **Hide** takes a comment off the site, and **Delete** removes it for good.

## Where everything is stored

| What | Where | Notes |
|---|---|---|
| Article text, headlines, categories, views | Supabase database (`articles` table) | Free plan: 500 MB. Roughly 150 MB a year with summaries only, ~400 MB a year with AI rewrites. |
| Photos you upload in admin | Supabase Storage (`covers` folder) | Free plan: 1 GB. Each photo is compressed to ~100–200 KB, so about 5,000–10,000 photos. |
| Photos on auto-published stories | Not stored: shown from the news source's own link | Uses none of your storage. |
| Reader accounts & saved stories | Supabase (Authentication + `bookmarks` table) | |
| Comments, newsletter subscribers | Supabase (`comments`, `subscribers` tables) | Subscriber emails are private: only admins can see them |
| Backups | GitHub → Actions → **Weekly backup** → download `globalpulse-backup` | Every Sunday night; each copy kept 90 days. Run it any time with **Run workflow**. |

To see how full the database is: Supabase → **Project Settings → Usage**.

## Daily use

- **Admin panel:** `globalpulse.co.in/admin` → sign in. You can edit **any** article, including auto-published ones: headline, summary, text, section, status, Featured/Breaking. You can **replace or remove the cover image** (paste a link or upload a photo) and **add photos inside the article** (⬆ Upload image or 🖼 Image link). You can also schedule posts, delete stories, manage categories, or press **⚡ Run auto-publish now**.
- **Other admin tabs:** **Comments** (hide/delete), **Instagram** (make post images), **Subscribers** (newsletter list).
- **Featured** = big story at the top of the homepage. **Breaking** = red ticker bar.
- **Add/remove RSS feeds:** edit `scripts/feeds.mjs` on GitHub.

## Google & AdSense

- Search Console: add `globalpulse.co.in`, submit `https://globalpulse.co.in/sitemap.xml` and `/news-sitemap.xml`.
- AdSense: paste your AdSense `<script>` line where it says `<!-- Google AdSense … -->` in `public/index.html`, `public/category.html` and `netlify/lib/common.mjs`, and put your line in `public/ads.txt`.

## Free-plan limits to keep in mind

- **Netlify Free:** 300 credits a month. Visitor traffic uses ~20 credits per GB. Pages are light and images load from the news sources or Supabase, not Netlify, so a starting site fits comfortably. A sudden viral spike can use up the month's credits, and the site then pauses until next month or until you upgrade.
- **Supabase Free:** 500 MB database (thousands of articles) and 1 GB file storage. Uploaded images are compressed to ~100–200 KB each. A free project pauses after a week with **no activity**, but hourly auto-publish keeps it active.
- Code changes deploy on Netlify each time you change files on GitHub (15 credits each). Publishing articles does **not** redeploy.
