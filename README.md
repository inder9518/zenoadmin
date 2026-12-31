# 🛡️ Studio Admin & Management Panel (Independent Application)

Yeh folder purely aapka **Admin Control Panel** hai. Ab yeh public website se completely alag hai aur ise aap alag se private URL / subdomain par host kar sakte hain (jaise `admin.yourdomain.com`).

---

## 🌟 Key Features

* **Master Admin & Staff Uploader Authentication** (Passcode & Staff User accounts)
* **High-Speed Batch Photo Uploader** (with live progress, instant cancel, DSLR original quality preservation)
* **Cloudflare R2 Folder Scanner** (Bulk import from R2 buckets)
* **Album & Event Management** (Pin protection, cover photos, event about sheets)
* **Client Selection Galleries** (PIN protected links, client favorites, approvals)
* **Site Settings & Customization** (Studio name, logo, contact, social links, layout)
* **Messages Inbox & User Role Management**

---

## 🚀 Local Development

1. **Backend shuru karein:**
   Pehle check karein ki aapka VPS backend (ya local `backend/`) chal raha hai.

2. **Dependencies install karein:**
   ```bash
   cd admin
   npm install
   ```

3. **Environment Setup:**
   `.env.example` ko copy karke `.env` banayein:
   ```bash
   cp .env.example .env
   ```
   Isme apne VPS Backend ka URL daalein:
   ```env
   VITE_BACKEND_URL=https://api.yourdomain.com
   VITE_PUBLIC_GALLERY_URL=https://photos.yourdomain.com
   ```

4. **Dev Server Start:**
   ```bash
   npm run dev
   ```
   Admin panel `http://localhost:5174` par khul jayega!

---

## 🌐 Production Build & Deployment

Admin panel ko alag subdomain (jaise `admin.yourdomain.com`) par deploy karne ke liye:

```bash
npm run build
```
Build ke baad `dist/` folder generate hoga jise aap:
* **Cloudflare Pages** (Project: `studio-admin`)
* **Vercel**
* **Netlify**
* **VPS (Nginx)**
par deploy kar sakte hain.

Deployment settings me environment variables:
* `VITE_BACKEND_URL=https://api.yourdomain.com`
* `VITE_PUBLIC_GALLERY_URL=https://photos.yourdomain.com`
* Firebase environment keys
daalna na bhulein!
