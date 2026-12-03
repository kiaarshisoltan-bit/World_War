
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { Pool } = require("pg");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 10000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false
});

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
].map(([id,name,flag]) => ({id,name,flag}));

const rooms = new Map();
const socketPlayers = new Map();

function makeCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function makeId() {
  return crypto.randomUUID();
}

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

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
      room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      player_id TEXT NOT NULL REFERENCES players(id),
      country_id TEXT,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY(room_code, player_id)
    );
  `);

  const savedRooms = await pool.query(
    "SELECT * FROM rooms"
  );

  for (const row of savedRooms.rows) {
    const savedPlayers = await pool.query(
      "SELECT * FROM room_players WHERE room_code=$1",
      [row.code]
    );

    rooms.set(row.code, {
      code: row.code,
      ownerId: row.owner_id,
      capacity: row.capacity,
      status: row.status,
      players: new Map(
        savedPlayers.rows.map(p => [
          p.player_id,
          {
            id: p.player_id,
            countryId: p.country_id,
            socketId: null,
            data: p.data || {}
          }
        ])
      )
    });
  }

  console.log("WORLD WAR database initialized.");
}

async function saveRoom(room) {
  await pool.query(
    `INSERT INTO rooms(code,owner_id,capacity,status)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(code) DO UPDATE SET
     owner_id=EXCLUDED.owner_id,
     capacity=EXCLUDED.capacity,
     status=EXCLUDED.status`,
    [room.code, room.ownerId, room.capacity, room.status]
  );

  for (const player of room.players.values()) {
    await pool.query(
      `INSERT INTO room_players(room_code,player_id,country_id,data)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(room_code,player_id) DO UPDATE SET
       country_id=EXCLUDED.country_id,
       data=EXCLUDED.data`,
      [
        room.code,
        player.id,
        player.countryId,
        JSON.stringify(player.data)
      ]
    );
  }
}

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
      farms: 0,
      lumbermills: 0,
      mines: 0,
      houses: 0
    },
    era: 1,
    technology: 1
  };
}

function publicRoom(room) {
  return {
    code: room.code,
    capacity: room.capacity,
    status: room.status,
    ownerId: room.ownerId,
    players: [...room.players.values()].map(p => ({
      id: p.id,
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
      ...player.data
    });
  }
}

function refreshRoom(room) {
  io.to(room.code).emit("roomState", publicRoom(room));
  sendPrivateStates(room);
}

async function getPlayer(id, name) {
  let result = await pool.query(
    "SELECT * FROM players WHERE id=$1",
    [id]
  );

  if (result.rows.length) {
    await pool.query(
      "UPDATE players SET name=$1 WHERE id=$2",
      [name, id]
    );
    return id;
  }

  await pool.query(
    "INSERT INTO players(id,name) VALUES($1,$2)",
    [id, name]
  );

  return id;
}

io.on("connection", socket => {
  socket.on("createLobby", async (payload = {}, callback = () => {}) => {
    try {
      const name = String(payload.name || "").trim().slice(0, 20);
      const capacity = safeNumber(payload.capacity, 10);

      if (!name) return callback({error:"نام بازیکن را وارد کن."});
      if (![2,5,10,20,30,50].includes(capacity))
        return callback({error:"ظرفیت نامعتبر است."});

      const playerId = makeId();
      await getPlayer(playerId, name);

      let code;
      do {
        code = makeCode();
      } while (rooms.has(code));

      const room = {
        code,
        ownerId: playerId,
        capacity,
        status: "waiting",
        players: new Map()
      };

      room.players.set(playerId, {
        id: playerId,
        countryId: null,
        socketId: socket.id,
        data: createPlayerData()
      });

      rooms.set(code, room);
      socket.join(code);
      socketPlayers.set(socket.id, {playerId, roomCode:code});

      await saveRoom(room);
      refreshRoom(room);

      callback({ok:true, code, playerId});
    } catch (error) {
      console.error(error);
      callback({error:"ساخت لابی ناموفق بود."});
    }
  });

  socket.on("joinLobby", async (payload = {}, callback = () => {}) => {
    try {
      const code = String(payload.code || "").trim().toUpperCase();
      const name = String(payload.name || "").trim().slice(0,20);
      const room = rooms.get(code);

      if (!name) return callback({error:"نام بازیکن را وارد کن."});
      if (!room) return callback({error:"لابی پیدا نشد."});
      if (room.status !== "waiting")
        return callback({error:"بازی شروع شده است."});
      if (room.players.size >= room.capacity)
        return callback({error:"لابی پر است."});

      const playerId = makeId();
      await getPlayer(playerId, name);

      room.players.set(playerId, {
        id: playerId,
        countryId: null,
        socketId: socket.id,
        data: createPlayerData()
      });

      socket.join(code);
      socketPlayers.set(socket.id, {playerId, roomCode:code});

      await saveRoom(room);
      refreshRoom(room);

      callback({ok:true, code, playerId});
    } catch (error) {
      console.error(error);
      callback({error:"ورود به لابی ناموفق بود."});
    }
  });

  socket.on("chooseCountry", async (countryId, callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      if (!session) return callback({error:"ابتدا وارد لابی شو."});

      const room = rooms.get(session.roomCode);
      const player = room?.players.get(session.playerId);

      if (!player || room.status !== "waiting")
        return callback({error:"انتخاب کشور ممکن نیست."});

      const country = COUNTRIES.find(c => c.id === countryId);
      if (!country) return callback({error:"کشور نامعتبر است."});

      const taken = [...room.players.values()].some(
        p => p.id !== player.id && p.countryId === countryId
      );

      if (taken) return callback({error:"این کشور قبلاً انتخاب شده است."});

      player.countryId = countryId;

      await saveRoom(room);
      refreshRoom(room);
      callback({ok:true});
    } catch (error) {
      console.error(error);
      callback({error:"خطا در انتخاب کشور."});
    }
  });

  socket.on("startGame", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      if (!session) return callback({error:"وارد لابی نشده‌ای."});

      const room = rooms.get(session.roomCode);

      if (room.ownerId !== session.playerId)
        return callback({error:"فقط سازنده لابی می‌تواند بازی را شروع کند."});

      if (room.players.size < 2)
        return callback({error:"حداقل دو بازیکن لازم است."});

      if ([...room.players.values()].some(p => !p.countryId))
        return callback({error:"همه بازیکنان باید کشور انتخاب کنند."});

      room.status = "development";

      await saveRoom(room);
      refreshRoom(room);
      callback({ok:true});
    } catch (error) {
      console.error(error);
      callback({error:"شروع بازی ناموفق بود."});
    }
  });

  socket.on("buyIron", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development")
        return callback({error:"این عملیات در حال حاضر ممکن نیست."});

      if (player.data.resources.gold < 20)
        return callback({error:"طلای کافی نداری."});

      player.data.resources.gold -= 20;
      player.data.resources.iron += 10;
      await saveRoom(room);
      refreshRoom(room);
      callback({ok:true});
    } catch (error) {
      console.error(error);
      callback({error:"خرید انجام نشد."});
    }
  });

  socket.on("buildHouse", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development")
        return callback({error:"این عملیات در حال حاضر ممکن نیست."});

      const r = player.data.resources;

      if (r.wood < 20 || r.stone < 15)
        return callback({error:"منابع کافی نداری."});

      r.wood -= 20;
      r.stone -= 15;
      player.data.housing += 5;
      player.data.buildings.houses++;

      await saveRoom(room);
      refreshRoom(room);
      callback({ok:true});
    } catch (error) {
      console.error(error);
      callback({error:"ساخت خانه ناموفق بود."});
    }
  });

  socket.on("leaveLobby", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      if (!session) return callback({ok:true});

      const room = rooms.get(session.roomCode);
      const player = room?.players.get(session.playerId);

      if (room && player) {
        room.players.delete(player.id);
        socket.leave(room.code);

        if (room.players.size === 0) {
          rooms.delete(room.code);
          await pool.query("DELETE FROM rooms WHERE code=$1",[room.code]);
        } else {
          if (room.ownerId === player.id)
            room.ownerId = room.players.keys().next().value;

          await pool.query(
            "DELETE FROM room_players WHERE room_code=$1 AND player_id=$2",
            [room.code,player.id]
          );

          await saveRoom(room);
          refreshRoom(room);
        }
      }

      socketPlayers.delete(socket.id);
      callback({ok:true});
    } catch (error) {
      console.error(error);
      callback({error:"خروج ناموفق بود."});
    }
  });

  socket.on("disconnect", async () => {
    const session = socketPlayers.get(socket.id);
    if (!session) return;

    const room = rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);

    if (player) {
      player.socketId = null;
      await saveRoom(room);
      refreshRoom(room);
    }

    socketPlayers.delete(socket.id);
  });
});

app.get("/health", async (req,res) => {
  try {
    await pool.query("SELECT 1");
    res.json({
      ok:true,
      game:"WORLD WAR",
      database:"connected"
    });
  } catch (error) {
    res.status(500).json({
      ok:false,
      database:"error"
    });
  }
});

app.get("/api/countries", (req,res) => {
  res.json(COUNTRIES);
});

async function startServer() {
  try {
    await initializeDatabase();

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`WORLD WAR running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:",error);
    process.exit(1);
  }
}

startServer();
