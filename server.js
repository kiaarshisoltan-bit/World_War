
"use strict";

// ==================================================
// WORLD WAR - SERVER ENGINE
// Version 2.4 - SESSION RECOVERY
// ==================================================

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
const HOUR_MS = 60 * 60 * 1000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false
});

// ==================================================
// COUNTRIES
// ==================================================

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

// ==================================================
// GAME STATE
// ==================================================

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

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, number(value, min)));
}

function validDuration(value) {
  return [0, 3, 7, 14, 30, 60, 90].includes(Number(value));
}

function round2(value) {
  return Math.round(number(value) * 100) / 100;
}

// ==================================================
// PLAYER DATA
// ==================================================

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
      flour: 0,
      planks: 0,
      iron: 0,
      gold: 100,
      copper: 0,
      coal: 0,
      oil: 0
    },

    military: {
      guard: 0,
      support: 0,
      engineering: 0
    },

    buildings: {
      farms: 1,
      lumbermills: 1,
      mines: 1,
      houses: 0,
      mills: 0,
      bakeries: 0,
      sawmills: 0,
      warehouses: 0
    },

    economy: {
      taxRate: 10,
      growthProgress: 0,
      lastUpdatedAt: new Date().toISOString(),
      workers: {
        available: 6,
        employed: 6,
        free: 0
      },
      storageCapacity: 500
    },

    era: 1,
    technology: 1
  };
}

function normalizePlayerData(rawData) {
  const defaults = createPlayerData();
  const raw = rawData && typeof rawData === "object" ? rawData : {};

  const data = {
    ...defaults,
    ...raw,
    resources: {
      ...defaults.resources,
      ...(raw.resources || {})
    },
    buildings: {
      ...defaults.buildings,
      ...(raw.buildings || {})
    },
    military: {
      ...defaults.military,
      ...(raw.military || {})
    },
    economy: {
      ...defaults.economy,
      ...(raw.economy || {}),
      workers: {
        ...defaults.economy.workers,
        ...(raw.economy?.workers || {})
      }
    }
  };

  data.population = Math.max(0, number(data.population, 10));
  data.housing = Math.max(0, number(data.housing, 20));
  data.food = Math.max(0, number(data.food, 100));
  data.money = number(data.money, 500);
  data.happiness = clamp(data.happiness, 0, 100);
  data.economy.taxRate = clamp(data.economy.taxRate, 5, 20);
  for (const key of Object.keys(data.military)) {
    data.military[key] = Math.max(0, Math.floor(number(data.military[key])));
  }

  if (!data.economy.lastUpdatedAt) {
    data.economy.lastUpdatedAt = new Date().toISOString();
  }

  return data;
}

