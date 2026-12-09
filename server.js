
"use strict";

// ==================================================
// WORLD WAR - SERVER ENGINE
// Version 3.0 - WAR TIME + MILITARY SYSTEM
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
// MILITARY EQUIPMENT
// ==================================================

// امتیازها مخصوص سیستم بازی هستند و بیانگر توانایی واقعی نیستند.

const EQUIPMENT = {
  guard: {
    name: "نیروی نگهبان",
    icon: "🛡️",
    price: 50,
    attack: 5,
    defense: 7,
    era: 1,
    description: "واحد پایه برای محافظت از کشور"
  },

  armored: {
    name: "واحد زرهی",
    icon: "🚙",
    price: 120,
    attack: 12,
    defense: 9,
    era: 1,
    description: "افزایش قدرت کلی کشور"
  },

  fortification: {
    name: "استحکامات دفاعی",
    icon: "🏰",
    price: 80,
    attack: 0,
    defense: 18,
    era: 1,
    description: "افزایش امتیاز دفاعی کشور"
  },

  logistics: {
    name: "واحد پشتیبانی",
    icon: "📦",
    price: 100,
    attack: 4,
    defense: 8,
    era: 1,
    description: "تقویت توان پشتیبانی کشور"
  },

  reconnaissance: {
    name: "واحد شناسایی",
    icon: "🔭",
    price: 150,
    attack: 8,
    defense: 5,
    era: 2,
    description: "افزایش امتیاز نظامی"
  },

  artillery: {
    name: "واحد پشتیبانی سنگین",
    icon: "🏗️",
    price: 180,
    attack: 15,
    defense: 5,
    era: 2,
    description: "افزایش امتیاز حمله"
  },

  airFleet: {
    name: "ناوگان هوایی",
    icon: "✈️",
    price: 300,
    attack: 20,
    defense: 10,
    era: 3,
    description: "افزایش قدرت حمله و دفاع"
  },

  navalFleet: {
    name: "ناوگان دریایی",
    icon: "🚢",
    price: 280,
    attack: 15,
    defense: 17,
    era: 3,
    description: "افزایش توان دفاعی و حمله"
  },

  advancedDefense: {
    name: "سامانه دفاع پیشرفته",
    icon: "🔰",
    price: 350,
    attack: 2,
    defense: 25,
    era: 4,
    description: "افزایش قابل توجه امتیاز دفاع"
  }
};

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
// WAR SETTINGS
// ==================================================

function normalizeWarSettings(payload = {}, durationDays = 7) {
  const mode = String(payload.warStartMode || "percent");

  if (mode === "immediate") {
    return {
      warStartMode: "immediate",
      warStartValue: 0
    };
  }

  if (mode === "percent") {
    const value = Number(payload.warStartValue ?? 60);

    if (![20, 40, 60, 80].includes(value)) {
      throw new Error("زمان شروع جنگ نامعتبر است.");
    }

    return {
      warStartMode: "percent",
      warStartValue: value
    };
  }

  if (mode === "days") {
    const value = Number(payload.warStartValue);

    if (!Number.isInteger(value) || value < 1 || value > 365) {
      throw new Error("تعداد روزهای صلح باید بین ۱ تا ۳۶۵ باشد.");
    }

    if (durationDays > 0 && value >= durationDays) {
      throw new Error("زمان صلح باید کمتر از مدت کل بازی باشد.");
    }

    return {
      warStartMode: "days",
      warStartValue: value
    };
  }

  throw new Error("روش تعیین زمان جنگ معتبر نیست.");
}

function calculateWarStart(room, startTime) {
  if (room.warStartMode === "immediate") {
    return new Date(startTime);
  }

  if (room.warStartMode === "percent") {
    if (room.durationDays <= 0) {
      throw new Error("برای بازی نامحدود باید تعداد روزهای صلح را تعیین کنی.");
    }

    const delay = room.durationDays *
      DAY_MS *
      room.warStartValue / 100;

    return new Date(startTime.getTime() + delay);
  }

  return new Date(
    startTime.getTime() + room.warStartValue * DAY_MS
  );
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
    technology: 1,

    military: {
      equipment: {}
    }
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

    economy: {
      ...defaults.economy,
      ...(raw.economy || {}),
      workers: {
        ...defaults.economy.workers,
        ...(raw.economy?.workers || {})
      }
    },

    military: {
      ...defaults.military,
      ...(raw.military || {}),
      equipment: {
        ...(raw.military?.equipment || {})
      }
    }
  };

  data.population = Math.max(0, number(data.population, 10));
  data.housing = Math.max(0, number(data.housing, 20));
  data.food = Math.max(0, number(data.food, 100));
  data.money = number(data.money, 500);
  data.happiness = clamp(data.happiness, 0, 100);
  data.era = clamp(data.era, 1, 5);
  data.technology = Math.max(1, number(data.technology, 1));
  data.economy.taxRate = clamp(data.economy.taxRate, 5, 20);

  for (const key of Object.keys(EQUIPMENT)) {
    data.military.equipment[key] = Math.max(
      0,
      Math.floor(number(data.military.equipment[key], 0))
    );
  }

  if (!data.economy.lastUpdatedAt) {
    data.economy.lastUpdatedAt = new Date().toISOString();
  }

  return data;
}

