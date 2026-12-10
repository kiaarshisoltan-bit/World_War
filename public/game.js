
"use strict";

// ================================================
// WORLD WAR - CLIENT GAME ENGINE
// Version 2.5 - SESSION AUTO RECOVERY
// ================================================

// استفاده از polling و غیرفعال کردن ارتقا به WebSocket
const socket = io({
  transports: ["polling"],
  upgrade: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000
});

const $ = id => document.getElementById(id);

let currentRoom = null;
let currentPrivateState = null;
let countries = [];
let currentPlayerId = localStorage.getItem("ww_player_id");
let currentPlayerName = localStorage.getItem("ww_player_name") || "";

const eraNames = {
  1: "عصر باستان",
  2: "عصر فلزات",
  3: "عصر صنعتی",
  4: "عصر مدرن",
  5: "عصر پیشرفته"
};

const resourceNames = {
  wood: "🪵 چوب",
  stone: "🪨 سنگ",
  wheat: "🌾 گندم",
  flour: "⚙️ آرد",
  food: "🍞 غذا",
  planks: "🪚 تخته",
  iron: "⚙️ آهن",
  gold: "🪙 طلا",
  copper: "🟠 مس",
  coal: "⚫ زغال‌سنگ",
  oil: "🛢️ نفت"
};

const buildingNames = {
  farms: "🌾 مزرعه",
  lumbermills: "🪵 کارخانه چوب‌بری",
  mines: "⛏️ معدن",
  houses: "🏠 خانه",
  mills: "⚙️ آسیاب",
  bakeries: "🍞 نانوایی",
  sawmills: "🪚 اره‌خانه",
  warehouses: "🏬 انبار"
};

function durationText(days) {
  if (Number(days) === 0) return "بدون محدودیت زمانی";
  return `${formatNumber(days)} روز`;
}

function showMessage(id, message, error = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.style.color = error ? "#ff8995" : "#ffd978";
}

function showScreen(screenId) {
  ["homeScreen", "lobbyScreen", "gameScreen"].forEach(id => {
    const element = $(id);
    if (element) {
      element.classList.toggle("hidden", id !== screenId);
    }
  });
}

function formatNumber(value) {
  const n = Number(value || 0);
  return n.toLocaleString("fa-IR", {
    maximumFractionDigits: 2
  });
}

function setConnectionStatus(connected, message = "") {
  const element = $("connectionStatus");
  if (!element) return;

  if (connected) {
    element.textContent = message || "متصل به سرور";
    element.style.color = "#39c98a";
  } else {
    element.textContent = message || "اتصال قطع است";
    element.style.color = "#ff8995";
  }
}

// ================================================
// CONNECTION
// ================================================

socket.on("connect", () => {
  console.log("WORLD WAR connected:", socket.id);

  if (!currentPlayerId) {
    setConnectionStatus(true);
    return;
  }

  setConnectionStatus(true, "اتصال برقرار شد؛ در حال بازیابی نشست...");

  socket.emit("resumeSession", currentPlayerId, result => {
    if (!result?.ok) {
      console.warn("WORLD WAR session could not be resumed:", result?.error);

      currentPlayerId = null;
      currentRoom = null;
      currentPrivateState = null;
      window.latestRoomPlayers = [];

      localStorage.removeItem("ww_player_id");

      showScreen("homeScreen");
      setConnectionStatus(true);
      showMessage(
        "homeMessage",
        result?.error || "نشست قبلی پیدا نشد؛ دوباره وارد لابی شو.",
        true
      );
      return;
    }

    currentPlayerId = result.playerId;
    loadCountries();

    showMessage(
      result.status === "waiting" ? "lobbyMessage" : "gameMessage",
      "اتصال دوباره برقرار شد و اطلاعات بازی بازیابی شد."
    );
  });
});

socket.on("disconnect", reason => {
  console.warn("WORLD WAR disconnected:", reason);
  setConnectionStatus(false, "اتصال قطع است");
});

socket.on("connect_error", error => {
  console.error("WORLD WAR connection error:", error.message);
  setConnectionStatus(false, "خطا در اتصال");
});

socket.io.on("reconnect_attempt", attempt => {
  console.log("WORLD WAR reconnect attempt:", attempt);
  setConnectionStatus(false, "در حال اتصال مجدد...");
});

