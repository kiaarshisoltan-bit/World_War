
"use strict";

// =============================================
// WORLD WAR - SERVER ENGINE
// Version 2.2
// =============================================

const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { Server } = require("socket.io");
const { Pool } = require("pg");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 10000;
const DAY_MS = 24 * 60 * 60 * 1000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false
});

// =============================================
// COUNTRIES
// =============================================

const COUNTRIES = [
  ["IR","ایران","🇮🇷"],["US","آمریکا","🇺🇸"],
  ["RU","روسیه","🇷🇺"],["CN","چین","🇨🇳"],
  ["GB","بریتانیا","🇬🇧"],["FR","فرانسه","🇫🇷"],
  ["DE","آلمان","🇩🇪"],["TR","ترکیه","🇹🇷"],
  ["SA","عربستان","🇸🇦"],["IQ","عراق","🇮🇶"],
  ["AF","افغانستان","🇦🇫"],["PK","پاکستان","🇵🇰"],
  ["IN","هند","🇮🇳"],["JP","ژاپن","🇯🇵"],
  ["KR","کره جنوبی","🇰🇷"],["BR","برزیل","🇧🇷"],
  ["CA","کانادا","🇨🇦"],["AU","استرالیا","🇦🇺"],
  ["IT","ایتالیا","🇮🇹"],["ES","اسپانیا","🇪🇸"],
  ["UA","اوکراین","🇺🇦"],["PL","لهستان","🇵🇱"],
  ["EG","مصر","🇪🇬"],["ZA","آفریقای جنوبی","🇿🇦"],
  ["MX","مکزیک","🇲🇽"],["AR","آرژانتین","🇦🇷"],
  ["ID","اندونزی","🇮🇩"],["TH","تایلند","🇹🇭"],
  ["VN","ویتنام","🇻🇳"],["MY","مالزی","🇲🇾"],
  ["SE","سوئد","🇸🇪"],["NO","نروژ","🇳🇴"],
  ["FI","فنلاند","🇫🇮"],["NL","هلند","🇳🇱"],
  ["BE","بلژیک","🇧🇪"],["CH","سوئیس","🇨🇭"],
  ["AT","اتریش","🇦🇹"],["GR","یونان","🇬🇷"],
  ["PT","پرتغال","🇵🇹"],["RO","رومانی","🇷🇴"],
  ["KZ","قزاقستان","🇰🇿"],["UZ","ازبکستان","🇺🇿"],
  ["AZ","آذربایجان","🇦🇿"],["GE","گرجستان","🇬🇪"],
  ["SY","سوریه","🇸🇾"],["LB","لبنان","🇱🇧"],
  ["JO","اردن","🇯🇴"],["QA","قطر","🇶🇦"],
  ["AE","امارات","🇦🇪"],["NZ","نیوزیلند","🇳🇿"]
].map(([id, name, flag]) => ({ id, name, flag }));

// =============================================
// GAME STATE
// =============================================

const rooms = new Map();
const socketPlayers = new Map();

function makeCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function makeId() {
  return crypto.randomUUID();
}

function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function validDuration(value) {
  return [0, 3, 7, 14, 30, 60, 90].includes(Number(value));
}

// =============================================
// PLAYER DATA
// =============================================

function createPlayerData() {
  return {
    money: 500,
    population: 10,
    housing: 20,
    food: 100,
    happiness: 70,

    resources: {
      wood: 100,
      stone: 80,
      wheat: 100,
      iron: 0,
      gold: 100,
      copper: 0,
      coal: 0,
      oil: 0
    },

    buildings: {
      farms: 1,
      lumbermills: 1,
      mines: 1,
      houses: 0
    },

    era: 1,
    technology: 1
  };
}

