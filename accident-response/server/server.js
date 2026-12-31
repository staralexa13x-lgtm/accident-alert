import express from 'express';
import cors from 'cors';
import http from 'http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { load, save } from './db.js';

const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const DEVICE_KEY = process.env.DEVICE_KEY || 'dev-device-key';
const PASS = process.env.DEMO_PASSWORD || 'demo123';

// Demo data, held in memory (lost on restart)
const users = {
  driver: { id: 'd1', role: 'driver', name: 'Demo Driver', phone: '+91 90000 00001', vehicle: 'KA01AB1234', blood: 'O+', medical: 'None recorded', deviceId: 'car-1' },
  hospital1: { id: 'h1', role: 'hospital', name: 'North Demo Hospital', lat: 13.135, lng: 77.57, verified: true },
  hospital2: { id: 'h2', role: 'hospital', name: 'Central Demo Hospital', lat: 12.975, lng: 77.59, verified: true },
  ambulance1: { id: 'a1', role: 'ambulance', name: 'Ambulance 1', hospital: 'h1', free: true },
  ambulance2: { id: 'a2', role: 'ambulance', name: 'Ambulance 2', hospital: 'h2', free: true },
  admin: { id: 'x1', role: 'admin', name: 'Admin' },
};
const incidents = [], devices = {};
for (const u of Object.values(users)) Object.assign(u, { hash: bcrypt.hashSync(PASS, 10), verified: true });
await load(users, incidents);
const all = () => Object.values(users);
const byId = id => all().find(u => u.id === id);
const pub = u => { if (!u) return; const { hash, latched, ...rest } = u; return rest; };