// ==================================================
// DATABASE
// ==================================================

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

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 0;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_start_ratio DOUBLE PRECISION NOT NULL DEFAULT 0.6;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS peace_days INTEGER NOT NULL DEFAULT 3;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_starts_at TIMESTAMPTZ;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_started_at TIMESTAMPTZ;
  `);

  const savedRooms = await pool.query("SELECT * FROM rooms");

  for (const row of savedRooms.rows) {
    const savedPlayers = await pool.query(`
      SELECT rp.*, p.name
      FROM room_players rp
      JOIN players p ON p.id = rp.player_id
      WHERE rp.room_code = $1
    `, [row.code]);

    const room = {
      code: row.code,
      ownerId: row.owner_id,
      capacity: row.capacity,
      status: row.status,
      durationDays: number(row.duration_days, 0),
      startedAt: row.started_at,
      endsAt: row.ends_at,
      warStartRatio: number(row.war_start_ratio, 0.6),
      peaceDays: number(row.peace_days, 3),
      warStartsAt: row.war_starts_at,
      warStartedAt: row.war_started_at,
      players: new Map()
    };

    for (const p of savedPlayers.rows) {
      room.players.set(p.player_id, {
        id: p.player_id,
        name: p.name,
        countryId: p.country_id,
        socketId: null,
        data: normalizePlayerData(p.data)
      });
    }

    // Restore a war timer for rooms created by an older server version.
    if (room.status === "development" && !room.warStartsAt && room.startedAt) {
      const oldStart = new Date(room.startedAt).getTime();
      const peaceMs = room.durationDays > 0
        ? room.durationDays * DAY_MS * room.warStartRatio
        : room.peaceDays * DAY_MS;
      room.warStartsAt = new Date(oldStart + peaceMs);
    }

    // Apply economy time and war transitions that passed while the server was offline.
    if (room.status === "development") {
      advanceRoomEconomy(room, Date.now());
      if (!room.warStartedAt && room.warStartsAt && Date.now() >= new Date(room.warStartsAt).getTime()) {
        room.warStartedAt = new Date(room.warStartsAt);
      }
      if (room.endsAt && Date.now() >= new Date(room.endsAt).getTime()) {
        room.status = "ended";
      }
    }

    rooms.set(row.code, room);
    await saveRoom(room);
  }

  console.log("WORLD WAR database initialized.");
}

// ==================================================
// SAVE ROOM
// ==================================================

async function saveRoom(room) {
  await pool.query(`
    INSERT INTO rooms
      (code, owner_id, capacity, status,
       duration_days, started_at, ends_at,
       war_start_ratio, peace_days, war_starts_at, war_started_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT(code) DO UPDATE SET
      owner_id = EXCLUDED.owner_id,
      capacity = EXCLUDED.capacity,
      status = EXCLUDED.status,
      duration_days = EXCLUDED.duration_days,
      started_at = EXCLUDED.started_at,
      ends_at = EXCLUDED.ends_at,
      war_start_ratio = EXCLUDED.war_start_ratio,
      peace_days = EXCLUDED.peace_days,
      war_starts_at = EXCLUDED.war_starts_at,
      war_started_at = EXCLUDED.war_started_at
  `, [
    room.code,
    room.ownerId,
    room.capacity,
    room.status,
    room.durationDays,
    room.startedAt,
    room.endsAt,
    room.warStartRatio ?? 0.6,
    room.peaceDays ?? 3,
    room.warStartsAt ?? null,
    room.warStartedAt ?? null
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

// ==================================================
// ECONOMY: WORKFORCE
// ==================================================

const WORK_REQUIREMENTS = {
  farms: 2,
  lumbermills: 2,
  mines: 2,
  mills: 2,
  bakeries: 2,
  sawmills: 2
};

function calculateWorkers(data) {
  const available = Math.floor(data.population * 0.6);
  let remaining = available;
  let employed = 0;

  const assignments = {};

  for (const [buildingKey, workersPerBuilding] of Object.entries(WORK_REQUIREMENTS)) {
    const buildingCount = Math.max(0, number(data.buildings[buildingKey]));
    const needed = buildingCount * workersPerBuilding;
    const assigned = Math.min(needed, remaining);

    assignments[buildingKey] = assigned;
    remaining -= assigned;
    employed += assigned;
  }

  data.economy.workers = {
    available,
    employed,
    free: Math.max(0, available - employed),
    assignments
  };

  data.economy.storageCapacity =
    500 + number(data.buildings.warehouses) * 500;

  return assignments;
}

// ==================================================
// ECONOMY: STORAGE
// ==================================================

function enforceStorage(data) {
  const capacity = 500 + number(data.buildings.warehouses) * 500;
  data.economy.storageCapacity = capacity;

  for (const key of Object.keys(data.resources)) {
    data.resources[key] = round2(
      clamp(data.resources[key], 0, capacity)
    );
  }

  data.food = round2(clamp(data.food, 0, capacity));
}

// ==================================================
// ECONOMY: SIMULATION
// ==================================================

function advancePlayerEconomy(data, targetTime) {
  const targetMs = Number(targetTime);
  const previousMs = new Date(data.economy.lastUpdatedAt).getTime();

  if (!Number.isFinite(targetMs)) return false;

  if (!Number.isFinite(previousMs)) {
    data.economy.lastUpdatedAt = new Date(targetMs).toISOString();
    return false;
  }

  const elapsedMs = Math.max(0, targetMs - previousMs);
  const elapsedHours = Math.min(elapsedMs / HOUR_MS, 24 * 365);

  if (elapsedHours <= 0) return false;

  const r = data.resources;
  const b = data.buildings;
  const workers = calculateWorkers(data);

  // 1. Farm production: wheat.
  const farmWorkers = workers.farms || 0;
  r.wheat += farmWorkers * 4 * elapsedHours;

  // 2. Lumber production: wood.
  const lumberWorkers = workers.lumbermills || 0;
  r.wood += lumberWorkers * 3.5 * elapsedHours;

  // 3. Mine production: stone.
  const mineWorkers = workers.mines || 0;
  r.stone += mineWorkers * 2.5 * elapsedHours;

  // 4. Mill: wheat becomes flour.
  const millWorkers = workers.mills || 0;
  if (millWorkers > 0) {
    const possibleFlour = millWorkers * 2 * elapsedHours;
    const flourMade = Math.min(possibleFlour, r.wheat / 2);

    r.wheat -= flourMade * 2;
    r.flour += flourMade;
  }

  // 5. Bakery: flour becomes food.
  const bakeryWorkers = workers.bakeries || 0;
  if (bakeryWorkers > 0) {
    const possibleFood = bakeryWorkers * 3 * elapsedHours;
    const foodMade = Math.min(possibleFood, r.flour * 1.5);

    r.flour -= foodMade * (2 / 3);
    data.food += foodMade;
  }

  // 6. Sawmill: wood becomes planks.
  const sawmillWorkers = workers.sawmills || 0;
  if (sawmillWorkers > 0) {
    const possiblePlanks = sawmillWorkers * 2 * elapsedHours;
    const planksMade = Math.min(possiblePlanks, r.wood / 2);

    r.wood -= planksMade * 2;
    r.planks += planksMade;
  }

  // 7. Food consumption.
  const foodNeeded = data.population * 0.5 * elapsedHours;
  const foodAvailable = data.food;

  if (foodAvailable >= foodNeeded) {
    data.food -= foodNeeded;

    if (data.food > data.population * 5) {
      data.happiness += 0.08 * elapsedHours;
    }
  } else {
    data.food = 0;
    const shortageHours = elapsedHours;
    data.happiness -= 1.5 * shortageHours;
  }

  // 8. Taxes and building maintenance.
  const taxRate = clamp(data.economy.taxRate, 5, 20);
  const taxIncome = data.population * taxRate * 0.05 * elapsedHours;

  const buildingCount =
    number(b.farms) +
    number(b.lumbermills) +
    number(b.mines) +
    number(b.mills) +
    number(b.bakeries) +
    number(b.sawmills) +
    number(b.houses) +
    number(b.warehouses);

  const maintenance = buildingCount * 0.15 * elapsedHours;
  const military = data.military || {};
  const militaryUpkeepPerHour =
    number(military.guard) * 1.5 / 24 +
    number(military.support) * 2.5 / 24 +
    number(military.engineering) * 1 / 24;
  const militaryUpkeep = militaryUpkeepPerHour * elapsedHours;

  data.money += taxIncome - maintenance - militaryUpkeep;

  if (data.money < 0) {
    data.money = 0;
    data.happiness -= 0.2 * elapsedHours;
  }

  // 9. Tax impact on happiness.
  if (taxRate > 15) {
    data.happiness -= (taxRate - 15) * 0.04 * elapsedHours;
  }

  // 10. Housing and population growth.
  if (data.population > data.housing) {
    data.happiness -= 0.5 * elapsedHours;
  }

  if (
    data.population < data.housing &&
    data.population < 50 &&
    data.happiness >= 50 &&
    data.food >= data.population * 2
  ) {
    data.economy.growthProgress += elapsedHours;

    while (data.economy.growthProgress >= 24 && data.population < data.housing && data.population < 50) {
      data.economy.growthProgress -= 24;
      data.population += 1;
      data.food = Math.max(0, data.food - 5);
    }
  } else {
    data.economy.growthProgress = Math.max(
      0,
      data.economy.growthProgress - elapsedHours * 0.5
    );
  }

  data.happiness = clamp(data.happiness, 0, 100);
  data.money = round2(data.money);
  data.food = round2(data.food);

  enforceStorage(data);

  data.economy.lastUpdatedAt = new Date(targetMs).toISOString();

  calculateWorkers(data);

  return true;
}

function advanceRoomEconomy(room, now = Date.now()) {
  if (room.status !== "development") return false;

  let targetTime = now;

  if (room.endsAt) {
    targetTime = Math.min(
      now,
      new Date(room.endsAt).getTime()
    );
  }

  let changed = false;

  for (const player of room.players.values()) {
    player.data = normalizePlayerData(player.data);

    if (advancePlayerEconomy(player.data, targetTime)) {
      changed = true;
    }
  }

  if (room.endsAt && now >= new Date(room.endsAt).getTime()) {
    room.status = "ended";
    changed = true;
  }

  return changed;
}

// ==================================================
// BUILDING SYSTEM
// ==================================================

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
  },

  mill: {
    title: "آسیاب",
    key: "mills",
    wood: 40,
    stone: 25
  },

  bakery: {
    title: "نانوایی",
    key: "bakeries",
    wood: 35,
    stone: 20
  },

  sawmill: {
    title: "اره‌خانه",
    key: "sawmills",
    wood: 35,
    stone: 20
  },

  warehouse: {
    title: "انبار",
    key: "warehouses",
    wood: 50,
    stone: 40
  }
};

async function buildEconomicBuilding(socket, type, callback = () => {}) {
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

    advanceRoomEconomy(room);

    if (room.status !== "development") {
      await saveRoom(room);
      refreshRoom(room);
      return callback({ error: "زمان بازی به پایان رسیده است." });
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

    calculateWorkers(player.data);
    enforceStorage(player.data);

    await saveRoom(room);
    refreshRoom(room);

    callback({
      ok: true,
      message: `${building.title} ساخته شد.`
    });
  } catch (error) {
    console.error("Building error:", error);
    callback({ error: "ساخت ساختمان ناموفق بود." });
  }
}

// ==================================================
// ABSTRACT MILITARY SYSTEM
// ==================================================

const MILITARY_UNITS = {
  guard: {
    title: "گروه نگهبانی",
    money: 80,
    food: 10,
    iron: 0,
    wood: 0,
    power: 5,
    upkeep: 1.5
  },
  support: {
    title: "واحد پشتیبانی",
    money: 120,
    food: 8,
    iron: 5,
    wood: 0,
    power: 8,
    upkeep: 2.5
  },
  engineering: {
    title: "گروه مهندسی",
    money: 100,
    food: 6,
    iron: 0,
    wood: 15,
    power: 4,
    upkeep: 1
  }
};

function militaryPower(data) {
  const m = data.military || {};
  return Math.round(
    number(m.guard) * MILITARY_UNITS.guard.power +
    number(m.support) * MILITARY_UNITS.support.power +
    number(m.engineering) * MILITARY_UNITS.engineering.power
  );
}

async function recruitMilitaryUnit(socket, type, callback = () => {}) {
  try {
    const session = socketPlayers.get(socket.id);
    const room = rooms.get(session?.roomCode);
    const player = room?.players.get(session?.playerId);

    if (!player || room.status !== "development") {
      return callback({ error: "استخدام نیرو فقط در بازی فعال امکان‌پذیر است." });
    }

    advanceRoomEconomy(room);
    if (room.status !== "development") {
      await saveRoom(room);
      refreshRoom(room);
      return callback({ error: "زمان بازی به پایان رسیده است." });
    }

    const unit = MILITARY_UNITS[type];
    if (!unit) return callback({ error: "نوع نیرو معتبر نیست." });

    const d = player.data;
    const r = d.resources;
    if (d.money < unit.money || d.food < unit.food || r.iron < unit.iron || r.wood < unit.wood) {
      return callback({ error: "برای استخدام این نیرو، پول یا منابع کافی نداری." });
    }

    d.money -= unit.money;
    d.food -= unit.food;
    r.iron -= unit.iron;
    r.wood -= unit.wood;
    d.military[type] = number(d.military[type]) + 1;

    await saveRoom(room);
    refreshRoom(room);
    callback({ ok: true, message: `${unit.title} به مجموعه نیروهای کشور اضافه شد.` });
  } catch (error) {
    console.error("Military recruit error:", error);
    callback({ error: "استخدام نیرو انجام نشد." });
  }
}

// ==================================================
// ROOM INFORMATION
// ==================================================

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
    warStartRatio: room.warStartRatio ?? 0.6,
    peaceDays: room.peaceDays ?? 3,
    warStartsAt: room.warStartsAt,
    warStartedAt: room.warStartedAt,
    warRemainingMs: room.warStartsAt && !room.warStartedAt && room.status === "development"
      ? Math.max(0, new Date(room.warStartsAt).getTime() - Date.now())
      : 0,
    warPhase: room.status !== "development" ? room.status : (room.warStartedAt ? "war" : "peace"),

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
      warStartsAt: room.warStartsAt,
      warStartedAt: room.warStartedAt,
      warPhase: room.status !== "development" ? room.status : (room.warStartedAt ? "war" : "peace"),
      militaryPower: militaryPower(player.data),
      ...player.data
    });
  }
}

function refreshRoom(room) {
  io.to(room.code).emit("roomState", publicRoom(room));
  sendPrivateStates(room);
}

// ==================================================
// GAME DEADLINE AND ECONOMY TIMERS
// ==================================================

async function runEconomyUpdate() {
  for (const room of rooms.values()) {
    if (room.status !== "development") continue;

    try {
      const changed = advanceRoomEconomy(room);

      if (changed) {
        await saveRoom(room);
        refreshRoom(room);
      }
    } catch (error) {
      console.error("Economy update error:", error);
    }
  }
}

setInterval(runEconomyUpdate, 60 * 1000);

// Check game deadlines more frequently than the economy update.
async function checkGameDeadlines() {
  const now = Date.now();

  for (const room of rooms.values()) {
    if (room.status !== "development") continue;

    let changed = false;

    try {
      if (!room.warStartedAt && room.warStartsAt && now >= new Date(room.warStartsAt).getTime()) {
        room.warStartedAt = new Date(room.warStartsAt);
        changed = true;
        console.log("War period started:", room.code);
      }

      if (room.endsAt && now >= new Date(room.endsAt).getTime()) {
        advanceRoomEconomy(room, new Date(room.endsAt).getTime());
        room.status = "ended";
        changed = true;
        console.log("Game ended:", room.code);
      }

      if (changed) {
        await saveRoom(room);
        refreshRoom(room);
      }
    } catch (error) {
      console.error("Game deadline / war timer error:", error);
    }
  }
}

setInterval(checkGameDeadlines, 15000);

// ==================================================
// SOCKET.IO
// ==================================================

io.on("connection", socket => {
  console.log("Player connected:", socket.id);

  // -----------------------------------------------
  // RESUME EXISTING PLAYER SESSION
  // -----------------------------------------------

  socket.on("resumeSession", async (requestedPlayerId, callback = () => {}) => {
    try {
      const playerId = String(requestedPlayerId || "").trim();

      if (!playerId || playerId.length > 64) {
        return callback({
          ok: false,
          error: "شناسه بازیکن معتبر نیست."
        });
      }

      let matchedRoom = null;
      let matchedPlayer = null;

      for (const room of rooms.values()) {
        const player = room.players.get(playerId);

        if (player) {
          matchedRoom = room;
          matchedPlayer = player;
          break;
        }
      }

      if (!matchedRoom || !matchedPlayer) {
        return callback({
          ok: false,
          error: "نشست قبلی پیدا نشد. دوباره وارد لابی شو."
        });
      }

      // Replace an older connection without allowing its disconnect
      // handler to mark the new connection as offline.
      const previousSocketId = matchedPlayer.socketId;

      if (previousSocketId && previousSocketId !== socket.id) {
        socketPlayers.delete(previousSocketId);

        const previousSocket = io.sockets.sockets.get(previousSocketId);
        if (previousSocket) {
          previousSocket.disconnect(true);
        }
      }

      matchedPlayer.socketId = socket.id;
      socket.join(matchedRoom.code);

      socketPlayers.set(socket.id, {
        playerId: matchedPlayer.id,
        roomCode: matchedRoom.code
      });

      if (matchedRoom.status === "development") {
        advanceRoomEconomy(matchedRoom);
      }

      await saveRoom(matchedRoom);
      refreshRoom(matchedRoom);

      callback({
        ok: true,
        code: matchedRoom.code,
        playerId: matchedPlayer.id,
        status: matchedRoom.status,
        durationDays: matchedRoom.durationDays
      });

      console.log(
        "Player session resumed:",
        matchedPlayer.id,
        "in room:",
        matchedRoom.code
      );
    } catch (error) {
      console.error("Resume session error:", error);
      callback({
        ok: false,
        error: "بازیابی نشست ناموفق بود. دوباره تلاش کن."
      });
    }
  });

  // -----------------------------------------------
  // CREATE LOBBY
  // -----------------------------------------------

  socket.on("createLobby", async (payload = {}, callback = () => {}) => {
    try {
      const name = String(payload.name || "")
        .trim()
        .slice(0, 20);

      const capacity = number(payload.capacity, 10);
      const durationDays = number(payload.durationDays, 7);
      const warStartRatio = number(payload.warStartRatio, 0.6);
      const peaceDays = Math.floor(number(payload.peaceDays, 3));

      if (!name) {
        return callback({ error: "نام بازیکن را وارد کن." });
      }

      if (![2, 5, 10, 20, 30, 50].includes(capacity)) {
        return callback({ error: "ظرفیت لابی نامعتبر است." });
      }

      if (!validDuration(durationDays)) {
        return callback({ error: "مدت بازی نامعتبر است." });
      }

      if (![0, 0.2, 0.4, 0.6, 0.8].includes(warStartRatio)) {
        return callback({ error: "زمان شروع جنگ نامعتبر است." });
      }

      if (peaceDays < 1 || peaceDays > 365) {
        return callback({ error: "مدت صلح باید بین ۱ تا ۳۶۵ روز باشد." });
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
        warStartRatio,
        peaceDays,
        warStartsAt: null,
        warStartedAt: null,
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
        durationDays,
        warStartRatio,
        peaceDays
      });
    } catch (error) {
      console.error("Create lobby error:", error);
      callback({ error: "ساخت لابی ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // JOIN LOBBY
  // -----------------------------------------------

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
      console.error("Join lobby error:", error);
      callback({ error: "ورود به لابی ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // CHOOSE COUNTRY
  // -----------------------------------------------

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
      console.error("Choose country error:", error);
      callback({ error: "خطا در انتخاب کشور." });
    }
  });

  // -----------------------------------------------
  // START GAME
  // -----------------------------------------------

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

      const peaceDurationMs = room.durationDays > 0
        ? room.durationDays * DAY_MS * (room.warStartRatio ?? 0.6)
        : (room.peaceDays ?? 3) * DAY_MS;

      room.warStartsAt = new Date(startTime.getTime() + peaceDurationMs);
      room.warStartedAt = peaceDurationMs <= 0 ? startTime : null;

      for (const player of room.players.values()) {
        player.data = normalizePlayerData(player.data);
        player.data.economy.lastUpdatedAt = startTime.toISOString();
        calculateWorkers(player.data);
      }

      await saveRoom(room);
      refreshRoom(room);

      callback({
        ok: true,
        startedAt: room.startedAt,
        endsAt: room.endsAt,
        durationDays: room.durationDays,
        warStartsAt: room.warStartsAt,
        warStartedAt: room.warStartedAt
      });
    } catch (error) {
      console.error("Start game error:", error);
      callback({ error: "شروع بازی ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // BUILDING EVENTS
  // -----------------------------------------------

  socket.on("buildFarm", callback =>
    buildEconomicBuilding(socket, "farm", callback)
  );

  socket.on("buildLumbermill", callback =>
    buildEconomicBuilding(socket, "lumbermill", callback)
  );

  socket.on("buildMine", callback =>
    buildEconomicBuilding(socket, "mine", callback)
  );

  socket.on("buildMill", callback =>
    buildEconomicBuilding(socket, "mill", callback)
  );

  socket.on("buildBakery", callback =>
    buildEconomicBuilding(socket, "bakery", callback)
  );

  socket.on("buildSawmill", callback =>
    buildEconomicBuilding(socket, "sawmill", callback)
  );

  socket.on("buildWarehouse", callback =>
    buildEconomicBuilding(socket, "warehouse", callback)
  );

  // -----------------------------------------------
  // RECRUIT ABSTRACT MILITARY UNITS
  // -----------------------------------------------

  socket.on("recruitUnit", (type, callback) =>
    recruitMilitaryUnit(socket, type, callback)
  );

  // -----------------------------------------------
  // BUILD HOUSE
  // -----------------------------------------------

  socket.on("buildHouse", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development") {
        return callback({ error: "این عملیات فعلاً ممکن نیست." });
      }

      advanceRoomEconomy(room);

      if (room.status !== "development") {
        await saveRoom(room);
        refreshRoom(room);
        return callback({ error: "زمان بازی به پایان رسیده است." });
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

      callback({ ok: true, message: "خانه ساخته شد." });
    } catch (error) {
      console.error("House error:", error);
      callback({ error: "ساخت خانه ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // SET TAX RATE
  // -----------------------------------------------

  socket.on("setTaxRate", async (requestedRate, callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development") {
        return callback({ error: "تغییر مالیات فعلاً ممکن نیست." });
      }

      advanceRoomEconomy(room);

      if (room.status !== "development") {
        await saveRoom(room);
        refreshRoom(room);
        return callback({ error: "زمان بازی به پایان رسیده است." });
      }

      const taxRate = Number(requestedRate);

      if (![5, 10, 15, 20].includes(taxRate)) {
        return callback({ error: "نرخ مالیات انتخاب‌شده معتبر نیست." });
      }

      player.data.economy.taxRate = taxRate;

      await saveRoom(room);
      refreshRoom(room);

      callback({
        ok: true,
        taxRate
      });
    } catch (error) {
      console.error("Tax error:", error);
      callback({ error: "تغییر نرخ مالیات ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // BUY IRON
  // -----------------------------------------------

  socket.on("buyIron", async (callback = () => {}) => {
    try {
      const session = socketPlayers.get(socket.id);
      const room = rooms.get(session?.roomCode);
      const player = room?.players.get(session?.playerId);

      if (!player || room.status !== "development") {
        return callback({ error: "این عملیات فعلاً ممکن نیست." });
      }

      advanceRoomEconomy(room);

      if (room.status !== "development") {
        await saveRoom(room);
        refreshRoom(room);
        return callback({ error: "زمان بازی به پایان رسیده است." });
      }

      if (player.data.resources.gold < 20) {
        return callback({ error: "طلای کافی نداری." });
      }

      if (player.data.resources.iron + 10 > player.data.economy.storageCapacity) {
        return callback({ error: "ظرفیت انبار برای آهن کافی نیست." });
      }

      player.data.resources.gold -= 20;
      player.data.resources.iron += 10;

      await saveRoom(room);
      refreshRoom(room);

      callback({ ok: true, message: "۱۰ واحد آهن خریداری شد." });
    } catch (error) {
      console.error("Buy iron error:", error);
      callback({ error: "خرید انجام نشد." });
    }
  });

  // -----------------------------------------------
  // LEAVE LOBBY
  // -----------------------------------------------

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
      console.error("Leave error:", error);
      callback({ error: "خروج ناموفق بود." });
    }
  });

  // -----------------------------------------------
  // DISCONNECT
  // -----------------------------------------------

  socket.on("disconnect", async () => {
    const session = socketPlayers.get(socket.id);

    if (!session) return;

    const room = rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);

    // A replaced old socket must never clear the newer active socket.
    if (player && player.socketId === socket.id) {
      player.socketId = null;

      try {
        await saveRoom(room);
        refreshRoom(room);
      } catch (error) {
        console.error("Disconnect save error:", error);
      }
    }

    socketPlayers.delete(socket.id);

    console.log("Player disconnected:", socket.id);
  });
});

// ==================================================
// HTTP ROUTES
// ==================================================

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      ok: true,
      game: "WORLD WAR",
      database: "connected",
      version: "2.4"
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

// ==================================================
// START SERVER
// ==================================================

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
