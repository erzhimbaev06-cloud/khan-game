
import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));


const rooms = new Map();

function emitToTeachers(room, event, payload) {
  Object.entries(room.players).forEach(([sid, u]) => {
    if (u.isTeacher) io.to(sid).emit(event, payload);
  });
}

io.on("connection", (socket) => {
  socket.on("joinRoom", ({ name, roomId, isTeacher }) => {
    if (!name || !roomId) {
      socket.emit("joinError", "Атыңыз бен комната кодын толтырыңыз.");
      return;
    }
    roomId = roomId.toUpperCase();

    if (!rooms.has(roomId)) {
      rooms.set(roomId, { players:{}, cards:[], currentTopic:"", currentWord:"" });
    }
    const room = rooms.get(roomId);

    socket.join(roomId);
    room.players[socket.id] = { name, isTeacher: !!isTeacher };

    socket.emit("joinSuccess", {
      roomId,
      isTeacher: !!isTeacher,
      currentTopic: room.currentTopic,
      cards: isTeacher ? room.cards : []
    });

    io.to(roomId).emit("playersUpdate", Object.values(room.players));
  });


  socket.on("submitCard", ({ roomId, topic, word, hints }) => {
    roomId = (roomId || "").toUpperCase();
    const room = rooms.get(roomId);
    if (!room) return;

    const me = room.players[socket.id] || {};
    if (!me.isTeacher) return;

    room.cards.push({
      topic: topic || "",
      word:  word  || "",
      hints: hints || "",
      revealed: false,
      owner:  me.name || "Teacher",
    });

    if (topic) {
      room.currentTopic = topic;
      io.to(roomId).emit("topicUpdate", topic); 
    }
    if (word) {
      room.currentWord = (word || "").trim().toLowerCase(); 
    }

    emitToTeachers(room, "cardsUpdate", room.cards); 
  });


  socket.on("studentAnswer", ({ roomId, word, hints }) => {
    roomId = (roomId || "").toUpperCase();
    const room = rooms.get(roomId);
    if (!room) return;

    const me = room.players[socket.id] || { name:"Оқушы" };
    const ans = (word || "").trim().toLowerCase();
    const correct = room.currentWord && ans && ans === room.currentWord;

    emitToTeachers(room, "privateAnswer", {
      name:  me.name,
      word:  (word || "").trim(),
      hints: (hints || "").trim(),
      correct
    });

    if (correct) {
      emitToTeachers(room, "correctAnswer", { name: me.name, word: (word || "").trim() });
    }
  });

  socket.on("disconnect", () => {
    for (const [roomId, room] of rooms.entries()) {
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        io.to(roomId).emit("playersUpdate", Object.values(room.players));
        if (!Object.keys(room.players).length && !room.cards.length) rooms.delete(roomId);
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Server running on", PORT));
