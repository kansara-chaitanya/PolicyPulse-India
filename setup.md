# PolicyPulse India — Setup & Deployment Guide

Follow these 7 steps to connect your Google Sheets backend, deploy the web app for free, and install it on your phone.

---

## Step 1: Google Sheet Setup
1. Open [Google Sheets](https://sheets.google.com) and create a new blank spreadsheet.
2. Rename the spreadsheet to **`Insurance Policy Database`**.
3. At the bottom, rename the first tab from `Sheet1` to **`Policies`** (must match `const SHEET_NAME = "Policies";` in `Code.gs`).

---

## Step 2: Deploying `Code.gs` as a Web App
1. In your Google Sheet, click **Extensions > Apps Script**.
2. Delete any default code in the editor and paste the entire contents of `Code.gs`.
3. Update `const APP_PIN = "1234";` at the top of `Code.gs` to your own secret PIN.
4. Click **Save** (Ctrl+S / Cmd+S).
5. Click **Deploy > New deployment**.
6. Click the gear icon next to *Select type* and choose **Web app**.
7. Set:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
8. Click **Deploy**, authorize the requested Google permissions (*Review permissions > Advanced > Go to ... (unsafe) > Allow*), and copy the **Web app URL** ending in `/exec`.

> **Important:** Whenever you edit `Code.gs` in the future, you must click **Deploy > Manage deployments > Edit (pencil icon) > Version: New version > Deploy** for changes to take effect.

---

## Step 3: Automated Daily Renewal Email Alerts
1. In the Apps Script editor, click the **Triggers** (alarm clock) icon on the left sidebar.
2. Click **+ Add Trigger** (bottom right).
3. Configure:
   - **Choose which function to run:** `sendDailyRenewalAlerts`
   - **Select event source:** `Time-driven`
   - **Select type of time based trigger:** `Day timer`
   - **Select time of day:** `8am to 9am`
4. Click **Save**. You will now receive a daily HTML email summary of policies expiring in 30, 15, 7, 3, or 0 days (or overdue).

---

## Step 4: Connecting the Frontend
1. Open `app.js` in a text editor.
2. Locate line 8:
   ```js
   const API_URL = "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL";
   ```
3. Replace `"YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL"` with the `/exec` URL you copied in Step 2, then save `app.js`.

---

## Step 5: Free Hosting Options

### Option A: Netlify Drop (Fastest)
1. Go to [app.netlify.com/drop](https://app.netlify.com/drop).
2. Drag and drop your project folder containing `index.html`, `styles.css`, `app.js`, `manifest.json`, and `sw.js`.
3. Netlify will instantly give you a live HTTPS URL.

### Option B: GitHub Pages
1. Create a new repository on GitHub and upload `index.html`, `styles.css`, `app.js`, `manifest.json`, and `sw.js`.
2. Go to **Settings > Pages**.
3. Under **Branch**, select `main` and `/ (root)`, then click **Save**.
4. Your app will be live at `https://<your-username>.github.io/<repo-name>/`.

---

## Step 6: Installing as a Mobile App (PWA)
- **Android (Chrome):** Open your hosted URL in Chrome, tap the **⋮** menu, and select **Add to Home screen** (or **Install app**).
- **iOS (Safari):** Open your hosted URL in Safari, tap the **Share** icon, and select **Add to Home Screen**.

---

## Step 7: Security & Backup Best Practices
- **Enable 2-Step Verification** on your Google Account to protect your `Insurance Policy Database` sheet and Apps Script.
- **Monthly Backups:** Open your Google Sheet once a month and click **File > Download > Microsoft Excel (.xlsx)** or **Comma Separated Values (.csv)** to keep an offline backup.