socket.io.on("reconnect", attempt => {
  console.log("WORLD WAR reconnected after attempts:", attempt);
  setConnectionStatus(true);
});

socket.io.on("reconnect_error", error => {
  console.error("WORLD WAR reconnect error:", error.message);
});

socket.io.on("reconnect_failed", () => {
  console.error("WORLD WAR reconnection failed.");
  setConnectionStatus(false, "اتصال برقرار نشد");
});

// ================================================
// SOCKET ACTION HELPER
// ================================================

function emitAction(eventName, ...args) {
  if (!socket.connected) {
    showMessage(
      currentRoom ? "lobbyMessage" : "homeMessage",
      "اتصال به سرور برقرار نیست. کمی صبر کن و دوباره تلاش کن.",
      true
    );
    return false;
  }

  socket.emit(eventName, ...args);
  return true;
}

// ================================================
// LOAD COUNTRIES
// ================================================

async function loadCountries() {
  try {
    const response = await fetch("/api/countries");

    if (!response.ok) {
      throw new Error("Country API failed");
    }

    countries = await response.json();
    renderCountries();

    if (currentRoom) {
      renderPlayers(currentRoom);
    }
  } catch (error) {
    console.error(error);
    showMessage("lobbyMessage", "دریافت فهرست کشورها ناموفق بود.", true);
  }
}

// ================================================
// CREATE LOBBY
// ================================================

$("createBtn").addEventListener("click", () => {
  const name = $("playerName").value.trim();
  const capacity = Number($("capacity").value);
  const durationDays = Number($("durationDays").value);
  const warStartRatio = Number($("warStartRatio").value);
  const peaceDays = Number($("peaceDays").value);

  if (!name) {
    showMessage("homeMessage", "ابتدا نام فرمانروا را وارد کن.", true);
    return;
  }

  currentPlayerName = name;

  emitAction("createLobby", {
    name,
    capacity,
    durationDays,
    warStartRatio,
    peaceDays
  }, result => {
    if (!result || !result.ok) {
      showMessage(
        "homeMessage",
        result?.error || "ساخت لابی ناموفق بود.",
        true
      );
      return;
    }

    currentPlayerId = result.playerId;

    localStorage.setItem("ww_player_id", currentPlayerId);
    localStorage.setItem("ww_player_name", currentPlayerName);

    currentRoom = result.room || {
      code: result.code,
      players: []
    };

    $("displayRoomCode").textContent = result.code;
    $("lobbyDuration").textContent = durationText(
      result.durationDays ?? durationDays
    );

    showScreen("lobbyScreen");
    showMessage("lobbyMessage", "لابی با موفقیت ساخته شد.");

    loadCountries();
  });
});

// ================================================
// JOIN LOBBY
// ================================================

$("joinBtn").addEventListener("click", () => {
  const name = $("playerName").value.trim();
  const code = $("roomCode").value.trim().toUpperCase();

  if (!name) {
    showMessage("homeMessage", "ابتدا نام فرمانروا را وارد کن.", true);
    return;
  }

  if (!code) {
    showMessage("homeMessage", "کد لابی را وارد کن.", true);
    return;
  }

  currentPlayerName = name;

  emitAction("joinLobby", {
    name,
    code
  }, result => {
    if (!result || !result.ok) {
      showMessage(
        "homeMessage",
        result?.error || "ورود به لابی ناموفق بود.",
        true
      );
      return;
    }

    currentPlayerId = result.playerId;

    localStorage.setItem("ww_player_id", currentPlayerId);
    localStorage.setItem("ww_player_name", currentPlayerName);

    currentRoom = result.room || {
      code: result.code,
      players: []
    };

    $("displayRoomCode").textContent = result.code;
    $("lobbyDuration").textContent = durationText(
      result.durationDays ?? 7
    );

    showScreen("lobbyScreen");
    showMessage("lobbyMessage", "با موفقیت وارد لابی شدی.");

    loadCountries();
  });
});

// ================================================
// PUBLIC ROOM STATE
// ================================================

