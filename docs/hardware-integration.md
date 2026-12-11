# Hardware integration plan (software specification only)

Firmware and wiring are intentionally excluded. A future device should authenticate with a provisioned device credential and send telemetry over HTTPS when online. Suggested payload:
```json
{
  "device_id":"NAVIS-001",
  "latitude":22.5726,
  "longitude":88.3639,
  "accuracy_m":8.5,
  "timestamp":"2026-11-28T10:00:00Z",
  "battery_percent":87,
  "connectivity":"online",
  "sensor_alerts":[]
}
```
Backend must validate device identity, coordinates, timestamp freshness and payload size. Buffer records on device during network loss; submit in timestamp order after reconnection. Commands must be acknowledged and have expiry. Device telemetry must be explicitly labelled real and never mixed with simulation. GSM/SMS requires an actual configured modem or provider and must report delivery status honestly.
