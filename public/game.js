
"use strict";

// ================================================
// WORLD WAR - CLIENT GAME ENGINE
// Version 2.5 - SESSION AUTO RECOVERY
// ================================================

// ط§ط³طھظپط§ط¯ظ‡ ط§ط² polling ظˆ ط؛غŒط±ظپط¹ط§ظ„ ع©ط±ط¯ظ† ط§ط±طھظ‚ط§ ط¨ظ‡ WebSocket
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
  1: "ط¹طµط± ط¨ط§ط³طھط§ظ†",
  2: "ط¹طµط± ظپظ„ط²ط§طھ",
  3: "ط¹طµط± طµظ†ط¹طھغŒ",
  4: "ط¹طµط± ظ…ط¯ط±ظ†",
  5: "ط¹طµط± ظ¾غŒط´ط±ظپطھظ‡"
};

const resourceNames = {
  wood: "ًںھµ ع†ظˆط¨",
  stone: "ًںھ¨ ط³ظ†ع¯",
  wheat: "ًںŒ¾ ع¯ظ†ط¯ظ…",
  flour: "âڑ™ï¸ڈ ط¢ط±ط¯",
  food: "ًںچ‍ ط؛ط°ط§",
  planks: "ًںھڑ طھط®طھظ‡",
  iron: "âڑ™ï¸ڈ ط¢ظ‡ظ†",
  gold: "ًںھ™ ط·ظ„ط§",
  copper: "ًںں  ظ…ط³",
  coal: "âڑ« ط²ط؛ط§ظ„â€Œط³ظ†ع¯",
  oil: "ًں›¢ï¸ڈ ظ†ظپطھ"
};

const buildingNames = {
  farms: "ًںŒ¾ ظ…ط²ط±ط¹ظ‡",
  lumbermills: "ًںھµ ع©ط§ط±ط®ط§ظ†ظ‡ ع†ظˆط¨â€Œط¨ط±غŒ",
  mines: "â›ڈï¸ڈ ظ…ط¹ط¯ظ†",
  houses: "ًںڈ  ط®ط§ظ†ظ‡",
  mills: "âڑ™ï¸ڈ ط¢ط³غŒط§ط¨",
  bakeries: "ًںچ‍ ظ†ط§ظ†ظˆط§غŒغŒ",
  sawmills: "ًںھڑ ط§ط±ظ‡â€Œط®ط§ظ†ظ‡",
  warehouses: "ًںڈ¬ ط§ظ†ط¨ط§ط±"
};

function durationText(days) {
  if (Number(days) === 0) return "ط¨ط¯ظˆظ† ظ…ط­ط¯ظˆط¯غŒطھ ط²ظ…ط§ظ†غŒ";
  return `${formatNumber(days)} ط±ظˆط²`;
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
    element.textContent = message || "ظ…طھطµظ„ ط¨ظ‡ ط³ط±ظˆط±";
    element.style.color = "#39c98a";
  } else {
    element.textContent = message || "ط§طھطµط§ظ„ ظ‚ط·ط¹ ط§ط³طھ";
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

  setConnectionStatus(true, "ط§طھطµط§ظ„ ط¨ط±ظ‚ط±ط§ط± ط´ط¯ط› ط¯ط± ط­ط§ظ„ ط¨ط§ط²غŒط§ط¨غŒ ظ†ط´ط³طھ...");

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
        result?.error || "ظ†ط´ط³طھ ظ‚ط¨ظ„غŒ ظ¾غŒط¯ط§ ظ†ط´ط¯ط› ط¯ظˆط¨ط§ط±ظ‡ ظˆط§ط±ط¯ ظ„ط§ط¨غŒ ط´ظˆ.",
        true
      );
      return;
    }

    currentPlayerId = result.playerId;
    loadCountries();

    showMessage(
      result.status === "waiting" ? "lobbyMessage" : "gameMessage",
      "ط§طھطµط§ظ„ ط¯ظˆط¨ط§ط±ظ‡ ط¨ط±ظ‚ط±ط§ط± ط´ط¯ ظˆ ط§ط·ظ„ط§ط¹ط§طھ ط¨ط§ط²غŒ ط¨ط§ط²غŒط§ط¨غŒ ط´ط¯."
    );
  });
});