socket.on("roomState", room => {
  if (!room) return;

  currentRoom = room;

  $("displayRoomCode").textContent = room.code;

  $("playerCount").textContent =
    `${formatNumber(room.players.length)} / ${formatNumber(room.capacity)}`;

  $("lobbyDuration").textContent = durationText(room.durationDays);

  if (room.status === "waiting") {
    $("roomStatus").textContent = "در انتظار بازیکنان";
  } else if (room.status === "development") {
    $("roomStatus").textContent = room.warPhase === "war"
      ? "دوره جنگ"
      : "دوره صلح و توسعه";
  } else if (room.status === "ended") {
    $("roomStatus").textContent = "بازی به پایان رسیده است";
  } else {
    $("roomStatus").textContent = room.status;
  }

  window.latestRoomPlayers = room.players || [];

  renderPlayers(room);
  renderCountries();
  updateGameTime(room);
  updateWarDisplay(room);

  if (room.status === "development" || room.status === "ended") {
    $("startBtn").classList.add("hidden");
    showScreen("gameScreen");
  } else {
    $("startBtn").classList.remove("hidden");
    showScreen("lobbyScreen");
  }
});


function updateWarDisplay(room) {
  const phase = $("warStatus");
  const countdown = $("warTimeStatus");
  if (!phase || !countdown) return;

  if (room.status === "ended") {
    phase.textContent = "بازی پایان یافته";
    countdown.textContent = "—";
    return;
  }

  if (room.status === "waiting") {
    phase.textContent = "هنوز شروع نشده";
    countdown.textContent = "پس از شروع بازی محاسبه می‌شود";
    return;
  }

  if (room.warPhase === "war" || room.warStartedAt) {
    phase.textContent = "دوره جنگ آغاز شده است";
    countdown.textContent = "مرحله جنگ فعال است";
    return;
  }

  phase.textContent = "دوره صلح";
  const ms = Math.max(0, Number(room.warRemainingMs || 0));
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  countdown.textContent = `${formatNumber(days)} روز، ${formatNumber(hours)} ساعت و ${formatNumber(minutes)} دقیقه تا شروع جنگ`;
}

// ================================================
// RENDER PLAYERS
// ================================================

function renderPlayers(room) {
  const container = $("playerList");
  container.replaceChildren();

  room.players.forEach((player, index) => {
    const item = document.createElement("div");
    item.className = "player-item";

    const country = countries.find(c => c.id === player.countryId);

    const playerName =
      player.id === currentPlayerId
        ? "شما (" + (player.name || currentPlayerName) + ")"
        : player.name || `بازیکن ${index + 1}`;

    const name = document.createElement("strong");

    name.textContent =
      `${player.id === room.ownerId ? "👑 " : ""}${playerName}`;

    const countryName = document.createElement("small");

    countryName.textContent = country
      ? `${country.flag} ${country.name}`
      : "هنوز کشوری انتخاب نکرده است";

    item.append(name, countryName);
    container.appendChild(item);
  });
}

// ================================================
// COUNTRY SELECTION
// ================================================

function renderCountries() {
  const container = $("countryList");
  if (!container) return;

  container.replaceChildren();

  if (!currentRoom || !countries.length) return;

  const players = window.latestRoomPlayers || [];

  const selectedCountry = players.find(
    p => p.id === currentPlayerId
  )?.countryId;

  countries.forEach(country => {
    const owner = players.find(
      p => p.countryId === country.id &&
           p.id !== currentPlayerId
    );

    const button = document.createElement("button");
    button.className = "country-item";

    if (owner) button.classList.add("taken");

    if (selectedCountry === country.id) {
      button.classList.add("selected");
    }

    button.disabled = Boolean(owner) || currentRoom.status !== "waiting";

    const flag = document.createElement("span");
    flag.className = "country-flag";
    flag.textContent = country.flag;

    const name = document.createElement("span");
    name.textContent = country.name;

    const status = document.createElement("small");

    status.textContent = owner
      ? "انتخاب شده"
      : selectedCountry === country.id
        ? "کشور شما"
        : "آزاد";

    button.append(flag, name, status);

    button.addEventListener("click", () => {
      emitAction("chooseCountry", country.id, result => {
        if (result?.ok) {
          showMessage("lobbyMessage", `کشور ${country.name} انتخاب شد.`);
        } else {
          showMessage(
            "lobbyMessage",
            result?.error || "انتخاب کشور انجام نشد.",
            true
          );
        }
      });
    });

    container.appendChild(button);
  });
}

window.latestRoomPlayers = [];

// ================================================
// START GAME
// ================================================

