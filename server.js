const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Helpers ---------------------------------------------------------------
const DB_FILE = path.join(__dirname, 'db.json');

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const seed = {
      vehicles: [],
      slots: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, label: `S-${i + 1}` , occupiedBy: null })),
      entries: [],
      _meta: { nextIds: { vehicle: 1, entry: 1, slot: 11 } }
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function nowISO() { return new Date().toISOString(); }

// --- Middleware ------------------------------------------------------------
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Health ----------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: nowISO() });
});

// --- Vehicles --------------------------------------------------------------
// { id, number, owner, type }
app.get('/api/vehicles', (req, res) => {
  const db = loadDB();
  res.json(db.vehicles);
});

app.post('/api/vehicles', (req, res) => {
  const { number, owner, type } = req.body;
  if (!number || !owner || !type) return res.status(400).json({ error: 'number, owner, type are required' });
  const db = loadDB();
  const id = db._meta.nextIds.vehicle++;
  const v = { id, number, owner, type };
  db.vehicles.push(v);
  saveDB(db);
  res.status(201).json(v);
});

app.put('/api/vehicles/:id', (req, res) => {
  const id = Number(req.params.id);
  const { number, owner, type } = req.body;
  const db = loadDB();
  const idx = db.vehicles.findIndex(v => v.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Vehicle not found' });
  db.vehicles[idx] = { ...db.vehicles[idx], number, owner, type };
  saveDB(db);
  res.json(db.vehicles[idx]);
});

app.delete('/api/vehicles/:id', (req, res) => {
  const id = Number(req.params.id);
  const db = loadDB();
  const inUse = db.slots.some(s => s.occupiedBy === id);
  if (inUse) return res.status(409).json({ error: 'Vehicle is occupying a slot; release first' });
  const before = db.vehicles.length;
  db.vehicles = db.vehicles.filter(v => v.id !== id);
  if (db.vehicles.length === before) return res.status(404).json({ error: 'Vehicle not found' });
  saveDB(db);
  res.status(204).send();
});

// --- Slots -----------------------------------------------------------------
// { id, label, occupiedBy }
app.get('/api/slots', (req, res) => {
  const db = loadDB();
  res.json(db.slots);
});

app.post('/api/slots', (req, res) => {
  const { label } = req.body;
  if (!label) return res.status(400).json({ error: 'label is required' });
  const db = loadDB();
  const id = db._meta.nextIds.slot++;
  const slot = { id, label, occupiedBy: null };
  db.slots.push(slot);
  saveDB(db);
  res.status(201).json(slot);
});

app.patch('/api/slots/:id/assign', (req, res) => {
  const slotId = Number(req.params.id);
  const { vehicleId } = req.body;
  const db = loadDB();
  const slot = db.slots.find(s => s.id === slotId);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  if (slot.occupiedBy) return res.status(409).json({ error: 'Slot already occupied' });
  const vehicle = db.vehicles.find(v => v.id === Number(vehicleId));
  if (!vehicle) return res.status(400).json({ error: 'Valid vehicleId required' });
  // Prevent vehicle taking two slots
  if (db.slots.some(s => s.occupiedBy === vehicle.id)) {
    return res.status(409).json({ error: 'Vehicle already occupies a slot' });
  }
  slot.occupiedBy = vehicle.id;
  saveDB(db);
  res.json(slot);
});

app.patch('/api/slots/:id/release', (req, res) => {
  const slotId = Number(req.params.id);
  const db = loadDB();
  const slot = db.slots.find(s => s.id === slotId);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  slot.occupiedBy = null;
  saveDB(db);
  res.json(slot);
});

// --- Gate Entries ----------------------------------------------------------
// { id, vehicleId, timeIn, timeOut }
app.get('/api/entries', (req, res) => {
  const db = loadDB();
  res.json(db.entries);
});

app.post('/api/entries/checkin', (req, res) => {
  const { vehicleId } = req.body;
  const db = loadDB();
  const vehicle = db.vehicles.find(v => v.id === Number(vehicleId));
  if (!vehicle) return res.status(400).json({ error: 'Valid vehicleId required' });
  const id = db._meta.nextIds.entry++;
  const entry = { id, vehicleId: vehicle.id, timeIn: nowISO(), timeOut: null };
  db.entries.push(entry);
  saveDB(db);
  res.status(201).json(entry);
});

app.post('/api/entries/checkout', (req, res) => {
  const { entryId } = req.body;
  const db = loadDB();
  const entry = db.entries.find(e => e.id === Number(entryId));
  if (!entry) return res.status(404).json({ error: 'Entry not found' });
  if (entry.timeOut) return res.status(409).json({ error: 'Already checked out' });
  entry.timeOut = nowISO();
  saveDB(db);
  res.json(entry);
});

// --- Start -----------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});