socket.on("disconnect", reason => {
  console.warn("WORLD WAR disconnected:", reason);
  setConnectionStatus(false, "ط§طھطµط§ظ„ ظ‚ط·ط¹ ط§ط³طھ");
});

socket.on("connect_error", error => {
  console.error("WORLD WAR connection error:", error.message);
  setConnectionStatus(false, "ط®ط·ط§ ط¯ط± ط§طھطµط§ظ„");
});

socket.io.on("reconnect_attempt", attempt => {
  console.log("WORLD WAR reconnect attempt:", attempt);
  setConnectionStatus(false, "ط¯ط± ط­ط§ظ„ ط§طھطµط§ظ„ ظ…ط¬ط¯ط¯...");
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
  setConnectionStatus(false, "ط§طھطµط§ظ„ ط¨ط±ظ‚ط±ط§ط± ظ†ط´ط¯");
});

// ================================================
// SOCKET ACTION HELPER
// ================================================

function emitAction(eventName, ...args) {
  if (!socket.connected) {
    showMessage(
      currentRoom ? "lobbyMessage" : "homeMessage",
      "ط§طھطµط§ظ„ ط¨ظ‡ ط³ط±ظˆط± ط¨ط±ظ‚ط±ط§ط± ظ†غŒط³طھ. ع©ظ…غŒ طµط¨ط± ع©ظ† ظˆ ط¯ظˆط¨ط§ط±ظ‡ طھظ„ط§ط´ ع©ظ†.",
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
    showMessage("lobbyMessage", "ط¯ط±غŒط§ظپطھ ظپظ‡ط±ط³طھ ع©ط´ظˆط±ظ‡ط§ ظ†ط§ظ…ظˆظپظ‚ ط¨ظˆط¯.", true);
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
    showMessage("homeMessage", "ط§ط¨طھط¯ط§ ظ†ط§ظ… ظپط±ظ…ط§ظ†ط±ظˆط§ ط±ط§ ظˆط§ط±ط¯ ع©ظ†.", true);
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
        result?.error || "ط³ط§ط®طھ ظ„ط§ط¨غŒ ظ†ط§ظ…ظˆظپظ‚ ط¨ظˆط¯.",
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
    showMessage("lobbyMessage", "ظ„ط§ط¨غŒ ط¨ط§ ظ…ظˆظپظ‚غŒطھ ط³ط§ط®طھظ‡ ط´ط¯.");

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
    showMessage("homeMessage", "ط§ط¨طھط¯ط§ ظ†ط§ظ… ظپط±ظ…ط§ظ†ط±ظˆط§ ط±ط§ ظˆط§ط±ط¯ ع©ظ†.", true);
    return;
  }

  if (!code) {
    showMessage("homeMessage", "ع©ط¯ ظ„ط§ط¨غŒ ط±ط§ ظˆط§ط±ط¯ ع©ظ†.", true);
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
        result?.error || "ظˆط±ظˆط¯ ط¨ظ‡ ظ„ط§ط¨غŒ ظ†ط§ظ…ظˆظپظ‚ ط¨ظˆط¯.",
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
    showMessage("lobbyMessage", "ط¨ط§ ظ…ظˆظپظ‚غŒطھ ظˆط§ط±ط¯ ظ„ط§ط¨غŒ ط´ط¯غŒ.");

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
    $("roomStatus").textContent = "ط¯ط± ط§ظ†طھط¸ط§ط± ط¨ط§ط²غŒع©ظ†ط§ظ†";
  } else if (room.status === "development") {
    $("roomStatus").textContent = room.warPhase === "war"
      ? "ط¯ظˆط±ظ‡ ط¬ظ†ع¯"
      : "ط¯ظˆط±ظ‡ طµظ„ط­ ظˆ طھظˆط³ط¹ظ‡";
  } else if (room.status === "ended") {
    $("roomStatus").textContent = "ط¨ط§ط²غŒ ط¨ظ‡ ظ¾ط§غŒط§ظ† ط±ط³غŒط¯ظ‡ ط§ط³طھ";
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
    phase.textContent = "ط¨ط§ط²غŒ ظ¾ط§غŒط§ظ† غŒط§ظپطھظ‡";
    countdown.textContent = "â€”";
    return;
  }

  if (room.status === "waiting") {
    phase.textContent = "ظ‡ظ†ظˆط² ط´ط±ظˆط¹ ظ†ط´ط¯ظ‡";
    countdown.textContent = "ظ¾ط³ ط§ط² ط´ط±ظˆط¹ ط¨ط§ط²غŒ ظ…ط­ط§ط³ط¨ظ‡ ظ…غŒâ€Œط´ظˆط¯";
    return;
  }

  if (room.warPhase === "war" || room.warStartedAt) {
    phase.textContent = "ط¯ظˆط±ظ‡ ط¬ظ†ع¯ ط¢ط؛ط§ط² ط´ط¯ظ‡ ط§ط³طھ";
    countdown.textContent = "ظ…ط±ط­ظ„ظ‡ ط¬ظ†ع¯ ظپط¹ط§ظ„ ط§ط³طھ";
    return;
  }

  phase.textContent = "ط¯ظˆط±ظ‡ طµظ„ط­";
  const ms = Math.max(0, Number(room.warRemainingMs || 0));
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  countdown.textContent = `${formatNumber(days)} ط±ظˆط²طŒ ${formatNumber(hours)} ط³ط§ط¹طھ ظˆ ${formatNumber(minutes)} ط¯ظ‚غŒظ‚ظ‡ طھط§ ط´ط±ظˆط¹ ط¬ظ†ع¯`;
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
        ? "ط´ظ…ط§ (" + (player.name || currentPlayerName) + ")"
        : player.name || `ط¨ط§ط²غŒع©ظ† ${index + 1}`;

    const name = document.createElement("strong");

    name.textContent =
      `${player.id === room.ownerId ? "ًں‘‘ " : ""}${playerName}`;

    const countryName = document.createElement("small");

    countryName.textContent = country
      ? `${country.flag} ${country.name}`
      : "ظ‡ظ†ظˆط² ع©ط´ظˆط±غŒ ط§ظ†طھط®ط§ط¨ ظ†ع©ط±ط¯ظ‡ ط§ط³طھ";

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
      ? "ط§ظ†طھط®ط§ط¨ ط´ط¯ظ‡"
      : selectedCountry === country.id
        ? "ع©ط´ظˆط± ط´ظ…ط§"
        : "ط¢ط²ط§ط¯";

    button.append(flag, name, status);

    button.addEventListener("click", () => {
      emitAction("chooseCountry", country.id, result => {
        if (result?.ok) {
          showMessage("lobbyMessage", `ع©ط´ظˆط± ${country.name} ط§ظ†طھط®ط§ط¨ ط´ط¯.`);
        } else {
          showMessage(
            "lobbyMessage",
            result?.error || "ط§ظ†طھط®ط§ط¨ ع©ط´ظˆط± ط§ظ†ط¬ط§ظ… ظ†ط´ط¯.",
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
      showMessage("lobbyMessage", "ط¨ط§ط²غŒ ط´ط±ظˆط¹ ط´ط¯!");
    } else {
      showMessage(
        "lobbyMessage",
        result?.error || "ط´ط±ظˆط¹ ط¨ط§ط²غŒ ظ†ط§ظ…ظˆظپظ‚ ط¨ظˆط¯.",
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
    country?.name || "ع©ط´ظˆط± ط§ظ†طھط®ط§ط¨ ظ†ط´ط¯ظ‡";

  $("myFlag").textContent =
    country?.flag || "ًںŒچ";

  $("money").textContent = formatNumber(state.money);
  $("population").textContent = formatNumber(state.population);
  $("housing").textContent = formatNumber(state.housing);
  $("food").textContent = formatNumber(state.food);
  $("happiness").textContent = `${formatNumber(state.happiness)}ظھ`;

  const eraNumber = Number(state.era || 1);
  $("era").textContent = eraNames[eraNumber] || `ط¯ظˆط±ظ‡ ${formatNumber(eraNumber)}`;

  $("gameDuration").textContent = durationText(state.durationDays);

  const economy = state.economy || {};
  const workers = economy.workers || {};

  $("workforce").textContent = formatNumber(workers.free || 0);
  $("availableWorkers").textContent = formatNumber(workers.available || 0);
  $("employedWorkers").textContent = formatNumber(workers.employed || 0);
  $("freeWorkers").textContent = formatNumber(workers.free || 0);

  const taxRate = Number(economy.taxRate ?? 10);
  $("taxRateLabel").textContent = `${formatNumber(taxRate)}ظھ`;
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
    $("gameTimeStatus").textContent = "ط¨ط§ط²غŒ ط¨ظ‡ ظ¾ط§غŒط§ظ† ط±ط³غŒط¯ظ‡ ط§ط³طھ";
    return;
  }

  if (room.durationDays === 0) {
    $("gameTimeStatus").textContent = "ط¨ط¯ظˆظ† ظ…ط­ط¯ظˆط¯غŒطھ ط²ظ…ط§ظ†غŒ";
    return;
  }

  if (room.status === "waiting") {
    $("gameTimeStatus").textContent = "ظ‡ظ†ظˆط² ط´ط±ظˆط¹ ظ†ط´ط¯ظ‡";
    return;
  }

  if (room.remainingMs != null) {
    const remaining = Math.max(0, Number(room.remainingMs));
    const totalSeconds = Math.floor(remaining / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    $("gameTimeStatus").textContent =
      `${formatNumber(days)} ط±ظˆط²طŒ ${formatNumber(hours)} ط³ط§ط¹طھ ظˆ ${formatNumber(minutes)} ط¯ظ‚غŒظ‚ظ‡`;
  } else {
    $("gameTimeStatus").textContent = "ط¯ط± ط­ط§ظ„ ط§ط¬ط±ط§";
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
      showMessage("gameMessage", result?.error || "ط§ط³طھط®ط¯ط§ظ… ظ†غŒط±ظˆ ط§ظ†ط¬ط§ظ… ظ†ط´ط¯.", true);
    }
  });
}

$("recruitGuardBtn").addEventListener("click", () => {
  recruitUnit("guard", "ع¯ط±ظˆظ‡ ظ†ع¯ظ‡ط¨ط§ظ†غŒ ط§ط¶ط§ظپظ‡ ط´ط¯.");
});

$("recruitSupportBtn").addEventListener("click", () => {
  recruitUnit("support", "ظˆط§ط­ط¯ ظ¾ط´طھغŒط¨ط§ظ†غŒ ط§ط¶ط§ظپظ‡ ط´ط¯.");
});

$("recruitEngineeringBtn").addEventListener("click", () => {
  recruitUnit("engineering", "ع¯ط±ظˆظ‡ ظ…ظ‡ظ†ط¯ط³غŒ ط§ط¶ط§ظپظ‡ ط´ط¯.");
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
        result?.error || "ط¹ظ…ظ„غŒط§طھ ط§ظ†ط¬ط§ظ… ظ†ط´ط¯.",
        true
      );
    }
  });
}

// ================================================
// BUILDING ACTIONS
// ================================================

$("buildFarmBtn").addEventListener("click", () => {
  runEconomyAction("buildFarm", "ظ…ط²ط±ط¹ظ‡ ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildLumbermillBtn").addEventListener("click", () => {
  runEconomyAction("buildLumbermill", "ع©ط§ط±ط®ط§ظ†ظ‡ ع†ظˆط¨â€Œط¨ط±غŒ ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildMineBtn").addEventListener("click", () => {
  runEconomyAction("buildMine", "ظ…ط¹ط¯ظ† ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildMillBtn").addEventListener("click", () => {
  runEconomyAction("buildMill", "ط¢ط³غŒط§ط¨ ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildBakeryBtn").addEventListener("click", () => {
  runEconomyAction("buildBakery", "ظ†ط§ظ†ظˆط§غŒغŒ ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildSawmillBtn").addEventListener("click", () => {
  runEconomyAction("buildSawmill", "ط§ط±ظ‡â€Œط®ط§ظ†ظ‡ ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildWarehouseBtn").addEventListener("click", () => {
  runEconomyAction("buildWarehouse", "ط§ظ†ط¨ط§ط± ط³ط§ط®طھظ‡ ط´ط¯.");
});

$("buildHouseBtn").addEventListener("click", () => {
  runEconomyAction("buildHouse", "ط®ط§ظ†ظ‡ ط³ط§ط®طھظ‡ ط´ط¯.");
});

// ================================================
// TAX RATE
// ================================================

$("setTaxBtn").addEventListener("click", () => {
  const taxRate = Number($("taxRateSelect").value);

  emitAction("setTaxRate", taxRate, result => {
    if (result?.ok) {
      showMessage("gameMessage", "ظ†ط±ط® ظ…ط§ظ„غŒط§طھ ط¨ط§ ظ…ظˆظپظ‚غŒطھ طھط؛غŒغŒط± ع©ط±ط¯.");
    } else {
      showMessage(
        "gameMessage",
        result?.error || "طھط؛غŒغŒط± ظ…ط§ظ„غŒط§طھ ط§ظ†ط¬ط§ظ… ظ†ط´ط¯.",
        true
      );
    }
  });
});

// ================================================
// BUY IRON
// ================================================

$("buyIronBtn").addEventListener("click", () => {
  runEconomyAction("buyIron", "غ±غ° ظˆط§ط­ط¯ ط¢ظ‡ظ† ط®ط±غŒط¯ط§ط±غŒ ط´ط¯.");
});

// ================================================
// COPY INVITATION CODE
// ================================================

$("copyCodeBtn").addEventListener("click", async () => {
  if (!currentRoom) return;

  try {
    await navigator.clipboard.writeText(currentRoom.code);
    showMessage("lobbyMessage", "ع©ط¯ ظ„ط§ط¨غŒ ع©ظ¾غŒ ط´ط¯.");
  } catch (error) {
    showMessage(
      "lobbyMessage",
      `ع©ط¯ ظ„ط§ط¨غŒ: ${currentRoom.code}`
    );
  }
});

// ================================================
// LEAVE LOBBY
// ================================================

function leaveCurrentRoom() {
  // Always clear local state and return home, even if server response is delayed or fails
  const cleanupAndGoHome = (message, isError = false) => {
    currentRoom = null;
    currentPrivateState = null;
    currentPlayerId = null;
    window.latestRoomPlayers = [];
    localStorage.removeItem("ww_player_id");

    showScreen("homeScreen");
    showMessage("homeMessage", message, isError);
  };

  if (!socket.connected) {
    cleanupAndGoHome("ط§طھطµط§ظ„ ظ‚ط·ط¹ ط§ط³طھط› ط§ط² ظ„ط§ط¨غŒ ط®ط§ط±ط¬ ط´ط¯غŒ.", true);
    return;
  }

  // Emit leave and handle response
  socket.emit("leaveLobby", (result) => {
    if (result?.ok) {
      cleanupAndGoHome("ط¨ط§ ظ…ظˆظپظ‚غŒطھ ط§ط² ظ„ط§ط¨غŒ ط®ط§ط±ط¬ ط´ط¯غŒ.");
    } else {
      cleanupAndGoHome(result?.error || "ط®ط±ظˆط¬ ط§ظ†ط¬ط§ظ… ط´ط¯ (ظ¾ط§ط³ط® ط³ط±ظˆط± ط¯ط±غŒط§ظپطھ ظ†ط´ط¯).", true);
    }
  });

  // Safety timeout: if no response in 3 seconds, still go home
  setTimeout(() => {
    if (currentPlayerId) {
      cleanupAndGoHome("ط®ط±ظˆط¬ ط§ط² ظ„ط§ط¨غŒ ط§ظ†ط¬ط§ظ… ط´ط¯.", false);
    }
  }, 3000);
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