const app = express();
app.use(cors(), express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
io.use((s, next) => { try { jwt.verify(s.handshake.auth.token, SECRET); next(); } catch { next(new Error('unauthorized')); } });
const changed = () => { save(users, incidents).catch(e => console.error('Save failed:', e.message)); io.emit('changed'); }; // carries no data; clients refetch what their role allows

const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const log = (i, text) => i.timeline.push({ text, at: Date.now() });

function assignHospital(i) {
  const ready = h => all().some(a => a.role === 'ambulance' && a.hospital === h.id && a.free && a.verified);
  const next = all().filter(u => u.role === 'hospital' && u.verified && !i.declined.includes(u.id))
    .filter(h => i.lat != null).sort((a, b) => ready(b) - ready(a) || km(i, a) - km(i, b))[0];
  i.alertedAt = Date.now();
  i.hospital = next?.id || null; i.status = next ? 'alerted' : 'unassigned';
  log(i, next ? `Alert sent to ${next.name} (${km(i, next).toFixed(1)} km)` : 'No hospital available. Admin must call emergency services.');
}
function openIncident(driver, source, loc, sensor, demo = false) {
  const open = incidents.find(i => i.driver === driver.id && i.demo === demo && i.status !== 'resolved');
  if (open) return open; // one open incident per driver
  const i = { id: 'ACC-' + Date.now(), driver: driver.id, source, demo, lat: loc?.lat, lng: loc?.lng, sensor, declined: [], timeline: [] };
  log(i, source === 'sos' ? 'SOS pressed' : 'Crash detected by vehicle');
  incidents.unshift(i); assignHospital(i); return i;
}

app.use(['/api/login', '/api/register'], rateLimit({ windowMs: 60000, limit: 20 }));
const cleanContacts = list => (Array.isArray(list) ? list : []).slice(0, 5).map(c => ({ name: String(c.name || ''), phone: String(c.phone || '') })).filter(c => c.name && c.phone);
app.post('/api/register', async (req, res) => {
  const b = req.body, str = k => String(b[k] || '').trim().slice(0, 200);
  const need = { driver: ['name', 'phone', 'vehicle', 'deviceId'], hospital: ['name', 'phone', 'lat', 'lng'], ambulance: ['name', 'phone', 'vehicle', 'hospital'] }[b.role];
  if (!need || !/^[a-z0-9]{3,20}$/.test(b.username) || String(b.password).length < 8 || need.some(k => !str(k))) return res.status(400).json({ error: 'Fill every field. Username: 3 to 20 lowercase letters or digits. Password: 8 or more characters.' });
  if (Object.hasOwn(users, b.username)) return res.status(409).json({ error: 'Username is taken' });
  const u = { id: b.role[0] + Date.now(), role: b.role, name: str('name'), phone: str('phone'), hash: await bcrypt.hash(b.password, 10) };
  if (b.role === 'driver') {
    if (all().some(x => x.deviceId === str('deviceId'))) return res.status(409).json({ error: 'Device is already registered' });
    Object.assign(u, { vehicle: str('vehicle'), deviceId: str('deviceId'), blood: str('blood'), medical: str('medical'), contacts: cleanContacts(b.contacts), verified: true });
  } else if (b.role === 'hospital') {
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return res.status(400).json({ error: 'Coordinates are not valid' });
    Object.assign(u, { lat, lng, verified: false });
  } else {
    if (byId(str('hospital'))?.role !== 'hospital') return res.status(400).json({ error: 'Unknown hospital ID' });
    Object.assign(u, { vehicle: str('vehicle'), hospital: str('hospital'), free: true, verified: false });
  }
  users[b.username] = u; changed(); res.sendStatus(201);
});
app.post('/api/login', (req, res) => {
  const u = Object.hasOwn(users, req.body.username) ? users[req.body.username] : null;
  if (!u || !bcrypt.compareSync(String(req.body.password), u.hash)) return res.status(401).json({ error: 'Wrong username or password' });
  res.json({ token: jwt.sign({ id: u.id }, SECRET, { expiresIn: '8h' }) });
});

// Vehicle hardware. Nothing here can stop the motor or clear the Arduino's latch.
app.post('/api/device', (req, res) => {
  if (req.get('x-device-key') !== DEVICE_KEY) return res.sendStatus(401);
  const d = req.body, driver = all().find(u => u.deviceId === d.deviceId);
  if (!driver) return res.sendStatus(404);
  const prev = devices[d.deviceId];
  const last = d.lat != null ? { lat: d.lat, lng: d.lng } : prev?.last; // keep last GPS fix
  devices[d.deviceId] = { ...d, last, seen: Date.now() };
  if (d.accident && !driver.latched) openIncident(driver, 'sensor', last, d, !!d.demo);
  driver.latched = !!d.accident;
  changed(); res.sendStatus(204);
});

const auth = (req, res, next) => {
  try { req.user = byId(jwt.verify(req.get('authorization')?.slice(7), SECRET).id); next(); }
  catch { res.sendStatus(401); }
};
const canSee = (u, i) => u.role === 'admin' || [i.driver, i.hospital, i.ambulance].includes(u.id);

app.get('/api/state', auth, (req, res) => {
  const u = req.user;
  res.json({
    me: pub(u),
    pending: u.role === 'admin' ? all().filter(x => !x.verified).map(pub) : [],
    stats: u.role === 'admin' ? { drivers: all().filter(x => x.role === 'driver').length, hospitals: all().filter(x => x.role === 'hospital').length, ambulances: all().filter(x => x.role === 'ambulance').length, active: incidents.filter(i => i.status !== 'resolved').length, offline: Object.values(devices).filter(d => Date.now() - d.seen > 5000).length } : null,
    device: u.deviceId ? devices[u.deviceId] : null,
    incidents: incidents.filter(i => canSee(u, i)).map(i => ({
      ...i, patient: pub(byId(i.driver)), hospitalInfo: pub(byId(i.hospital)),
    })),
  });
});

app.post('/api/sos', auth, (req, res) => {
  if (req.user.role !== 'driver') return res.sendStatus(403);
  openIncident(req.user, 'sos', req.body.lat != null ? req.body : devices[req.user.deviceId]?.last);
  changed(); res.sendStatus(201);
});

// Demo only: a clearly labelled crash at made-up coordinates
app.post('/api/simulate', auth, (req, res) => {
  if (req.user.role !== 'driver') return res.sendStatus(403);
  openIncident(req.user, 'sensor', { lat: 13.1337, lng: 77.5677 }, { simulated: true }, true);
  changed(); res.sendStatus(201);
});
app.post('/api/contacts', auth, (req, res) => {
  if (req.user.role !== 'driver') return res.sendStatus(403);
  req.user.contacts = cleanContacts(req.body.contacts); changed(); res.sendStatus(204);
});
app.post('/api/verify/:id', auth, (req, res) => {
  const u = byId(req.params.id);
  if (req.user.role !== 'admin' || !u) return res.sendStatus(403);
  u.verified = true; changed(); res.sendStatus(204);
});
setInterval(() => {
  const limit = (Number(process.env.ESCALATE_SECONDS) || 60) * 1000;
  const late = incidents.filter(i => i.status === 'alerted' && Date.now() - i.alertedAt > limit);
  for (const i of late) { i.declined.push(i.hospital); log(i, 'No response in time'); assignHospital(i); }
  if (late.length) changed();
}, 5000);

app.post('/api/incidents/:id/:action', auth, (req, res) => {
  const i = incidents.find(x => x.id === req.params.id), u = req.user, a = req.params.action;
  if (!i || !canSee(u, i)) return res.sendStatus(404);
  const fail = error => res.status(409).json({ error });
  if (u.role === 'hospital' && a === 'accept' && i.status === 'alerted') {
    const amb = all().find(x => x.role === 'ambulance' && x.hospital === u.id && x.free && x.verified);
    if (!amb) return fail('No ambulance is free. Decline to pass this on.');
    amb.free = false; i.ambulance = amb.id; i.status = 'dispatched'; log(i, `${u.name} accepted and sent ${amb.name}`);
  } else if (u.role === 'hospital' && a === 'decline' && i.status === 'alerted') {
    i.declined.push(u.id); log(i, `${u.name} declined: ${String(req.body.reason || 'no reason given').slice(0, 200)}`); assignHospital(i);
  } else if (u.role === 'ambulance' && a === 'advance') {
    const step = { dispatched: ['en_route', 'Ambulance is on the way'], en_route: ['on_scene', 'Ambulance reached the vehicle'], on_scene: ['transporting', 'Patient on board'], transporting: ['resolved', 'Patient handed over at hospital'] }[i.status];
    if (!step) return fail('Nothing to update');
    i.status = step[0]; log(i, step[1]); if (i.status === 'resolved') u.free = true;
  } else if (u.role === 'ambulance' && a === 'location') {
    i.amb = { lat: req.body.lat, lng: req.body.lng };
  } else return res.sendStatus(403);
  changed(); res.sendStatus(204);
});

server.listen(process.env.PORT || 4000, () => console.log('API on :4000'));
