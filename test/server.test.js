const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

process.env.CHAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "talkinweb-test-"));
process.env.CHAT_RETENTION_MS = "10";

const { createServer } = require("../server");

function listen() {
  const server = createServer();
  return new Promise(resolve => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`
      });
    });
  });
}

async function requestJson(baseUrl, pathName, options = {}) {
  const response = await fetch(`${baseUrl}${pathName}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json();
  return { response, body };
}

test("root redirects to a generated room URL", async () => {
  const { server, baseUrl } = await listen();
  try {
    const response = await fetch(`${baseUrl}/`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location"), /^\/r\/[A-Za-z0-9_-]+$/);
  } finally {
    server.close();
  }
});

test("room supports text messages, read receipts, and clearing", async () => {
  const { server, baseUrl } = await listen();
  const roomId = "api-smoke";

  try {
    const initial = await requestJson(baseUrl, `/api/rooms/${roomId}`);
    assert.equal(initial.response.status, 200);
    assert.deepEqual(initial.body.room.messages, []);

    const posted = await requestJson(baseUrl, `/api/rooms/${roomId}/messages`, {
      method: "POST",
      body: JSON.stringify({
        clientId: "alice",
        name: "Alice",
        text: "Hello"
      })
    });
    assert.equal(posted.response.status, 201);
    assert.equal(posted.body.message.text, "Hello");
    assert.equal(posted.body.message.readBy.alice.name, "Alice");

    const messageId = posted.body.message.id;
    const read = await requestJson(baseUrl, `/api/rooms/${roomId}/read`, {
      method: "POST",
      body: JSON.stringify({
        clientId: "bob",
        name: "Bob",
        messageIds: [messageId]
      })
    });
    assert.equal(read.response.status, 200);
    assert.equal(read.body.room.messages[0].readBy.bob.name, "Bob");

    const cleared = await requestJson(baseUrl, `/api/rooms/${roomId}/clear`, {
      method: "POST",
      body: "{}"
    });
    assert.equal(cleared.response.status, 200);
    assert.deepEqual(cleared.body.room.messages, []);
  } finally {
    server.close();
  }
});

test("invalid room IDs and malformed images are rejected", async () => {
  const { server, baseUrl } = await listen();

  try {
    const missingRoom = await requestJson(baseUrl, "/api/rooms/bad%2Froom");
    assert.equal(missingRoom.response.status, 404);

    const badImage = await requestJson(baseUrl, "/api/rooms/image-check/messages", {
      method: "POST",
      body: JSON.stringify({
        clientId: "alice",
        name: "Alice",
        type: "image",
        image: {
          dataUrl: "data:text/plain;base64,SGVsbG8="
        }
      })
    });
    assert.equal(badImage.response.status, 400);
  } finally {
    server.close();
  }
});