// =============================================
// DATABASE
// =============================================

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS room_players (
      room_code TEXT NOT NULL
        REFERENCES rooms(code) ON DELETE CASCADE,
      player_id TEXT NOT NULL
        REFERENCES players(id),
      country_id TEXT,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY(room_code, player_id)
    );
  `);

  // Add new game-duration columns to old databases.
  await pool.query(`
    ALTER TABLE rooms
    ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 0;

    ALTER TABLE rooms
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

    ALTER TABLE rooms
    ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ;
  `);

  const savedRooms = await pool.query(
    "SELECT * FROM rooms"
  );

  for (const row of savedRooms.rows) {
    const savedPlayers = await pool.query(`
      SELECT rp.*, p.name
      FROM room_players rp
      JOIN players p ON p.id = rp.player_id
      WHERE rp.room_code = $1
    `, [row.code]);

    rooms.set(row.code, {
      code: row.code,
      ownerId: row.owner_id,
      capacity: row.capacity,
      status: row.status,
      durationDays: number(row.duration_days, 0),
      startedAt: row.started_at,
      endsAt: row.ends_at,

      players: new Map(
        savedPlayers.rows.map(p => [
          p.player_id,
          {
            id: p.player_id,
            name: p.name,
            countryId: p.country_id,
            socketId: null,
            data: p.data || createPlayerData()
          }
        ])
      )
    });
  }

  console.log("WORLD WAR database initialized.");
}

// =============================================
// SAVE ROOM
// =============================================

async function saveRoom(room) {
  await pool.query(`
    INSERT INTO rooms
      (code, owner_id, capacity, status,
       duration_days, started_at, ends_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(code) DO UPDATE SET
      owner_id = EXCLUDED.owner_id,
      capacity = EXCLUDED.capacity,
      status = EXCLUDED.status,
      duration_days = EXCLUDED.duration_days,
      started_at = EXCLUDED.started_at,
      ends_at = EXCLUDED.ends_at
  `, [
    room.code,
    room.ownerId,
    room.capacity,
    room.status,
    room.durationDays,
    room.startedAt,
    room.endsAt
  ]);

  for (const player of room.players.values()) {
    await pool.query(`
      INSERT INTO room_players
        (room_code, player_id, country_id, data)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT(room_code,player_id)
      DO UPDATE SET
        country_id = EXCLUDED.country_id,
        data = EXCLUDED.data
    `, [
      room.code,
      player.id,
      player.countryId,
      JSON.stringify(player.data)
    ]);
  }
}

async function registerPlayer(id, name) {
  await pool.query(`
    INSERT INTO players(id,name)
    VALUES($1,$2)
    ON CONFLICT(id)
    DO UPDATE SET name = EXCLUDED.name
  `, [id, name]);
}

// =============================================
// ROOM INFORMATION
// =============================================

function publicRoom(room) {
  let remainingMs = null;

  if (room.endsAt && room.status === "development") {
    remainingMs = Math.max(
      0,
      new Date(room.endsAt).getTime() - Date.now()
    );
  }

  return {
    code: room.code,
    capacity: room.capacity,
    status: room.status,
    ownerId: room.ownerId,
    durationDays: room.durationDays,
    startedAt: room.startedAt,
    endsAt: room.endsAt,
    remainingMs,

    players: [...room.players.values()].map(p => ({
      id: p.id,
      name: p.name,
      countryId: p.countryId,
      country: COUNTRIES.find(c => c.id === p.countryId) || null
    }))
  };
}

function sendPrivateStates(room) {
  for (const player of room.players.values()) {
    if (!player.socketId) continue;

    io.to(player.socketId).emit("privateState", {
      playerId: player.id,
      country: COUNTRIES.find(c => c.id === player.countryId) || null,
      durationDays: room.durationDays,
      startedAt: room.startedAt,
      endsAt: room.endsAt,
      ...player.data
    });
  }
}

function refreshRoom(room) {
  io.to(room.code).emit("roomState", publicRoom(room));
  sendPrivateStates(room);
}

// =============================================
// GAME DEADLINE
// =============================================

async function checkGameDeadlines() {
  for (const room of rooms.values()) {
    if (room.status !== "development") continue;
    if (!room.endsAt) continue;

    const endTime = new Date(room.endsAt).getTime();

    if (Date.now() >= endTime) {
      room.status = "ended";

      try {
        await saveRoom(room);
        refreshRoom(room);
        console.log("Game ended:", room.code);
      } catch (error) {
        console.error("Game deadline save error:", error);
      }
    }
  }
}

setInterval(checkGameDeadlines, 15000);

// =============================================
// AUTOMATIC ECONOMY
// =============================================

async function produceResources() {
  for (const room of rooms.values()) {
    if (room.status !== "development") continue;

    let changed = false;

    for (const player of room.players.values()) {
      const data = player.data;
      const buildings = data.buildings;
      const resources = data.resources;

      const farmCount = number(buildings.farms);
      const lumbermillCount = number(buildings.lumbermills);
      const mineCount = number(buildings.mines);

      // Production per minute.
      data.food += farmCount * 5;
      resources.wood += lumbermillCount * 2;
      resources.stone += mineCount * 2;

      // Population growth.
      if (
        data.food >= 100 &&
        data.population < data.housing &&
        data.population < 50
      ) {
        data.population += 1;
        data.food -= 10;
      }

      changed = true;
    }

    if (changed) {
      try {
        await saveRoom(room);
        refreshRoom(room);
      } catch (error) {
        console.error("Economy save error:", error);
      }
    }
  }
}

setInterval(produceResources, 60 * 1000);

// =============================================
// BUILDING SYSTEM
// =============================================

const BUILDINGS = {
  farm: {
    title: "مزرعه",
    key: "farms",
    wood: 30,
    stone: 20
  },

  lumbermill: {
    title: "کارخانه چوب‌بری",
    key: "lumbermills",
    wood: 25,
    stone: 10
  },

  mine: {
    title: "معدن",
    key: "mines",
    wood: 30,
    stone: 25
  }
};

async function buildProductionBuilding(
  socket,
  type,
  callback = () => {}
) {
  try {
    const session = socketPlayers.get(socket.id);

    if (!session) {
      return callback({ error: "ابتدا وارد لابی شو." });
    }

    const room = rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);

    if (!player || room.status !== "development") {
      return callback({ error: "ساخت‌وساز فعلاً امکان‌پذیر نیست." });
    }

    const building = BUILDINGS[type];

    if (!building) {
      return callback({ error: "ساختمان نامعتبر است." });
    }

    const resources = player.data.resources;

    if (
      resources.wood < building.wood ||
      resources.stone < building.stone
    ) {
      return callback({ error: "چوب یا سنگ کافی نداری." });
    }

    resources.wood -= building.wood;
    resources.stone -= building.stone;

    player.data.buildings[building.key]++;

    await saveRoom(room);
    refreshRoom(room);

    callback({
      ok: true,
      message: `${building.title} ساخته شد.`
    });

  } catch (error) {
    console.error(error);
    callback({ error: "ساخت ساختمان ناموفق بود." });
  }
}

// =============================================
// SOCKET.IO
// =============================================

io.on("connection", socket => {
  console.log("Player connected:", socket.id);

  // ---------------------------------------------
  // CREATE LOBBY
  // ---------------------------------------------

  socket.on("createLobby", async (payload = {}, callback = () => {}) => {
    try {
      const name = String(payload.name || "")
        .trim()
        .slice(0, 20);

      const capacity = number(payload.capacity, 10);
      const durationDays = number(payload.durationDays, 7);

      if (!name) {
        return callback({ error: "نام بازیکن را وارد کن." });
      }

      if (![2, 5, 10, 20, 30, 50].includes(capacity)) {
        return callback({ error: "ظرفیت لابی نامعتبر است." });
      }

      if (!validDuration(durationDays)) {
        return callback({ error: "مدت بازی نامعتبر است." });
      }

      const playerId = makeId();
      await registerPlayer(playerId, name);

      let code;

      do {
        code = makeCode();
      } while (rooms.has(code));

      const room = {
        code,
        ownerId: playerId,
        capacity,
        status: "waiting",
        durationDays,
        startedAt: null,
        endsAt: null,
        players: new Map()
      };

      room.players.set(playerId, {
        id: playerId,
        name,
        countryId: null,
        socketId: socket.id,
        data: createPlayerData()
      });

      rooms.set(code, room);

      socket.join(code);

      socketPlayers.set(socket.id, {
        playerId,
        roomCode: code
      });

      await saveRoom(room);
      refreshRoom(room);

      callback({
        ok: true,
        code,
        playerId,
        durationDays
      });

    } catch (error) {
      console.error(error);
      callback({ error: "ساخت لابی ناموفق بود." });
    }
  });

  // ---------------------------------------------
  // JOIN LOBBY
  // ---------------------------------------------

  socket.on("joinLobby", async (payload = {}, callback = () => {}) => {
    try {
      const code = String(payload.code || "")
        .trim()
        .toUpperCase();

      const name = String(payload.name || "")
        .trim()
        .slice(0, 20);

      const room = rooms.get(code);

      if (!name) {
        return callback({ error: "نام بازیکن را وارد کن." });
      }

      if (!room) {
        return callback({ error: "لابی پیدا نشد." });
      }

      if (room.status !== "waiting") {
        return callback({ error: "بازی شروع شده است." });
      }

      if (room.players.size >= room.capacity) {
        return callback({ error: "لابی پر است." });
      }

      const playerId = makeId();
      await registerPlayer(playerId, name);

      room.players.set(playerId, {
        id: playerId,
        name,
        countryId: null,
        socketId: socket.id,
        data: createPlayerData()
      });

      socket.join(code);

      socketPlayers.set(socket.id, {
        playerId,
        roomCode: code
      });

      await saveRoom(room);
      refreshRoom(room);

      callback({
        ok: true,
        code,
        playerId,
        durationDays: room.durationDays
      });

    } catch (error) {
      console.error(error);
      callback({ error: "ورود به لابی ناموفق بود." });
    }
  });

  // ---------------------------------------------
  // CHOOSE COUNTRY
  // ---------------------------------------------

  socket.on("chooseCountry", async (countryId, callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);

      if (!session) {
        return callback({ error: "ابتدا وارد لابی شو." });
      }

      const room = rooms.get(session.roomCode);
      const player = room?.players.get(session.playerId);

      if (!player || room.status !== "waiting") {
        return callback({ error: "انتخاب کشور ممکن نیست." });
      }

      const country = COUNTRIES.find(c => c.id === countryId);

      if (!country) {
        return callback({ error: "کشور نامعتبر است." });
      }

      const taken = [...room.players.values()].some(
        p => p.id !== player.id && p.countryId === countryId
      );

      if (taken) {
        return callback({ error: "این کشور قبلاً انتخاب شده است." });
      }

      player.countryId = countryId;

      await saveRoom(room);
      refreshRoom(room);

      callback({ ok: true });

    } catch (error) {
      console.error(error);
      callback({ error: "خطا در انتخاب کشور." });
    }
  });

  // ---------------------------------------------
  // START GAME
  // ---------------------------------------------

  socket.on("startGame", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);

      if (!session) {
        return callback({ error: "وارد لابی نشده‌ای." });
      }

      const room = rooms.get(session.roomCode);

      if (!room) {
        return callback({ error: "لابی پیدا نشد." });
      }

      if (room.ownerId !== session.playerId) {
        return callback({
          error: "فقط سازنده لابی می‌تواند بازی را شروع کند."
        });
      }

      if (room.status !== "waiting") {
        return callback({ error: "این بازی قبلاً شروع شده است." });
      }

      if (room.players.size < 2) {
        return callback({ error: "حداقل دو بازیکن لازم است." });
      }

      if ([...room.players.values()].some(p => !p.countryId)) {
        return callback({
          error: "همه بازیکنان باید کشور انتخاب کنند."
        });
      }

      const startTime = new Date();

      room.status = "development";
      room.startedAt = startTime;

      room.endsAt = room.durationDays > 0
        ? new Date(startTime.getTime() + room.durationDays * DAY_MS)
        : null;

      await saveRoom(room);
      refreshRoom(room);

      callback({
        ok: true,
        startedAt: room.startedAt,
        endsAt: room.endsAt,
        durationDays: room.durationDays
      });

    } catch (error) {
      console.error(error);
      callback({ error: "شروع بازی ناموفق بود." });
    }
  });

  // ---------------------------------------------
  // BUY IRON
  // ---------------------------------------------

  socket.on("buyIron", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development") {
        return callback({ error: "این عملیات فعلاً ممکن نیست." });
      }

      if (player.data.resources.gold < 20) {
        return callback({ error: "طلای کافی نداری." });
      }

      player.data.resources.gold -= 20;
      player.data.resources.iron += 10;

      await saveRoom(room);
      refreshRoom(room);

      callback({ ok: true });

    } catch (error) {
      console.error(error);
      callback({ error: "خرید انجام نشد." });
    }
  });

  // ---------------------------------------------
  // BUILD HOUSE
  // ---------------------------------------------

  socket.on("buildHouse", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development") {
        return callback({ error: "این عملیات فعلاً ممکن نیست." });
      }

      const r = player.data.resources;

      if (r.wood < 20 || r.stone < 15) {
        return callback({ error: "منابع کافی نداری." });
      }

      r.wood -= 20;
      r.stone -= 15;

      player.data.housing += 5;
      player.data.buildings.houses++;

      await saveRoom(room);
      refreshRoom(room);

      callback({ ok: true });

    } catch (error) {
      console.error(error);
      callback({ error: "ساخت خانه ناموفق بود." });
    }
  });

  // ---------------------------------------------
  // BUILD FARM / LUMBERMILL / MINE
  // ---------------------------------------------

  socket.on("buildFarm", callback =>
    buildProductionBuilding(socket, "farm", callback)
  );

  socket.on("buildLumbermill", callback =>
    buildProductionBuilding(socket, "lumbermill", callback)
  );

  socket.on("buildMine", callback =>
    buildProductionBuilding(socket, "mine", callback)
  );

  // ---------------------------------------------
  // LEAVE LOBBY
  // ---------------------------------------------

  socket.on("leaveLobby", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);

      if (!session) {
        return callback({ ok: true });
      }

      const room = rooms.get(session.roomCode);
      const player = room?.players.get(session.playerId);

      if (room && player) {
        room.players.delete(player.id);
        socket.leave(room.code);

        await pool.query(
          `DELETE FROM room_players
           WHERE room_code=$1 AND player_id=$2`,
          [room.code, player.id]
        );

        if (room.players.size === 0) {
          rooms.delete(room.code);

          await pool.query(
            "DELETE FROM rooms WHERE code=$1",
            [room.code]
          );
        } else {
          if (room.ownerId === player.id) {
            room.ownerId = room.players.keys().next().value;
          }

          await saveRoom(room);
          refreshRoom(room);
        }
      }

      socketPlayers.delete(socket.id);
      callback({ ok: true });

    } catch (error) {
      console.error(error);
      callback({ error: "خروج ناموفق بود." });
    }
  });

  // ---------------------------------------------
  // DISCONNECT
  // ---------------------------------------------

  socket.on("disconnect", async () => {
    const session = socketPlayers.get(socket.id);

    if (!session) return;

    const room = rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);

    if (player) {
      player.socketId = null;

      try {
        await saveRoom(room);
        refreshRoom(room);
      } catch (error) {
        console.error(error);
      }
    }

    socketPlayers.delete(socket.id);

    console.log("Player disconnected:", socket.id);
  });
});

// =============================================
// HTTP ROUTES
// =============================================

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      ok: true,
      game: "WORLD WAR",
      database: "connected"
    });

  } catch (error) {
    res.status(500).json({
      ok: false,
      database: "error"
    });
  }
});

app.get("/api/countries", (req, res) => {
  res.json(COUNTRIES);
});

// =============================================
// START SERVER
// =============================================

async function startServer() {
  try {
    await initializeDatabase();

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`WORLD WAR running on port ${PORT}`);
    });

  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();
