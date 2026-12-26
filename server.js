const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const G = require('./public/game.js');
const { ANSWERS, GUESSES } = require('./public/words.js');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const GUESS_SET = new Set(GUESSES.map((w) => G.normWord(w)));
const BOARDS = 4;
const TRIES = 6;
const TURN_SECONDS = 45;
const ROOM_TTL = 1000 * 60 * 60 * 3;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const rooms = new Map();

function code() {
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

function newRoom() {
  let c = code();
  while (rooms.has(c)) c = code();
  const room = {
    code: c,
    rev: 1,
    status: 'waiting',
    players: [],
    turn: 0,
    turnSeconds: TURN_SECONDS,
    deadline: null,
    boards: [],
    chat: [],
    lastMove: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  rooms.set(c, room);
  return room;
}

function startRoom(room) {
  const answers = G.pickWords(BOARDS, ANSWERS);
  room.boards = answers.map((a) => G.newBoard(a, TRIES));
  room.status = 'playing';
  room.turn = 0;
  room.deadline = Date.now() + room.turnSeconds * 1000;
  room.lastMove = null;
  room.chat.push({ p: 'sys', text: 'بدأت المباراة. بالتوفيق!', ts: Date.now() });
  room.rev += 1;
}

function scores(room) {
  return room.players.map((_, i) =>
    room.boards.reduce(
      (sum, b) => sum + b.rows.filter((r) => r.p === i).reduce((s, r) => s + r.pts, 0),
      0
    )
  );
}

function passTurn(room) {
  if (room.status !== 'playing') return;
  if (room.players.length < 2) {
    room.deadline = Date.now() + room.turnSeconds * 1000;
    room.rev += 1;
    return;
  }
  room.turn = room.turn === 0 ? 1 : 0;
  room.deadline = Date.now() + room.turnSeconds * 1000;
  room.rev += 1;
  room.updatedAt = Date.now();
}

function tick(room) {
  if (room.status === 'playing' && room.deadline && Date.now() > room.deadline) passTurn(room);
}

function view(room, viewerId) {
  const sc = scores(room);
  return {
    code: room.code,
    rev: room.rev,
    status: room.status,
    turn: room.turn,
    turnSeconds: room.turnSeconds,
    deadline: room.deadline,
    serverNow: Date.now(),
    you: room.players.findIndex((p) => p.id === viewerId),
    players: room.players.map((p, i) => ({ name: p.name, score: sc[i] })),
    boards: room.boards.map((b) => ({
      rows: b.rows.map((r) => ({ l: r.l, m: r.m, p: r.p, pts: r.pts })),
      solved: b.solved,
      solvedBy: b.solvedBy,
      tries: b.tries,
      pts: b.pts,
      display: b.solved || b.rows.length >= b.tries ? b.display : null,
    })),
    chat: room.chat.slice(-30),
    lastMove: room.lastMove,
  };
}

function send(res, status, body, type) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 20000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function cleanName(name, fallback) {
  const n = String(name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 14);
  return n || fallback;
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api','room',code,action]
  const room = parts[2] ? rooms.get(String(parts[2]).toUpperCase()) : null;

  if (req.method === 'POST' && parts[1] === 'room' && parts.length === 2) {
    const body = await readBody(req);
    const r = newRoom();
    r.players.push({ id: crypto.randomUUID(), name: cleanName(body.name, 'لاعب 1') });
    return send(res, 200, { code: r.code, playerId: r.players[0].id });
  }

  if (!room) return send(res, 404, { error: 'room' });
  tick(room);

  if (req.method === 'POST' && parts[3] === 'join') {
    const body = await readBody(req);
    if (room.players.length >= 2) return send(res, 409, { error: 'full' });
    const id = crypto.randomUUID();
    room.players.push({ id, name: cleanName(body.name, 'لاعب 2') });
    room.rev += 1;
    startRoom(room);
    return send(res, 200, { code: room.code, playerId: id });
  }

  if (req.method === 'GET' && parts.length === 3) {
    const viewer = url.searchParams.get('p') || '';
    return send(res, 200, view(room, viewer));
  }

  if (req.method === 'POST' && parts[3] === 'guess') {
    const body = await readBody(req);
    const idx = room.players.findIndex((p) => p.id === body.playerId);
    if (idx < 0) return send(res, 403, { error: 'player' });
    if (room.status !== 'playing') return send(res, 409, { error: 'over' });
    if (room.turn !== idx) return send(res, 409, { error: 'turn' });
    const boardIndex = Number(body.board);
    const result = G.applyGuess(
      { boards: room.boards, status: room.status, lastMove: room.lastMove },
      boardIndex,
      idx,
      String(body.word || ''),
      GUESS_SET
    );
    if (!result.ok) return send(res, 409, { error: result.error });
    room.lastMove = { l: G.toLetters(body.word), m: result.marks, p: idx, b: boardIndex, pts: result.points };
    room.status = room.boards.every((b) => !G.boardOpen(b)) ? 'over' : 'playing';
    if (room.status === 'playing') {
      room.turn = room.turn === 0 ? 1 : 0;
      room.deadline = Date.now() + room.turnSeconds * 1000;
    }
    room.rev += 1;
    room.updatedAt = Date.now();
    return send(res, 200, view(room, body.playerId));
  }

  if (req.method === 'POST' && parts[3] === 'pass') {
    const body = await readBody(req);
    const idx = room.players.findIndex((p) => p.id === body.playerId);
    if (idx < 0) return send(res, 403, { error: 'player' });
    if (room.status === 'playing' && room.turn === idx) passTurn(room);
    return send(res, 200, view(room, body.playerId));
  }

  if (req.method === 'POST' && parts[3] === 'chat') {
    const body = await readBody(req);
    const idx = room.players.findIndex((p) => p.id === body.playerId);
    if (idx < 0) return send(res, 403, { error: 'player' });
    const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (text) {
      room.chat.push({ p: idx, text, ts: Date.now() });
      if (room.chat.length > 60) room.chat.splice(0, room.chat.length - 60);
      room.rev += 1;
      room.updatedAt = Date.now();
    }
    return send(res, 200, view(room, body.playerId));
  }

  if (req.method === 'POST' && parts[3] === 'rematch') {
    const body = await readBody(req);
    const idx = room.players.findIndex((p) => p.id === body.playerId);
    if (idx < 0) return send(res, 403, { error: 'player' });
    if (room.players.length === 2) startRoom(room);
    return send(res, 200, view(room, body.playerId));
  }

  return send(res, 404, { error: 'notfound' });
}

function staticFile(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain; charset=utf-8');
  fs.readFile(file, (err, data) => {
    if (err) {
      // unknown paths fall back to the app shell
      return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, shell) => {
        if (e2) return send(res, 404, 'not found', 'text/plain; charset=utf-8');
        return send(res, 200, shell.toString('utf8'), MIME['.html']);
      });
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/healthz') return send(res, 200, { ok: true });
    return staticFile(req, res, url);
  } catch (e) {
    return send(res, 500, { error: 'server' });
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [c, r] of rooms) if (now - r.updatedAt > ROOM_TTL) rooms.delete(c);
}, 60000);

server.listen(PORT, () => console.log('kalima listening on ' + PORT));
