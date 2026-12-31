import { useState } from 'react';
const fields = {
  driver: { vehicle: 'Vehicle number', deviceId: 'Device ID', blood: 'Blood group', medical: 'Medical notes' },
  hospital: { lat: 'Latitude', lng: 'Longitude' },
  ambulance: { vehicle: 'Ambulance number', hospital: 'Hospital ID' },
};
export default function Register({ api }) {
  const [v, set] = useState({ role: 'driver' }), [msg, setMsg] = useState('');
  const submit = async () => {
    try {
      const r = await fetch(api + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) });
      setMsg(r.ok ? 'Account created. Sign in above.' : (await r.json().catch(() => ({}))).error || 'Try again in a minute');
    } catch { setMsg('Cannot reach the server'); }
  };
  return <details>
    <summary className="cursor-pointer underline">Create an account</summary>
    <div className="mt-3 grid gap-2">
      <select className="rounded border p-2" value={v.role} onChange={e => set({ role: e.target.value })}>
        {Object.keys(fields).map(r => <option key={r}>{r}</option>)}
      </select>
      {Object.entries({ username: 'Username', password: 'Password', name: 'Name', phone: 'Phone', ...fields[v.role] }).map(([k, label]) =>
        <input key={k} className="rounded border p-2" aria-label={label} placeholder={label} type={k === 'password' ? 'password' : 'text'} value={v[k] || ''} onChange={e => set({ ...v, [k]: e.target.value })} />)}
      <button className="rounded-md bg-slate-800 p-2 text-white" onClick={submit}>Create account</button>
      <p role="status">{msg}</p>
    </div>
  </details>;
}
