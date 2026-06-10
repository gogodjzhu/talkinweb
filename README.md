# TalkinWeb

[中文](README.zh-CN.md) | English

TalkinWeb is a tiny zero-dependency chat app. Share a room URL and start
chatting with text, images, replies, and read receipts. No account is required.

![TalkinWeb screenshot](img/screenshot-01.png)

## Features

- URL-based chat rooms with anonymous local identities.
- Text, image, reply, read receipt, and clear-history support.
- Plain JSON room storage with automatic cleanup after inactivity.

## Run Locally

```bash
npm start
```

Open `http://localhost:3000`. The root path creates a new room automatically.

## Docker Run

```bash
docker run -d \
  --name talkinweb \
  --restart unless-stopped \
  -p 3000:3000 \
  -v talkinweb-data:/app/data \
  djzhu/talkinweb:latest
```

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `CHAT_DATA_DIR` | `./data` | Chat history directory |
| `CHAT_RETENTION_MS` | `1800000` | Inactive room retention time |
| `CHAT_SWEEP_MS` | `60000` | Cleanup interval |
| `CHAT_MAX_BODY_BYTES` | `12582912` | Maximum request body size |

## Data

Room history is stored as plaintext JSON under `data/rooms/` or `/app/data/rooms/`
inside Docker. Mount `/app/data` if you want history to survive container
replacement.

## Notes

- Anyone with a room URL can enter that room.
- Messages and images are stored in plaintext on the server.
- TalkinWeb is best suited for LAN, temporary collaboration, or trusted use.
- For production use, put it behind a reverse proxy and restrict access.

## License

MIT, see [LICENSE](LICENSE).
