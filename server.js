const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DATA_DIR = process.env.CHAT_DATA_DIR
  ? path.resolve(process.env.CHAT_DATA_DIR)
  : path.join(ROOT_DIR, "data");
const ROOMS_DIR = path.join(DATA_DIR, "rooms");
const STORE_FILE = path.join(DATA_DIR, "store.json");

const PORT = Number(process.env.PORT || 3000);
const RETENTION_MS = Number(process.env.CHAT_RETENTION_MS || 30 * 60 * 1000);
const SWEEP_MS = Number(process.env.CHAT_SWEEP_MS || 60 * 1000);
const MAX_BODY_BYTES = Number(process.env.CHAT_MAX_BODY_BYTES || 12 * 1024 * 1024);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const clientsByRoom = new Map();
let store = loadStore();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function iso(now = Date.now()) {
  return new Date(now).toISOString();
}

function loadStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(ROOMS_DIR, { recursive: true });
  migrateLegacyStore();
  return { rooms: {} };
}

function migrateLegacyStore() {
  if (!fs.existsSync(STORE_FILE)) {
    return;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    if (!parsed || typeof parsed !== "object" || !parsed.rooms) {
      return;
    }

    let migrated = 0;
    let roomCount = 0;
    for (const [roomId, room] of Object.entries(parsed.rooms)) {
      if (!isValidRoomId(roomId) || !room || typeof room !== "object") {
        continue;
      }
      roomCount += 1;
      const target = roomFilePath(roomId);
      if (fs.existsSync(target)) {
        continue;
      }
      saveRoom({ ...room, id: roomId });
      migrated += 1;
    }

    if (roomCount || !Object.keys(parsed.rooms).length) {
      const backup = `${STORE_FILE}.migrated-${Date.now()}`;
      fs.renameSync(STORE_FILE, backup);
      console.log(`Migrated ${migrated} room files from ${STORE_FILE}; legacy store moved to ${backup}`);
    }
  } catch (error) {
    const backup = `${STORE_FILE}.broken-${Date.now()}`;
    fs.copyFileSync(STORE_FILE, backup);
    console.warn(`Could not read ${STORE_FILE}; backed it up to ${backup}`);
  }
}

function roomFilePath(roomId) {
  return path.join(ROOMS_DIR, `${roomId}.json`);
}

function readRoom(roomId) {
  const filePath = roomFilePath(roomId);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || parsed.id !== roomId || !Array.isArray(parsed.messages)) {
      return null;
    }
    return parsed;
  } catch (error) {
    const backup = `${filePath}.broken-${Date.now()}`;
    fs.copyFileSync(filePath, backup);
    console.warn(`Could not read ${filePath}; backed it up to ${backup}`);
    return null;
  }
}

function saveRoom(room) {
  fs.mkdirSync(ROOMS_DIR, { recursive: true });
  const filePath = roomFilePath(room.id);
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, `${JSON.stringify(room, null, 2)}\n`, "utf8");
  fs.renameSync(tmpFile, filePath);
}

function randomRoomId() {
  return crypto.randomBytes(9).toString("base64url");
}

function isValidRoomId(roomId) {
  return /^[A-Za-z0-9_-]{1,80}$/.test(roomId);
}