$("startBtn").addEventListener("click", () => {
  emitAction("startGame", result => {
    if (result?.ok) {
      showMessage("lobbyMessage", "بازی شروع شد!");
    } else {
      showMessage(
        "lobbyMessage",
        result?.error || "شروع بازی ناموفق بود.",
        true
      );
    }
  });
});

// ================================================
// PRIVATE PLAYER STATE
// ================================================

socket.on("privateState", state => {
  if (!state) return;

  currentPrivateState = state;
  renderDashboard(state);
});

// ================================================
// DASHBOARD
// ================================================

function renderDashboard(state) {
  const country = state.country;

  $("myCountry").textContent =
    country?.name || "کشور انتخاب نشده";

  $("myFlag").textContent =
    country?.flag || "🌍";

  $("money").textContent = formatNumber(state.money);
  $("population").textContent = formatNumber(state.population);
  $("housing").textContent = formatNumber(state.housing);
  $("food").textContent = formatNumber(state.food);
  $("happiness").textContent = `${formatNumber(state.happiness)}٪`;

  const eraNumber = Number(state.era || 1);
  $("era").textContent = eraNames[eraNumber] || `دوره ${formatNumber(eraNumber)}`;

  $("gameDuration").textContent = durationText(state.durationDays);

  const economy = state.economy || {};
  const workers = economy.workers || {};

  $("workforce").textContent = formatNumber(workers.free || 0);
  $("availableWorkers").textContent = formatNumber(workers.available || 0);
  $("employedWorkers").textContent = formatNumber(workers.employed || 0);
  $("freeWorkers").textContent = formatNumber(workers.free || 0);

  const taxRate = Number(economy.taxRate ?? 10);
  $("taxRateLabel").textContent = `${formatNumber(taxRate)}٪`;
  $("taxRateSelect").value = String(taxRate);

  $("storageCapacity").textContent = formatNumber(
    economy.storageCapacity || 500
  );

  renderResources(state.resources || {});
  renderBuildings(state.buildings || {});
  renderMilitary(state.military || {}, state.militaryPower || 0);
}

// ================================================
// GAME TIME DISPLAY
// ================================================

