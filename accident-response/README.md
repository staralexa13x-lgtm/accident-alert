# Accident Alert Detection & Emergency Response

Run in three terminals:

    cd server && npm install && npm start
    cd client && npm install && npm run dev
    cd server && npm run sim      # fake crash after 10 s

Password for every demo account: demo123 (or DEMO_PASSWORD).
Demo usernames: driver, hospital1, hospital2, ambulance1, ambulance2, admin.
For MongoDB, copy .env.example to server/.env and run `node --env-file=.env server.js`.
Use separate tabs for driver, hospital1 and ambulance1. Sign in, then start the simulator.
(The simulated crash is nearest to hospital1.) To repeat, restart the server and simulator.

Demo only: it does not contact real emergency services. Before real use, set JWT_SECRET,
DEVICE_KEY and DEMO_PASSWORD, and use HTTPS.

Not built yet: SMS/WhatsApp/email/calls, PDF reports, analytics charts, live sensor charts,
device management page, landing page, sidebar theme, ambulance availability toggle and ETA,
search and filters, account deactivation, audit log beyond each incident timeline.
