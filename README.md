# insta-auto-dm

Free, self-hosted Instagram **Comment-to-DM + Follow-Gate** automation built with Node.js, Express, and Meta's official Instagram Messaging & Comments API.

## Features
- **Comment-to-DM:** Replies automatically to comments on your Reels/Posts (either all comments or specific keywords).
- **Follow Gate (`REQUIRE_FOLLOW=true`):**
  - If the commenter already follows you -> sends the PDF link immediately.
  - If they don't follow you -> sends a **Follow Account** button + **"I Followed - Send PDF"** button. Once they follow and tap the button, it verifies and sends the PDF link.
- **Optional Public Comment Reply:** Posts a reply under their comment (e.g., *"Check your DM"*).
- **Webhook Signature Verification:** Verifies `X-Hub-Signature-256` from Meta.

---

## 1. Local Setup

```bash
cd D:\insta-auto-dm
npm install
copy .env.example .env
```

Edit `.env` and fill in your values (`ACCESS_TOKEN`, `IG_USER_ID`, `VERIFY_TOKEN`, `APP_SECRET`, `PDF_LINK`).

Start the server:
```bash
npm start
```

---

## 2. Free Hosting (Render.com)

1. Push `D:\insta-auto-dm` to a **GitHub** repository (`.env` is gitignored so your secrets stay safe).
2. Create a free **Web Service** on [Render](https://render.com) connected to that repo:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Add all variables from `.env.example` in Render's **Environment** tab.
4. Copy your public Render URL, e.g. `https://insta-auto-dm.onrender.com`.

---

## 3. Meta Developer App Setup (Free)

1. Go to [Meta for Developers](https://developers.facebook.com/) and create a new **App** (Business / Other -> Instagram).
2. Add the **Instagram** product (**Instagram API with Instagram Login**).
3. Connect your Instagram Professional/Creator account (`@tripath__official`) and generate an **Access Token** + note your **Instagram User ID** (`IG_USER_ID`).
4. Under **Webhooks**:
   - **Callback URL:** `https://your-render-url.onrender.com/webhook`
   - **Verify Token:** the exact `VERIFY_TOKEN` from your `.env`
   - Subscribe to fields: **`comments`** and **`messages`**
5. Test with a secondary Instagram account added under **App Roles -> Testers**.
6. Once verified, submit for **Meta App Review** (requesting `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`) with a short screen-recording demo so it works for all public users.