function decodePathPart(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

function routeParts(pathname) {
  return pathname.split("/").filter(Boolean).map(decodePathPart);
}

function getRoom(roomId) {
  if (!isValidRoomId(roomId)) {
    throw new HttpError(404, "Room not found");
  }

  const now = iso();
  if (!store.rooms[roomId]) {
    store.rooms[roomId] = readRoom(roomId) || {
      id: roomId,
      createdAt: now,
      lastVisitedAt: now,
      lastMessageAt: null,
      clearedAt: null,
      messages: []
    };
    if (store.rooms[roomId].createdAt === now) {
      saveRoom(store.rooms[roomId]);
    }
  } else {
    store.rooms[roomId].lastVisitedAt = now;
  }

  return store.rooms[roomId];
}

function clearExpiredRoom(room, now = Date.now()) {
  if (!room.messages.length || !room.lastMessageAt) {
    return false;
  }

  const lastMessageAt = Date.parse(room.lastMessageAt);
  if (Number.isNaN(lastMessageAt) || now - lastMessageAt <= RETENTION_MS) {
    return false;
  }

  room.messages = [];
  room.clearedAt = iso(now);
  room.lastMessageAt = null;
  return true;
}

function sweepExpiredRooms() {
  const changedRoomIds = [];
  const now = Date.now();
  fs.mkdirSync(ROOMS_DIR, { recursive: true });

  for (const fileName of fs.readdirSync(ROOMS_DIR)) {
    if (!fileName.endsWith(".json")) {
      continue;
    }
    const roomId = path.basename(fileName, ".json");
    if (!isValidRoomId(roomId)) {
      continue;
    }
    const room = store.rooms[roomId] || readRoom(roomId);
    if (!room) {
      continue;
    }
    if (clearExpiredRoom(room, now)) {
      saveRoom(room);
      changedRoomIds.push(room.id);
    }
  }

  if (!changedRoomIds.length) {
    return;
  }

  for (const roomId of changedRoomIds) {
    broadcastSnapshot(roomId, "expired");
  }
}

function publicRoom(room) {
  return {
    id: room.id,
    createdAt: room.createdAt,
    lastVisitedAt: room.lastVisitedAt,
    lastMessageAt: room.lastMessageAt,
    clearedAt: room.clearedAt,
    retentionMinutes: Math.round(RETENTION_MS / 60 / 1000),
    messages: room.messages
  };
}

function normalizeName(value) {
  const name = String(value || "").trim().replace(/\s+/g, " ");
  return name.slice(0, 32) || "访客";
}

function normalizeClientId(value) {
  const id = String(value || "").trim();
  if (/^[A-Za-z0-9_.:-]{1,100}$/.test(id)) {
    return id;
  }
  return crypto.createHash("sha256").update(id || "anonymous").digest("hex").slice(0, 24);
}

function senderFromPayload(payload) {
  return {
    id: normalizeClientId(payload.clientId),
    name: normalizeName(payload.name)
  };
}

function validateTextMessage(payload) {
  const text = String(payload.text || "").trim();
  if (!text) {
    throw new HttpError(400, "Message text is required");
  }
  if (text.length > 4000) {
    throw new HttpError(413, "Message text is too long");
  }
  return text;
}

function validateImageMessage(payload) {
  const image = payload.image && typeof payload.image === "object" ? payload.image : {};
  const dataUrl = String(image.dataUrl || "");
  const match = dataUrl.match(/^data:(image\/(?:png|jpe?g|gif|webp));base64,[A-Za-z0-9+/=\r\n]+$/);

  if (!match) {
    throw new HttpError(400, "Image must be a PNG, JPEG, GIF, or WebP data URL");
  }
  if (Buffer.byteLength(dataUrl, "utf8") > MAX_BODY_BYTES) {
    throw new HttpError(413, "Image is too large");
  }

  return {
    dataUrl,
    mime: match[1],
    name: String(image.name || "image").trim().slice(0, 120) || "image",
    size: Number.isFinite(Number(image.size)) ? Number(image.size) : 0
  };
}

function messageExcerpt(message) {
  if (message.text) {
    return message.text.slice(0, 120);
  }
  if (message.type === "image") {
    return message.image && message.image.name ? `图片：${message.image.name}` : "图片";
  }
  return "消息";
}

function replySnapshot(room, replyToId) {
  if (!replyToId) {
    return null;
  }

  const target = room.messages.find(message => message.id === String(replyToId));
  if (!target) {
    throw new HttpError(400, "Reply target was not found");
  }

  return {
    id: target.id,
    type: target.type,
    senderName: target.sender.name,
    text: messageExcerpt(target)
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, "Request body is too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new HttpError(400, "Request body must be JSON"));
      }
    });

    req.on("error", error => {
      if (error.code === "ECONNRESET") {
        return;
      }
      reject(error);
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(`${JSON.stringify(payload)}\n`);
}

function sendError(res, error) {
  const status = error instanceof HttpError ? error.status : 500;
  const message = status === 500 ? "Internal server error" : error.message;
  if (status === 500) {
    console.error(error);
  }
  sendJson(res, status, { error: message });
}

function sendEvent(res, payload) {
  res.write(`event: chat\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcastSnapshot(roomId, reason) {
  const clients = clientsByRoom.get(roomId);
  const room = store.rooms[roomId];
  if (!clients || !room) {
    return;
  }

  const payload = {
    type: "snapshot",
    reason,
    serverNow: iso(),
    room: publicRoom(room)
  };

  for (const res of clients) {
    sendEvent(res, payload);
  }
}

function handleEvents(req, res, roomId) {
  const room = getRoom(roomId);
  const wasCleared = clearExpiredRoom(room);
  if (wasCleared) {
    saveRoom(room);
  }

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no"
  });
  res.write(": connected\n\n");

  if (!clientsByRoom.has(roomId)) {
    clientsByRoom.set(roomId, new Set());
  }
  clientsByRoom.get(roomId).add(res);

  sendEvent(res, {
    type: "snapshot",
    reason: wasCleared ? "expired" : "connected",
    serverNow: iso(),
    room: publicRoom(room)
  });

  req.on("close", () => {
    const clients = clientsByRoom.get(roomId);
    if (!clients) {
      return;
    }
    clients.delete(res);
    if (!clients.size) {
      clientsByRoom.delete(roomId);
    }
  });
}

async function handleGetRoom(res, roomId) {
  const room = getRoom(roomId);
  const wasCleared = clearExpiredRoom(room);
  saveRoom(room);
  if (wasCleared) {
    broadcastSnapshot(roomId, "expired");
  }
  sendJson(res, 200, {
    serverNow: iso(),
    room: publicRoom(room)
  });
}

async function handlePostMessage(req, res, roomId) {
  const payload = await readJsonBody(req);
  const room = getRoom(roomId);
  const sender = senderFromPayload(payload);
  const now = iso();
  const wasCleared = clearExpiredRoom(room);
  const type = payload.type || "text";
  if (type !== "text" && type !== "image") {
    throw new HttpError(400, "Unsupported message type");
  }
  const message = {
    id: crypto.randomUUID(),
    type,
    sender,
    createdAt: now,
    readBy: {
      [sender.id]: {
        name: sender.name,
        at: now
      }
    }
  };
  const replyTo = replySnapshot(room, payload.replyTo);
  if (replyTo) {
    message.replyTo = replyTo;
  }

  if (type === "image") {
    message.image = validateImageMessage(payload);
    const caption = String(payload.text || "").trim();
    if (caption) {
      message.text = caption.slice(0, 1000);
    }
  } else {
    message.text = validateTextMessage(payload);
  }

  room.messages.push(message);
  room.lastMessageAt = now;
  room.lastVisitedAt = now;
  saveRoom(room);

  sendJson(res, 201, { message, room: publicRoom(room) });
  broadcastSnapshot(roomId, wasCleared ? "message-after-expiry" : "message");
}

async function handleClear(req, res, roomId) {
  await readJsonBody(req);
  const room = getRoom(roomId);
  const now = iso();

  room.messages = [];
  room.lastMessageAt = null;
  room.lastVisitedAt = now;
  room.clearedAt = now;
  saveRoom(room);

  sendJson(res, 200, { ok: true, room: publicRoom(room) });
  broadcastSnapshot(roomId, "cleared");
}

async function handleRead(req, res, roomId) {
  const payload = await readJsonBody(req);
  const room = getRoom(roomId);
  const wasCleared = clearExpiredRoom(room);
  const reader = senderFromPayload(payload);
  const ids = Array.isArray(payload.messageIds)
    ? new Set(payload.messageIds.map(value => String(value)))
    : null;
  const now = iso();
  let changed = wasCleared;

  for (const message of room.messages) {
    if (ids && !ids.has(message.id)) {
      continue;
    }
    message.readBy ||= {};
    const previous = message.readBy[reader.id];
    if (!previous || previous.name !== reader.name) {
      message.readBy[reader.id] = {
        name: reader.name,
        at: previous ? previous.at : now
      };
      changed = true;
    }
  }

  if (changed) {
    saveRoom(room);
    broadcastSnapshot(roomId, wasCleared ? "expired" : "read");
  }

  sendJson(res, 200, { ok: true, room: publicRoom(room) });
}

function serveFile(res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    throw new HttpError(403, "Forbidden");
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new HttpError(404, "Not found");
  }

  const ext = path.extname(filePath);
  res.writeHead(200, {
    "content-type": MIME_TYPES[ext] || "application/octet-stream",
    "cache-control": ext === ".html" ? "no-store" : "public, max-age=300"
  });
  fs.createReadStream(filePath).pipe(res);
}

async function requestHandler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const parts = routeParts(url.pathname);

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(302, { location: `/r/${randomRoomId()}` });
      res.end();
      return;
    }

    if (parts[0] === "api" && parts[1] === "rooms" && parts[2]) {
      const roomId = parts[2];
      if (req.method === "GET" && parts.length === 3) {
        await handleGetRoom(res, roomId);
        return;
      }
      if (req.method === "GET" && parts[3] === "events") {
        handleEvents(req, res, roomId);
        return;
      }
      if (req.method === "POST" && parts[3] === "messages") {
        await handlePostMessage(req, res, roomId);
        return;
      }
      if (req.method === "POST" && parts[3] === "clear") {
        await handleClear(req, res, roomId);
        return;
      }
      if (req.method === "POST" && parts[3] === "read") {
        await handleRead(req, res, roomId);
        return;
      }
    }

    if (req.method === "GET" && parts[0] === "r" && parts[1] && parts.length === 2) {
      getRoom(parts[1]);
      serveFile(res, "/index.html");
      return;
    }

    if (req.method === "GET") {
      serveFile(res, url.pathname);
      return;
    }

    throw new HttpError(404, "Not found");
  } catch (error) {
    sendError(res, error);
  }
}

function createServer() {
  return http.createServer(requestHandler);
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`TalkinWeb chat is running at http://localhost:${PORT}`);
    console.log(`Messages are stored in ${ROOMS_DIR}`);
  });
  setInterval(sweepExpiredRooms, SWEEP_MS).unref();
}

module.exports = {
  createServer,
  clearExpiredRoom,
  normalizeClientId,
  publicRoom
};
