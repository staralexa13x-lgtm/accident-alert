// The Arduino keeps all safety logic and prints one JSON line per second over serial:
// {"deviceId":"car-1","ax":0.02,"ay":0.01,"az":1.0,"distance":85,"sensorOk":true,"accident":false,"motor":true,"lat":13.13,"lng":77.56}
// Omit lat/lng when there is no GPS fix. This ESP32 only forwards the line.
// Wire Arduino TX to ESP32 GPIO16 through a voltage divider (5 V to 3.3 V); share GND.
#include <WiFi.h>
#include <HTTPClient.h>

void setup() {
  Serial2.begin(9600, SERIAL_8N1, 16, 17);
  WiFi.begin("YOUR_WIFI", "YOUR_PASSWORD");
}
void loop() {
  if (!Serial2.available()) return;
  String line = Serial2.readStringUntil('\n');
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin("http://YOUR_PC_IP:4000/api/device");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", "dev-device-key");
  http.POST(line);
  http.end();
}
