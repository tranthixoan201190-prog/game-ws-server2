const http = require("http");
const WebSocket = require("ws");

const PORT = process.env.PORT || 8080;
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("WebSocket game relay server is running.");
});

const wss = new WebSocket.Server({ server });
const rooms = new Map(); // roomId -> Map(clientId -> { ws, state })

function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, new Map());
  }
  return rooms.get(roomId);
}

function broadcast(room, payload, excludeId = null) {
  const raw = JSON.stringify(payload);
  for (const [id, client] of room.entries()) {
    if (id !== excludeId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

wss.on("connection", (ws) => {
  const clientId = "p_" + Math.random().toString(36).slice(2, 9);
  let currentRoomId = null;

  ws.on("message", (message) => {
    let data;
    try {
      data = JSON.parse(message.toString());
    } catch {
      return;
    }

    if (data.type === "join") {
      currentRoomId = String(data.room || "default").trim() || "default";
      const room = getRoom(currentRoomId);

      const players = [];
      for (const [id, client] of room.entries()) {
        players.push({ id, state: client.state || {} });
      }

      room.set(clientId, {
        ws,
        state: {
          x: 0,
          y: 0,
          z: 0,
          rotY: 0,
          ...(data.state || {})
        }
      });

      ws.send(JSON.stringify({
        type: "joined",
        id: clientId,
        room: currentRoomId,
        players
      }));

      broadcast(room, {
        type: "player_joined",
        id: clientId,
        state: room.get(clientId).state
      }, clientId);
    }

    if (data.type === "state" && currentRoomId) {
      const room = getRoom(currentRoomId);
      const client = room.get(clientId);
      if (!client) return;

      const s = data.state || data;
      client.state = {
        ...client.state,
        ...(typeof s.x === "number" ? { x: s.x } : {}),
        ...(typeof s.y === "number" ? { y: s.y } : {}),
        ...(typeof s.z === "number" ? { z: s.z } : {}),
        ...(typeof s.rotY === "number" ? { rotY: s.rotY } : {})
      };

      broadcast(room, {
        type: "state",
        id: clientId,
        state: client.state
      }, clientId);
    }
  });

  ws.on("close", () => {
    if (!currentRoomId) return;
    const room = getRoom(currentRoomId);
    room.delete(clientId);
    broadcast(room, {
      type: "player_left",
      id: clientId
    });
    if (room.size === 0) {
      rooms.delete(currentRoomId);
    }
  });
});

server.listen(PORT, () => {
  console.log("Server listening on port", PORT);
});
