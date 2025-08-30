const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

let users = {};               // { socketId: { name, room } }
let disconnectTimers = {};    // { socketId: timeoutId }
let chatHistory = {};         // { room: [ { name, text, senderId } ] }

io.on("connection", (socket) => {

  socket.on("joinRoom", ({ name, room }) => {
    users[socket.id] = { name, room };
    socket.join(room);

    if (chatHistory[room]) socket.emit("chatHistory", chatHistory[room]);
    io.to(room).emit("systemMessage", `${name} さんが入室しました`);
    updateUserList(room);
  });

  socket.on("chatMessage", (msg) => {
    const user = users[socket.id];
    if (!user) return;
    const message = { name: user.name, text: msg, senderId: socket.id };
    if (!chatHistory[user.room]) chatHistory[user.room] = [];
    chatHistory[user.room].push(message);
    io.to(user.room).emit("chatMessage", message);
  });

  socket.on("changeName", (newName) => {
    const user = users[socket.id];
    if (!user) return;
    const oldName = user.name;
    user.name = newName;
    io.to(user.room).emit("systemMessage", `${oldName} さんが ${newName} さんに変更しました`);
    updateUserList(user.room);
  });

  // WebRTCシグナリング
  socket.on("webrtc-offer", ({ room, offer }) => socket.to(room).emit("webrtc-offer", { offer, senderId: socket.id }));
  socket.on("webrtc-answer", ({ answer, targetId }) => io.to(targetId).emit("webrtc-answer", { answer, senderId: socket.id }));
  socket.on("webrtc-ice-candidate", ({ candidate, targetId }) => io.to(targetId).emit("webrtc-ice-candidate", { candidate, senderId: socket.id }));

  socket.on("disconnect", () => {
    const user = users[socket.id];
    if (user) {
      disconnectTimers[socket.id] = setTimeout(() => {
        io.to(user.room).emit("systemMessage", `${user.name} さんが退出しました`);
        delete users[socket.id];
        delete disconnectTimers[socket.id];
        updateUserList(user.room);
      }, 3600000); // 1時間
    }
  });

  socket.on("reconnectUser", () => {
    const user = users[socket.id];
    if (user && disconnectTimers[socket.id]) {
      clearTimeout(disconnectTimers[socket.id]);
      delete disconnectTimers[socket.id];
      io.to(user.room).emit("systemMessage", `${user.name} さんが戻ってきました`);
      updateUserList(user.room);
    }
  });

  function updateUserList(room) {
    const roomUsers = Object.values(users).filter(u => u.room === room).map(u => u.name);
    io.to(room).emit("updateUsers", roomUsers);
  }

});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
