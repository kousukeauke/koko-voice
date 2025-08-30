const socket = io();
const messages = document.getElementById("messages");
const userList = document.getElementById("userList");
const msgInput = document.getElementById("msgInput");

let name = prompt("あなたの名前を入力してください:");
let room = prompt("ルームキーを入力してください:");

socket.emit("joinRoom", { name, room });
document.getElementById("roomInfo").textContent = `ルーム: ${room}`;

// テキスト送信
document.getElementById("sendBtn").onclick = () => {
  const msg = msgInput.value;
  if (msg) { socket.emit("chatMessage", msg); msgInput.value = ""; }
};

// 履歴受信
socket.on("chatHistory", (history) => {
  history.forEach(({ name: sender, text, senderId }) => {
    const div = document.createElement("div");
    div.classList.add("message", senderId===socket.id?"self":"other");
    div.textContent = `${sender}: ${text}`;
    messages.appendChild(div);
  });
  messages.scrollTop = messages.scrollHeight;
});

// 新しいメッセージ受信
socket.on("chatMessage", ({ name: sender, text, senderId }) => {
  const div = document.createElement("div");
  div.classList.add("message", senderId===socket.id?"self":"other");
  div.textContent = `${sender}: ${text}`;
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
});

// システムメッセージ
socket.on("systemMessage", msg => {
  const div = document.createElement("div");
  div.classList.add("system"); div.textContent = msg;
  messages.appendChild(div); messages.scrollTop = messages.scrollHeight;
});

// ユーザーリスト更新
socket.on("updateUsers", (users) => {
  userList.innerHTML = "";
  users.forEach(u => { const li=document.createElement("li"); li.textContent=u; userList.appendChild(li); });
});

// 再接続対応
window.addEventListener("focus", () => socket.emit("reconnectUser"));

// ---------------- 音声通話 ----------------
let localStream;
let peerConnections = {};

document.getElementById("callBtn").onclick = async () => {
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  startCall();
};

function startCall() {
  socket.emit("updateUsers");
}

socket.on("updateUsers", (users) => {
  users.forEach(userId => {
    if (userId!==socket.id && !peerConnections[userId]) {
      const pc = new RTCPeerConnection();
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

      pc.onicecandidate = e => { if(e.candidate) socket.emit("webrtc-ice-candidate",{targetId:userId,candidate:e.candidate}); };
      pc.ontrack = e => { const audio=document.createElement("audio"); audio.srcObject=e.streams[0]; audio.autoplay=true; document.body.appendChild(audio); };

      pc.createOffer().then(offer=>{ pc.setLocalDescription(offer); socket.emit("webrtc-offer",{room,offer}); });
      peerConnections[userId]=pc;
    }
  });
});

socket.on("webrtc-offer", async ({ offer, senderId }) => {
  const pc=new RTCPeerConnection();
  localStream.getTracks().forEach(track=>pc.addTrack(track,localStream));
  pc.onicecandidate=e=>{ if(e.candidate) socket.emit("webrtc-ice-candidate",{targetId:senderId,candidate:e.candidate}); };
  pc.ontrack=e=>{ const audio=document.createElement("audio"); audio.srcObject=e.streams[0]; audio.autoplay=true; document.body.appendChild(audio); };
  await pc.setRemoteDescription(offer);
  const answer=await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit("webrtc-answer",{targetId:senderId,answer});
  peerConnections[senderId]=pc;
});

socket.on("webrtc-answer", async ({ answer, senderId }) => { await peerConnections[senderId].setRemoteDescription(answer); });
socket.on("webrtc-ice-candidate", ({ candidate, senderId }) => { peerConnections[senderId].addIceCandidate(candidate); });
