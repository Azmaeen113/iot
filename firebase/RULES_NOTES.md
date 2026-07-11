# Firebase security rules — notes

JSON rules files cannot contain comments. This document explains `database.rules.json`.

## Current demo rules

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

Any authenticated client may read and write all paths. This includes:

- ESP32 device account (email/password)
- Web app anonymous sessions

## Intentionally relaxed for lab demo

- No per-role write restrictions
- No validation of task/bed schema on write
- Staff stats writable by any authenticated client (ESP32 updates on fingerprint scan)

## Production would tighten

- Role-based rules (`auth.token.role`)
- Validate `tasks` writes (status transitions only)
- Restrict `staff/*/stats` to server/cloud functions
- Separate device credentials with write-only paths for saline/device nodes
- Rate limiting via Cloud Functions for task creation

Deploy: `firebase deploy --only database` from the `firebase/` folder.