// ==================================================
// MILITARY POWER
// ==================================================

function calculateMilitaryPower(data) {
  data = normalizePlayerData(data);

  let attack = 0;
  let defense = 0;
  let totalEquipment = 0;

  for (const [key, item] of Object.entries(EQUIPMENT)) {
    const count = number(data.military.equipment[key], 0);

    attack += count * item.attack;
    defense += count * item.defense;
    totalEquipment += count;
  }

  const technologyBonus = Math.max(0, data.technology - 1) * 2;

  attack += technologyBonus;
  defense += technologyBonus;

  return {
    attack: Math.round(attack),
    defense: Math.round(defense),
    totalEquipment,
    technologyBonus
  };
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
      ADD COLUMN IF NOT EXISTS war_start_mode TEXT NOT NULL DEFAULT 'percent';

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_start_value INTEGER NOT NULL DEFAULT 60;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_starts_at TIMESTAMPTZ;

    ALTER TABLE rooms
      ADD COLUMN IF NOT EXISTS war_status TEXT NOT NULL DEFAULT 'peace';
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
      warStartMode: row.war_start_mode || "percent",
      warStartValue: number(row.war_start_value, 60),
      warStartsAt: row.war_starts_at,
      warStatus: row.war_status || "peace",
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

    if (room.status === "development") {
      advanceRoomEconomy(room);

      if (
        room.warStartsAt &&
        Date.now() >= new Date(room.warStartsAt).getTime()
      ) {
        room.warStatus = "war";
      }

      if (
        room.endsAt &&
        Date.now() >= new Date(room.endsAt).getTime()
      ) {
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
       war_start_mode, war_start_value,
       war_starts_at, war_status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT(code) DO UPDATE SET
      owner_id = EXCLUDED.owner_id,
      capacity = EXCLUDED.capacity,
      status = EXCLUDED.status,
      duration_days = EXCLUDED.duration_days,
      started_at = EXCLUDED.started_at,
      ends_at = EXCLUDED.ends_at,
      war_start_mode = EXCLUDED.war_start_mode,
      war_start_value = EXCLUDED.war_start_value,
      war_starts_at = EXCLUDED.war_starts_at,
      war_status = EXCLUDED.war_status
  `, [
    room.code,
    room.ownerId,
    room.capacity,
    room.status,
    room.durationDays,
    room.startedAt,
    room.endsAt,
    room.warStartMode,
    room.warStartValue,
    room.warStartsAt,
    room.warStatus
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

  const farmWorkers = workers.farms || 0;
  r.wheat += farmWorkers * 4 * elapsedHours;

  const lumberWorkers = workers.lumbermills || 0;
  r.wood += lumberWorkers * 3.5 * elapsedHours;

  const mineWorkers = workers.mines || 0;
  r.stone += mineWorkers * 2.5 * elapsedHours;

  const millWorkers = workers.mills || 0;
  if (millWorkers > 0) {
    const possibleFlour = millWorkers * 2 * elapsedHours;
    const flourMade = Math.min(possibleFlour, r.wheat / 2);

    r.wheat -= flourMade * 2;
    r.flour += flourMade;
  }

  const bakeryWorkers = workers.bakeries || 0;
  if (bakeryWorkers > 0) {
    const possibleFood = bakeryWorkers * 3 * elapsedHours;
    const foodMade = Math.min(possibleFood, r.flour * 1.5);

    r.flour -= foodMade * (2 / 3);
    data.food += foodMade;
  }

  const sawmillWorkers = workers.sawmills || 0;
  if (sawmillWorkers > 0) {
    const possiblePlanks = sawmillWorkers * 2 * elapsedHours;
    const planksMade = Math.min(possiblePlanks, r.wood / 2);

    r.wood -= planksMade * 2;
    r.planks += planksMade;
  }

  const foodNeeded = data.population * 0.5 * elapsedHours;

  if (data.food >= foodNeeded) {
    data.food -= foodNeeded;

    if (data.food > data.population * 5) {
      data.happiness += 0.08 * elapsedHours;
    }
  } else {
    data.food = 0;
    data.happiness -= 1.5 * elapsedHours;
  }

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

  data.money += taxIncome - maintenance;

  if (data.money < 0) {
    data.money = 0;
    data.happiness -= 0.2 * elapsedHours;
  }

  if (taxRate > 15) {
    data.happiness -= (taxRate - 15) * 0.04 * elapsedHours;
  }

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

    while (
      data.economy.growthProgress >= 24 &&
      data.population < data.housing &&
      data.population < 50
    ) {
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
// BUY MILITARY EQUIPMENT
// ==================================================

async function buyMilitaryEquipment(socket, payload = {}, callback = () => {}) {
  try {
    const session = socketPlayers.get(socket.id);

    if (!session) {
      return callback({ error: "ابتدا وارد لابی شو." });
    }

    const room = rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);

    if (!player || room.status !== "development") {
      return callback({ error: "خرید تجهیزات فعلاً ممکن نیست." });
    }

    advanceRoomEconomy(room);

    if (room.status !== "development") {
      await saveRoom(room);
      refreshRoom(room);
      return callback({ error: "زمان بازی به پایان رسیده است." });
    }

    const equipmentId = String(payload.id || "");
    const quantity = Number(payload.quantity ?? 1);

    const item = EQUIPMENT[equipmentId];

    if (!item) {
      return callback({ error: "تجهیزات انتخاب‌شده معتبر نیست." });
    }

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      return callback({ error: "تعداد خرید باید بین ۱ تا ۱۰۰ باشد." });
    }

    if (player.data.era < item.era) {
      return callback({
        error: `برای خرید این مورد باید به ${item.era} برسید.`
      });
    }

    const totalPrice = item.price * quantity;

    if (player.data.money < totalPrice) {
      return callback({ error: "موجودی خزانه کافی نیست." });
    }

    player.data.money = round2(player.data.money - totalPrice);

    player.data.military.equipment[equipmentId] =
      number(player.data.military.equipment[equipmentId]) + quantity;

    const power = calculateMilitaryPower(player.data);

    await saveRoom(room);
    refreshRoom(room);

    callback({
      ok: true,
      message: `${formatEquipmentQuantity(quantity)} عدد ${item.name} خریداری شد.`,
      militaryPower: power
    });
  } catch (error) {
    console.error("Military purchase error:", error);
    callback({ error: "خرید تجهیزات ناموفق بود." });
  }
}

function formatEquipmentQuantity(value) {
  return Number(value).toLocaleString("fa-IR");
}

// ==================================================
// ROOM INFORMATION
// ==================================================

function publicRoom(room) {
  let remainingMs = null;
  let warRemainingMs = null;

  if (room.endsAt && room.status === "development") {
    remainingMs = Math.max(
      0,
      new Date(room.endsAt).getTime() - Date.now()
    );
  }

  if (
    room.warStartsAt &&
    room.warStatus === "peace" &&
    room.status === "development"
  ) {
    warRemainingMs = Math.max(
      0,
      new Date(room.warStartsAt).getTime() - Date.now()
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

    warStartMode: room.warStartMode,
    warStartValue: room.warStartValue,
    warStartsAt: room.warStartsAt,
    warStatus: room.warStatus,
    warRemainingMs,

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

    const militaryPower = calculateMilitaryPower(player.data);

    io.to(player.socketId).emit("privateState", {
      playerId: player.id,
      country: COUNTRIES.find(c => c.id === player.countryId) || null,
      durationDays: room.durationDays,
      startedAt: room.startedAt,
      endsAt: room.endsAt,

      warStatus: room.warStatus,
      warStartsAt: room.warStartsAt,
      warRemainingMs: room.warStartsAt && room.warStatus === "peace"
        ? Math.max(0, new Date(room.warStartsAt).getTime() - Date.now())
        : 0,

      military: player.data.military,
      militaryPower,

      ...player.data
    });
  }
}

function refreshRoom(room) {
  io.to(room.code).emit("roomState", publicRoom(room));
  sendPrivateStates(room);
}

// ==================================================
// WAR START AND GAME DEADLINE CHECK
// ==================================================

async function checkGameDeadlines() {
  for (const room of rooms.values()) {
    if (room.status !== "development") continue;

    try {
      let changed = false;

      if (
        room.warStatus === "peace" &&
        room.warStartsAt &&
        Date.now() >= new Date(room.warStartsAt).getTime()
      ) {
        room.warStatus = "war";
        changed = true;

        console.log("War started:", room.code);
        io.to(room.code).emit("warStarted", {
          message: "دوره صلح به پایان رسید؛ جنگ آغاز شد!",
          warStartsAt: room.warStartsAt
        });
      }

      if (
        room.endsAt &&
        Date.now() >= new Date(room.endsAt).getTime()
      ) {
        advanceRoomEconomy(room);

        if (room.status !== "ended") {
          room.status = "ended";
          changed = true;
        }

        console.log("Game ended:", room.code);
      }

      if (changed) {
        await saveRoom(room);
        refreshRoom(room);
      }
    } catch (error) {
      console.error("Game deadline error:", error);
    }
  }
}

// ==================================================
// ECONOMY TIMER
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
setInterval(checkGameDeadlines, 5000);

// ==================================================
// SOCKET.IO
// ==================================================

io.on("connection", socket => {
  console.log("Player connected:", socket.id);

  // -----------------------------------------------
  // RESUME SESSION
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

      await checkGameDeadlines();
      await saveRoom(matchedRoom);
      refreshRoom(matchedRoom);

      callback({
        ok: true,
        code: matchedRoom.code,
        playerId: matchedPlayer.id,
        status: matchedRoom.status,
        durationDays: matchedRoom.durationDays
      });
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

      if (!name) {
        return callback({ error: "نام بازیکن را وارد کن." });
      }

      if (![2, 5, 10, 20, 30, 50].includes(capacity)) {
        return callback({ error: "ظرفیت لابی نامعتبر است." });
      }

      if (!validDuration(durationDays)) {
        return callback({ error: "مدت بازی نامعتبر است." });
      }

      let warSettings;

      try {
        warSettings = normalizeWarSettings(payload, durationDays);
      } catch (error) {
        return callback({ error: error.message });
      }

      if (durationDays === 0 && warSettings.warStartMode === "percent") {
        return callback({
          error: "برای بازی نامحدود باید تعداد روزهای صلح را مشخص کنی."
        });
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

        warStartMode: warSettings.warStartMode,
        warStartValue: warSettings.warStartValue,
        warStartsAt: null,
        warStatus: "peace",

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
        warStartMode: room.warStartMode,
        warStartValue: room.warStartValue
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
        durationDays: room.durationDays,
        warStartMode: room.warStartMode,
        warStartValue: room.warStartValue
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

      room.warStartsAt = calculateWarStart(room, startTime);

      room.warStatus = room.warStartMode === "immediate"
        ? "war"
        : "peace";

      for (const player of room.players.values()) {
        player.data = normalizePlayerData(player.data);
        player.data.economy.lastUpdatedAt = startTime.toISOString();
        calculateWorkers(player.data);
      }

      await saveRoom(room);
      refreshRoom(room);

      if (room.warStatus === "war") {
        io.to(room.code).emit("warStarted", {
          message: "جنگ از ابتدای بازی فعال شد!",
          warStartsAt: room.warStartsAt
        });
      }

      callback({
        ok: true,
        startedAt: room.startedAt,
        endsAt: room.endsAt,
        durationDays: room.durationDays,
        warStartsAt: room.warStartsAt,
        warStatus: room.warStatus
      });
    } catch (error) {
      console.error("Start game error:", error);
      callback({ error: error.message || "شروع بازی ناموفق بود." });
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
      callback({ error: "تغییر مالیات ناموفق بود." });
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

      if (
        player.data.resources.iron + 10 >
        player.data.economy.storageCapacity
      ) {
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
  // MILITARY EQUIPMENT PURCHASE
  // -----------------------------------------------

  socket.on("buyEquipment", (payload, callback) =>
    buyMilitaryEquipment(socket, payload, callback)
  );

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
      version: "3.0"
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

app.get("/api/equipment", (req, res) => {
  res.json(
    Object.entries(EQUIPMENT).map(([id, item]) => ({
      id,
      ...item
    }))
  );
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
