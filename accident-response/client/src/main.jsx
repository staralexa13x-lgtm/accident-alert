import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet';
import { io } from 'socket.io-client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import Register from './register.jsx';

const API = import.meta.env.VITE_API || 'http://localhost:4000';
const btn = 'rounded-md px-4 py-2 font-semibold text-white focus-visible:ring-4';

function Login({ onLogin }) {
  const [username, setU] = useState('driver'), [password, setP] = useState(''), [error, setE] = useState('');
  const go = async () => {
    try {
      const r = await fetch(API + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
      const d = await r.json();
      r.ok ? onLogin(d.token) : setE(d.error);
    } catch { setE('Cannot reach the server'); }
  };
  return <main className="mx-auto mt-20 grid max-w-sm gap-3 p-4">
    <h1 className="text-3xl font-bold">Accident Response</h1>
    <input className="rounded border p-2" placeholder="Username" value={username} onChange={e => setU(e.target.value)} />
    <input className="rounded border p-2" type="password" placeholder="Password" value={password} onChange={e => setP(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
    <button className={btn + ' bg-red-700'} onClick={go}>Sign in</button>
    <p role="alert" className="text-red-700">{error}</p>
    <Register api={API} />
  </main>;
}

function Dashboard({ token, onLogout }) {
  const [state, setState] = useState(null), [error, setError] = useState(''), [now, setNow] = useState(Date.now());
  const call = useCallback(async (path, body) => {
    try {
      const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      if (r.status === 401) return onLogout();
      const d = r.status === 200 || r.status === 409 ? await r.json() : null;
      if (!r.ok) return setError(d?.error || 'Request failed');
      setError(''); return d ?? true;
    } catch { setError('Connection lost. In an emergency, call 112.'); }
  }, [token]);
  const load = useCallback(async () => { const d = await call('/api/state'); if (d) setState(d); }, [call]);
  useEffect(() => {
    load();
    const s = io(API, { auth: { token } });
    s.on('changed', load).on('connect', load);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { s.close(); clearInterval(t); };
  }, [load]);

  // Ambulance shares its position while it has an active job
  const job = state?.me.role === 'ambulance' && state.incidents.find(i => i.status !== 'resolved')?.id;
  useEffect(() => {
    if (!job) return;
    const w = navigator.geolocation.watchPosition(p => call(`/api/incidents/${job}/location`, { lat: p.coords.latitude, lng: p.coords.longitude }));
    return () => navigator.geolocation.clearWatch(w);
  }, [job]);

  if (!state) return <p className="p-6">{error || 'Loading…'}</p>;
  const { me, device, incidents } = state;
  const online = device && now - device.seen < 5000;

  return <main className="mx-auto grid max-w-3xl gap-5 p-4">
    <header className="flex justify-between border-b-4 border-red-700 pb-2">
      <h1 className="text-xl font-bold">{me.name}</h1><button onClick={onLogout}>Sign out</button>
    </header>
    {error && <p role="alert" className="bg-amber-100 p-3">{error}</p>}
    {me.role === 'driver' && <section className="grid gap-3">
      <button className={btn + ' bg-red-700 py-8 text-3xl'} onClick={() => {
        if (!confirm('Send an emergency alert?')) return;
        const send = p => call('/api/sos', p ? { lat: p.coords.latitude, lng: p.coords.longitude } : {});
        navigator.geolocation.getCurrentPosition(send, () => send(), { timeout: 5000 });
      }}>Send SOS</button>
      <button className={btn + ' bg-amber-700'} onClick={() => call('/api/simulate', {})}>SIMULATE ACCIDENT (demo)</button>
      <button className="underline" onClick={() => {
        const text = prompt('Emergency contacts as name:phone, separated by commas', (me.contacts || []).map(c => c.name + ':' + c.phone).join(', '));
        if (text != null) call('/api/contacts', { contacts: text.split(',').map(x => { const [name, phone] = x.split(':').map(y => y?.trim()); return { name, phone }; }) });
      }}>Edit emergency contacts ({me.contacts?.length || 0})</button>
      <p className="font-semibold">{!online ? 'Vehicle offline' : device.accident ? 'Accident detected' : !device.sensorOk ? 'Sensor error' : device.distance < 30 ? 'Obstacle detected' : 'Monitoring active'}</p>
      {device && <dl className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
        {[['Deviation from 1 g', Math.abs(Math.hypot(device.ax, device.ay, device.az) - 1).toFixed(2) + ' g (limit 1.8)'], ['Distance', device.distance + ' cm'], ['Motor', device.motor ? 'Running' : 'Stopped'], ['GPS', device.lat != null ? `${device.lat}, ${device.lng}` : 'No fix'], ['Last update', new Date(device.seen).toLocaleTimeString()]].map(([k, v]) => <div key={k} className="border-t py-2"><dt className="text-sm text-slate-500">{k}</dt><dd>{v}</dd></div>)}
      </dl>}
    </section>}
    {me.role === 'admin' && <section className="grid gap-2">
      <p>{Object.entries(state.stats).map(([k, v]) => `${k}: ${v}`).join(', ')}</p>
      {state.pending.map(u => <p key={u.id}>{u.name} ({u.role}, {u.phone}) <button className={btn + ' bg-green-700'} onClick={() => call('/api/verify/' + u.id, {})}>Verify</button></p>)}
    </section>}
    {me.role === 'hospital' && <p>Hospital ID: {me.id}. {!me.verified && 'Waiting for admin verification.'}</p>}
    {!incidents.length && <p className="text-slate-500">No emergencies.</p>}
    {incidents.map(i => <article key={i.id} className="grid gap-3 rounded-lg border-2 p-4">
      <h2 className="font-bold">{i.demo && <span className="mr-2 rounded bg-amber-300 px-2">DEMO MODE</span>}{i.source === 'sos' ? 'Manual SOS' : 'Detected accident'} {i.id}: {i.status.replace('_', ' ')}</h2>
      {i.patient.contacts?.length > 0 && <p>Not notified automatically, please call: {i.patient.contacts.map(c => <a key={c.phone} className="mr-3 underline" href={'tel:' + c.phone}>{c.name}</a>)}</p>}
      <p>{i.patient.name}, {i.patient.vehicle}, <a className="underline" href={'tel:' + i.patient.phone}>{i.patient.phone}</a><br />Blood group {i.patient.blood}. Medical notes: {i.patient.medical}</p>
      {i.lat != null ? <MapContainer center={[i.lat, i.lng]} zoom={12} className="z-0 h-64">
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
        {[[i, 'Accident', 'red'], [i.hospitalInfo, 'Hospital', 'blue'], [i.amb, 'Ambulance', 'green']].map(([p, label, color]) => p?.lat != null && <CircleMarker key={label} center={[p.lat, p.lng]} radius={9} pathOptions={{ color }}><Tooltip permanent>{label}</Tooltip></CircleMarker>)}
      </MapContainer> : <p>No GPS location. Phone the driver.</p>}
      {i.lat != null && <a className="underline" target="_blank" href={`https://www.google.com/maps/dir/?api=1&destination=${i.lat},${i.lng}`}>Open driving directions</a>}
      <ol className="border-l-4 pl-3">{i.timeline.map((t, n) => <li key={n}><time className="text-slate-500">{new Date(t.at).toLocaleTimeString()}</time> {t.text}</li>)}</ol>
      {me.role === 'hospital' && i.status === 'alerted' && <div className="flex gap-3">
        <button className={btn + ' bg-green-700'} onClick={() => call(`/api/incidents/${i.id}/accept`, {})}>Accept and send ambulance</button>
        <button className={btn + ' bg-slate-600'} onClick={() => { const reason = prompt('Reason for declining'); if (reason) call(`/api/incidents/${i.id}/decline`, { reason }); }}>Decline</button>
      </div>}
      {me.role === 'ambulance' && i.status !== 'resolved' && <button className={btn + ' bg-blue-700'} onClick={() => call(`/api/incidents/${i.id}/advance`, {})}>
        {{ dispatched: 'Start driving', en_route: 'Arrived at vehicle', on_scene: 'Patient on board', transporting: 'Patient handed over' }[i.status]}</button>}
    </article>)}
  </main>;
}

function App() {
  const [token, setToken] = useState(null);
  return token ? <Dashboard token={token} onLogout={() => setToken(null)} /> : <Login onLogin={setToken} />;
}
createRoot(document.getElementById('root')).render(<App />);
