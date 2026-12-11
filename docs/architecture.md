# Architecture overview

The browser React client communicates with FastAPI over JSON REST. Authentication uses an HMAC-signed token carried in the Authorization Bearer header. SQLAlchemy models persist user profiles, location samples, emergency events and safe zones in SQLite. Database URL is configurable for PostgreSQL migration.

## Data flow
1. User registers or logs in; backend verifies PBKDF2 hash and issues a signed, expiring token.
2. Client submits browser GPS or simulation coordinates. Pydantic validates latitude, longitude and accuracy; records retain source and mode.
3. Assistant messages are classified by transparent rules and answered using current stored location where relevant.
4. SOS requires explicit confirmation in the UI and a confirmed flag in the API request. It stores an event with the latest location. Delivery is local dashboard-only.
5. Safe-zone definitions are stored. Crossing detection and alerts are a planned feature, not active.

## Future provider boundaries
Implement interfaces for geocoder, router, GPS/device ingest, notification transport and speech engine. Future hardware should send authenticated telemetry to a dedicated device endpoint rather than impersonating a browser user.