function updateGameTime(room) {
  $("gameDuration").textContent = durationText(room.durationDays);

  if (room.status === "ended") {
    $("gameTimeStatus").textContent = "بازی به پایان رسیده است";
    return;
  }

  if (room.durationDays === 0) {
    $("gameTimeStatus").textContent = "بدون محدودیت زمانی";
    return;
  }

  if (room.status === "waiting") {
    $("gameTimeStatus").textContent = "هنوز شروع نشده";
    return;
  }

  if (room.remainingMs != null) {
    const remaining = Math.max(0, Number(room.remainingMs));
    const totalSeconds = Math.floor(remaining / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    $("gameTimeStatus").textContent =
      `${formatNumber(days)} روز، ${formatNumber(hours)} ساعت و ${formatNumber(minutes)} دقیقه`;
  } else {
    $("gameTimeStatus").textContent = "در حال اجرا";
  }
}

// ================================================
// RENDER RESOURCES
// ================================================

function renderResources(resources) {
  const container = $("resourceList");
  container.replaceChildren();

  Object.entries(resources).forEach(([key, value]) => {
    const item = document.createElement("div");
    item.className = "resource-item";

    const label = document.createElement("span");
    label.textContent = resourceNames[key] || key;

    const amount = document.createElement("strong");
    amount.textContent = formatNumber(value);

    item.append(label, amount);
    container.appendChild(item);
  });
}

// ================================================
// RENDER BUILDINGS
// ================================================

function renderBuildings(buildings) {
  const container = $("buildingList");
  container.replaceChildren();

  Object.entries(buildings).forEach(([key, value]) => {
    const item = document.createElement("div");
    item.className = "resource-item";

    const label = document.createElement("span");
    label.textContent = buildingNames[key] || key;

    const amount = document.createElement("strong");
    amount.textContent = formatNumber(value);

    item.append(label, amount);
    container.appendChild(item);
  });
}

// ================================================
// MILITARY DASHBOARD
// ================================================

function renderMilitary(military, power) {
  $("militaryGuard").textContent = formatNumber(military.guard || 0);
  $("militarySupport").textContent = formatNumber(military.support || 0);
  $("militaryEngineering").textContent = formatNumber(military.engineering || 0);
  $("militaryPower").textContent = formatNumber(power);
}

function recruitUnit(type, successMessage) {
  emitAction("recruitUnit", type, result => {
    if (result?.ok) {
      showMessage("gameMessage", result.message || successMessage);
    } else {
      showMessage("gameMessage", result?.error || "استخدام نیرو انجام نشد.", true);
    }
  });
}

$("recruitGuardBtn").addEventListener("click", () => {
  recruitUnit("guard", "گروه نگهبانی اضافه شد.");
});

$("recruitSupportBtn").addEventListener("click", () => {
  recruitUnit("support", "واحد پشتیبانی اضافه شد.");
});

$("recruitEngineeringBtn").addEventListener("click", () => {
  recruitUnit("engineering", "گروه مهندسی اضافه شد.");
});

// ================================================
// GENERIC ECONOMY ACTION
// ================================================

function runEconomyAction(eventName, successMessage) {
  emitAction(eventName, result => {
    if (result?.ok) {
      showMessage("gameMessage", result.message || successMessage);
    } else {
      showMessage(
        "gameMessage",
        result?.error || "عملیات انجام نشد.",
        true
      );
    }
  });
}

// ================================================
// BUILDING ACTIONS
// ================================================

$("buildFarmBtn").addEventListener("click", () => {
  runEconomyAction("buildFarm", "مزرعه ساخته شد.");
});

$("buildLumbermillBtn").addEventListener("click", () => {
  runEconomyAction("buildLumbermill", "کارخانه چوب‌بری ساخته شد.");
});

$("buildMineBtn").addEventListener("click", () => {
  runEconomyAction("buildMine", "معدن ساخته شد.");
});

$("buildMillBtn").addEventListener("click", () => {
  runEconomyAction("buildMill", "آسیاب ساخته شد.");
});

$("buildBakeryBtn").addEventListener("click", () => {
  runEconomyAction("buildBakery", "نانوایی ساخته شد.");
});

$("buildSawmillBtn").addEventListener("click", () => {
  runEconomyAction("buildSawmill", "اره‌خانه ساخته شد.");
});

$("buildWarehouseBtn").addEventListener("click", () => {
  runEconomyAction("buildWarehouse", "انبار ساخته شد.");
});

$("buildHouseBtn").addEventListener("click", () => {
  runEconomyAction("buildHouse", "خانه ساخته شد.");
});

// ================================================
// TAX RATE
// ================================================

$("setTaxBtn").addEventListener("click", () => {
  const taxRate = Number($("taxRateSelect").value);

  emitAction("setTaxRate", taxRate, result => {
    if (result?.ok) {
      showMessage("gameMessage", "نرخ مالیات با موفقیت تغییر کرد.");
    } else {
      showMessage(
        "gameMessage",
        result?.error || "تغییر مالیات انجام نشد.",
        true
      );
    }
  });
});

// ================================================
// BUY IRON
// ================================================

$("buyIronBtn").addEventListener("click", () => {
  runEconomyAction("buyIron", "۱۰ واحد آهن خریداری شد.");
});

// ================================================
// COPY INVITATION CODE
// ================================================

$("copyCodeBtn").addEventListener("click", async () => {
  if (!currentRoom) return;

  try {
    await navigator.clipboard.writeText(currentRoom.code);
    showMessage("lobbyMessage", "کد لابی کپی شد.");
  } catch (error) {
    showMessage(
      "lobbyMessage",
      `کد لابی: ${currentRoom.code}`
    );
  }
});

// ================================================
// LEAVE LOBBY
// ================================================

function leaveCurrentRoom() {
  emitAction("leaveLobby", result => {
    if (!result?.ok) {
      showMessage(
        "gameMessage",
        result?.error || "خروج انجام نشد.",
        true
      );
      return;
    }

    currentRoom = null;
    currentPrivateState = null;
    currentPlayerId = null;
    window.latestRoomPlayers = [];

    localStorage.removeItem("ww_player_id");

    showScreen("homeScreen");
    showMessage("homeMessage", "از لابی خارج شدی.");
  });
}

$("leaveBtn").addEventListener("click", leaveCurrentRoom);
$("backHomeBtn").addEventListener("click", leaveCurrentRoom);

// ================================================
// INITIALIZATION
// ================================================

showScreen("homeScreen");

if (currentPlayerName) {
  $("playerName").value = currentPlayerName;
}

console.log("WORLD WAR stable polling client loaded.");
