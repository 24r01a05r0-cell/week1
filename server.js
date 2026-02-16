const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const db = new Database('smart_location.db');

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const initSchema = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('customer','rider','admin')) NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      entry_latitude REAL,
      entry_longitude REAL,
      orientation TEXT CHECK(orientation IN ('corner','inside_lane','apartment','landmark_based')) NOT NULL,
      instructions TEXT,
      landmark_image_base64 TEXT,
      confidence_score INTEGER NOT NULL,
      status TEXT CHECK(status IN ('pending','verified_pickup','verified_drop')) DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location_id INTEGER NOT NULL,
      rider_id INTEGER NOT NULL,
      type TEXT CHECK(type IN ('pickup','drop')) NOT NULL,
      notes TEXT,
      verified_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (location_id) REFERENCES locations(id),
      FOREIGN KEY (rider_id) REFERENCES users(id)
    );
  `);
};

initSchema();

const createToken = (user) => jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '7d' });

const authRequired = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Missing authorization token' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: `Access denied. Allowed roles: ${roles.join(', ')}` });
  }
  return next();
};

const calculateConfidenceScore = ({ instructions, landmark_image_base64, orientation, entry_latitude, entry_longitude }) => {
  let score = 45;
  if (instructions && instructions.trim().length >= 10) score += 20;
  if (landmark_image_base64) score += 20;
  if (orientation === 'corner' || orientation === 'landmark_based') score += 10;
  if (entry_latitude && entry_longitude) score += 15;
  return Math.min(score, 100);
};

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !role) {
    return res.status(400).json({ message: 'name, email, password, and role are required' });
  }
  if (!['customer', 'rider', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role' });
  }

  try {
    const hash = bcrypt.hashSync(password, 10);
    const stmt = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
    const info = stmt.run(name, email.toLowerCase(), hash, role);
    const user = { id: info.lastInsertRowid, name, role };
    return res.status(201).json({ token: createToken(user), user });
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) {
      return res.status(409).json({ message: 'Email already exists' });
    }
    return res.status(500).json({ message: 'Registration failed', error: error.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'email and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const tokenUser = { id: user.id, name: user.name, role: user.role };
  return res.json({ token: createToken(tokenUser), user: tokenUser });
});

app.post('/api/locations', authRequired, requireRole('customer'), (req, res) => {
  const {
    title,
    latitude,
    longitude,
    entry_latitude,
    entry_longitude,
    orientation,
    instructions,
    landmark_image_base64
  } = req.body;

  if (!title || latitude === undefined || longitude === undefined || !orientation) {
    return res.status(400).json({ message: 'title, latitude, longitude and orientation are required' });
  }

  const confidenceScore = calculateConfidenceScore({
    instructions,
    landmark_image_base64,
    orientation,
    entry_latitude,
    entry_longitude
  });

  try {
    const stmt = db.prepare(`
      INSERT INTO locations (
        customer_id, title, latitude, longitude, entry_latitude, entry_longitude,
        orientation, instructions, landmark_image_base64, confidence_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const info = stmt.run(
      req.user.id,
      title,
      latitude,
      longitude,
      entry_latitude || null,
      entry_longitude || null,
      orientation,
      instructions || '',
      landmark_image_base64 || null,
      confidenceScore
    );

    return res.status(201).json({
      id: info.lastInsertRowid,
      message: 'Refined location saved successfully',
      confidence_score: confidenceScore
    });
  } catch (error) {
    return res.status(400).json({ message: 'Unable to save location', error: error.message });
  }
});

app.get('/api/locations/my', authRequired, requireRole('customer'), (req, res) => {
  const rows = db.prepare(`
    SELECT l.*,
      (SELECT COUNT(*) FROM verifications v WHERE v.location_id = l.id) AS verification_count
    FROM locations l
    WHERE l.customer_id = ?
    ORDER BY l.created_at DESC
  `).all(req.user.id);

  return res.json(rows);
});

app.get('/api/locations/rider-feed', authRequired, requireRole('rider', 'admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT l.*, u.name as customer_name
    FROM locations l
    JOIN users u ON u.id = l.customer_id
    ORDER BY l.created_at DESC
    LIMIT 50
  `).all();
  return res.json(rows);
});

app.post('/api/locations/:id/verify', authRequired, requireRole('rider', 'admin'), (req, res) => {
  const locationId = Number(req.params.id);
  const { type, notes } = req.body;
  if (!['pickup', 'drop'].includes(type)) {
    return res.status(400).json({ message: 'type must be pickup or drop' });
  }

  const location = db.prepare('SELECT * FROM locations WHERE id = ?').get(locationId);
  if (!location) return res.status(404).json({ message: 'Location not found' });

  const insertVerification = db.prepare('INSERT INTO verifications (location_id, rider_id, type, notes) VALUES (?, ?, ?, ?)');
  insertVerification.run(locationId, req.user.id, type, notes || '');

  const newStatus = type === 'pickup' ? 'verified_pickup' : 'verified_drop';
  db.prepare('UPDATE locations SET status = ? WHERE id = ?').run(newStatus, locationId);

  return res.json({ message: `Location ${newStatus.replace('_', ' ')}` });
});

app.get('/api/admin/analytics', authRequired, requireRole('admin'), (req, res) => {
  const totalLocations = db.prepare('SELECT COUNT(*) AS count FROM locations').get().count;
  const verifiedDrop = db.prepare("SELECT COUNT(*) AS count FROM locations WHERE status = 'verified_drop'").get().count;
  const avgConfidence = db.prepare('SELECT ROUND(AVG(confidence_score), 2) AS score FROM locations').get().score || 0;

  return res.json({
    total_locations: totalLocations,
    verified_drop: verifiedDrop,
    avg_confidence: avgConfidence,
    completion_rate: totalLocations ? Number(((verifiedDrop / totalLocations) * 100).toFixed(2)) : 0
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Smart Location system running at http://localhost:${PORT}`);
});
