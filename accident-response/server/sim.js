// Fake vehicle: normal readings, then a crash after 10 s. Stop with Ctrl+C.
let t = 0;
setInterval(() => {
  const accident = ++t > 10;
  const ax = t === 11 ? 2.9 : 0.05;
  fetch('http://localhost:4000/api/device', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-device-key': process.env.DEVICE_KEY || 'dev-device-key' },
    body: JSON.stringify({ deviceId: 'car-1', demo: true, ax, ay: 0, az: 1, distance: 85, sensorOk: true, accident, motor: !accident, lat: 13.1337, lng: 77.5677 }),
  }).catch(e => console.error(e.message));
}, 1000);
