# Deploy OptiSnap on Vercel

You have two ways to get OptiSnap live on Vercel. Pick one.

---

## Option A — Deploy from GitHub (recommended, ~3 minutes)

### 1. Create the GitHub repository
- Open https://github.com/new
- Repository name: `optisnap`
- Keep it Private or Public (your choice)
- Do NOT add a README / .gitignore / license (keep it empty)
- Click **Create repository**

### 2. Upload this project
- On the new empty repo page, click **"uploading an existing file"**
- Unzip `optisnap-deploy.zip` on your computer first
- Drag the **contents** of the unzipped folder (all files and folders, not the folder itself) into the GitHub upload area
- Commit message: `OptiSnap — initial deploy`
- Click **Commit changes**

### 3. Deploy with one click
Open this link (already points at your repo):

https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fvb74nerd-boop%2Foptisnap&project-name=optisnap&repository-name=optisnap

- Sign in with GitHub, press **Deploy**
- No environment variables are needed
- Your app will be live at `https://optisnap-<your-suffix>.vercel.app`

---

## Option B — Deploy with the Vercel CLI (no GitHub needed, ~2 minutes)

```bash
# unzip optisnap-deploy.zip, then inside the folder:
npm install
npm i -g vercel
vercel login
vercel --prod
```

Confirm the project settings when asked (framework: Next.js, everything else default). No env vars required.

---

## After deploying

- Every future code change pushed to the repo auto-deploys to Vercel.
- To add a custom domain: Vercel Dashboard → your project → Settings → Domains.
- The AI metadata endpoint (`/api/generate`) works out of the box with a built-in fallback generator; you can plug in a provider key later via an environment variable without touching the UI.
