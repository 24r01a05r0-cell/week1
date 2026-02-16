# Smart Location Accuracy & Pickup Verification System

This project is a working prototype of your **Smart Location Accuracy & Pickup Verification System for hyper-local delivery apps**.

It provides:
- **Customer module**: manual location pin refinement, entry-point tagging, house orientation, landmark image upload (base64), and instructions.
- **Rider module**: refined location feed and pickup/drop verification.
- **Admin module**: location quality and completion analytics.
- **Backend APIs** with role-based authentication.

## 1) Tech stack
- Frontend: HTML, CSS, Vanilla JS + Leaflet map
- Backend: Node.js + Express
- Database: SQLite (better-sqlite3)
- Auth: JWT + role-based access

## 2) Project structure

```txt
.
├── public/
│   ├── index.html
│   ├── app.js
│   └── styles.css
├── server.js
├── package.json
└── README.md
```

## 3) Step-by-step run guide

### Prerequisites
1. Install **Node.js 18+**.
2. Open terminal in project folder.

### Install dependencies
```bash
npm install
```

### Start server
```bash
npm start
```
Server runs at:
- `http://localhost:3000`

### Open app
- Visit `http://localhost:3000` in browser.

## 4) How to use (demo flow)

### A. Create a customer account
1. In **Create account**, enter name/email/password.
2. Select role: `customer`.
3. Click **Register**.
4. Customer panel opens with map.

### B. Save a refined location
1. Drag the map marker to your exact house gate.
2. Click **Use current map center as entry point** (optional).
3. Choose orientation: corner/inside lane/apartment/landmark-based.
4. Add clear text instructions.
5. Upload landmark image (optional).
6. Click **Save refined location**.

System stores the location and computes a **confidence score**.

### C. Create a rider account and verify
1. Register another account with role `rider`.
2. Rider panel shows location feed.
3. Click **Verify Pickup** or **Verify Drop**.

### D. Create admin account and monitor
1. Register account with role `admin`.
2. Admin panel shows:
   - total locations
   - verified drops
   - average confidence
   - completion rate

## 5) Key API endpoints

### Auth
- `POST /api/auth/register`
- `POST /api/auth/login`

### Customer
- `POST /api/locations`
- `GET /api/locations/my`

### Rider/Admin
- `GET /api/locations/rider-feed`
- `POST /api/locations/:id/verify`

### Admin
- `GET /api/admin/analytics`

## 6) Notes
- This is a **modular location accuracy component**, not a full delivery platform.
- Landmark image is stored as base64 for demo simplicity.
- You can later replace SQLite with PostgreSQL/MongoDB and connect to Google Maps/Mapbox APIs.

## 7) Suggested future improvements
- AI landmark validation
- Route-aware final 100-meter guidance
- OTP/QR pickup-drop verification
- Image storage on S3/Cloudinary instead of DB base64
- Event logging + dashboard for delivery operations
