
"use strict";

// ================================================
// WORLD WAR - INTERACTIVE WORLD MAP
// نقشه تعاملی جهان
// ================================================

(function () {
  let worldMap = null;
  let worldLayer = null;
  let mapCountries = [];
  let latestRoom = null;
  let mapReady = false;
  let mapLoading = false;

  const countryColors = [
    "#d49a3b",
    "#3989c9",
    "#a56bd1",
    "#d16b75",
    "#49a7a0",
    "#b47d55",
    "#7c9c4d",
    "#9278bb",
    "#ce8150",
    "#5588a0"
  ];

  function mapStatus() {
    return document.getElementById("mapStatus");
  }

  function setMapMessage(message, error = false) {
    const element = mapStatus();
    if (!element) return;

    element.textContent = message;
    element.style.color = error ? "#ff8995" : "#9cabc0";
  }

  function getCurrentPlayerId() {
    return localStorage.getItem("ww_player_id");
  }

  function getPlayers() {
    return latestRoom?.players || [];
  }

  function findCountry(code) {
    return mapCountries.find(country =>
      String(country.id).toUpperCase() === code
    );
  }

  function getOwner(code) {
    return getPlayers().find(player =>
      String(player.countryId || "").toUpperCase() === code
    );
  }

  function getPlayerColor(player) {
    if (!player) return "#52677e";

    if (player.id === getCurrentPlayerId()) {
      return "#20a879";
    }

    const index = getPlayers().findIndex(
      item => item.id === player.id
    );

    return countryColors[
      Math.max(0, index) % countryColors.length
    ];
  }

  // تشخیص کد دوحرفی کشور در اطلاعات GeoJSON
  function getCountryCode(feature) {
    const properties = feature?.properties || {};

    const possibleCodes = [
      properties["ISO3166-1-Alpha-2"],
      properties["ISO_A2"],
      properties["ISO_A2_EH"],
      properties["iso_a2"],
      properties["ISO2"],
      properties["POSTAL"],
      feature?.id
    ];

    for (const value of possibleCodes) {
      if (
        typeof value === "string" &&
        /^[A-Z]{2}$/i.test(value.trim())
      ) {
        return value.trim().toUpperCase();
      }
    }

    return null;
  }

  // رنگ‌آمیزی کشورها
  function getFeatureStyle(feature) {
    const code = getCountryCode(feature);
    const country = code ? findCountry(code) : null;

    if (!country) {
      return {
        color: "#34465b",
        weight: 0.7,
        fillColor: "#26394f",
        fillOpacity: 0.35
      };
    }

    const owner = getOwner(code);

    if (!owner) {
      return {
        color: "#a7b5c5",
        weight: 0.9,
        fillColor: "#52677e",
        fillOpacity: 0.78
      };
    }

    const isMine = owner.id === getCurrentPlayerId();

    return {
      color: isMine ? "#75ffd0" : "#f4d18a",
      weight: isMine ? 2 : 1.3,
      fillColor: getPlayerColor(owner),
      fillOpacity: 0.9
    };
  }

  // به‌روزرسانی رنگ تمام کشورها
  function refreshMapColors() {
    if (!worldLayer) return;

    worldLayer.eachLayer(layer => {
      if (layer.feature) {
        layer.setStyle(getFeatureStyle(layer.feature));
      }
    });
  }

  // انتخاب کشور از روی نقشه
  function chooseCountryFromMap(code) {
    const country = findCountry(code);

    if (!country) {
      setMapMessage(
        "این کشور در فهرست کشورهای قابل انتخاب بازی نیست.",
        true
      );
      return;
    }

    if (!latestRoom || latestRoom.status !== "waiting") {
      setMapMessage(
        "انتخاب کشور فقط پیش از شروع بازی امکان‌پذیر است.",
        true
      );
      return;
    }

    const myId = getCurrentPlayerId();

    if (!myId) {
      setMapMessage(
        "شناسه بازیکن پیدا نشد. دوباره وارد لابی شو.",
        true
      );
      return;
    }

    const owner = getOwner(code);

    if (owner && owner.id !== myId) {
      setMapMessage(
        `${country.name} قبلاً انتخاب شده است.`,
        true
      );
      return;
    }

    if (typeof socket === "undefined") {
      setMapMessage(
        "اتصال بازی به سرور برقرار نیست.",
        true
      );
      return;
    }

    setMapMessage(`در حال انتخاب ${country.name}...`);

    socket.emit("chooseCountry", code, result => {
      if (result?.ok) {
        setMapMessage(
          `کشور ${country.flag} ${country.name} انتخاب شد.`
        );
      } else {
        setMapMessage(
          result?.error || "انتخاب کشور انجام نشد.",
          true
        );
      }
    });
  }

  // اطلاعات و کلیک روی هر کشور
  function onCountryFeature(feature, layer) {
    const code = getCountryCode(feature);
    const country = code ? findCountry(code) : null;

    if (!country) return;

    layer.bindTooltip(
      `${country.flag || ""} ${country.name}`,
      {
        sticky: true,
        direction: "top"
      }
    );

    layer.on("click", () => {
      const currentOwner = getOwner(code);

      let detail = "کشور آزاد";

      if (currentOwner) {
        detail =
          currentOwner.id === getCurrentPlayerId()
            ? "کشور شما"
            : "انتخاب‌شده توسط بازیکن دیگر";
      }

      const popupContent = document.createElement("div");
      popupContent.className = "map-popup";

      const title = document.createElement("strong");
      title.textContent =
        `${country.flag || ""} ${country.name}`;

      const status = document.createElement("small");
      status.textContent = detail;

      popupContent.appendChild(title);
      popupContent.appendChild(status);

      layer.bindPopup(popupContent).openPopup();

      if (
        currentOwner &&
        currentOwner.id !== getCurrentPlayerId()
      ) {
        setMapMessage(
          `${country.name} توسط بازیکن دیگری انتخاب شده است.`,
          true
        );
        return;
      }

      chooseCountryFromMap(code);
    });
  }

  // دریافت فهرست کشورها از سرور
  async function loadCountryList() {
    try {
      const response = await fetch("/api/countries");

      if (!response.ok) {
        throw new Error("Country API error");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Invalid country list");
      }

      mapCountries = data;

      refreshMapColors();

    } catch (error) {
      console.error("Country list error:", error);

      setMapMessage(
        "دریافت فهرست کشورها ناموفق بود.",
        true
      );
    }
  }

  // دریافت نقشه واقعی جهان
  async function loadWorldGeoJSON() {
    if (mapLoading || mapReady) return;

    mapLoading = true;

    const geoJSONUrl =
      "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

    try {
      setMapMessage("در حال دریافت نقشه جهان...");

      const response = await fetch(geoJSONUrl);

      if (!response.ok) {
        throw new Error("World map download failed");
      }

      const geoData = await response.json();

      if (!geoData || !Array.isArray(geoData.features)) {
        throw new Error("Invalid GeoJSON data");
      }

      worldLayer = L.geoJSON(geoData, {
        style: getFeatureStyle,
        onEachFeature: onCountryFeature
      }).addTo(worldMap);

      mapReady = true;

      refreshMapColors();

      setMapMessage(
        "نقشه جهان آماده است. روی یک کشور بزن."
      );

    } catch (error) {
      console.error("World map error:", error);

      setMapMessage(
        "بارگذاری نقشه ناموفق بود. اتصال اینترنت را بررسی کن.",
        true
      );

    } finally {
      mapLoading = false;
    }
  }

  // ساخت نقشه
  function createMap() {
    const mapElement = document.getElementById("worldMap");

    if (!mapElement) return;

    if (worldMap) {
      worldMap.invalidateSize();
      return;
    }

    if (typeof L === "undefined") {
      setMapMessage(
        "کتابخانه نقشه بارگذاری نشده است.",
        true
      );
      return;
    }

    worldMap = L.map("worldMap", {
      center: [25, 15],
      zoom: 2,
      minZoom: 2,
      maxZoom: 7,
      zoomControl: true,
      scrollWheelZoom: true,
      worldCopyJump: true
    });

    L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      {
        subdomains: "abcd",
        maxZoom: 19,
        attribution:
          '&copy; OpenStreetMap &copy; CARTO'
      }
    ).addTo(worldMap);

    loadWorldGeoJSON();

    requestAnimationFrame(() => {
      if (worldMap) {
        worldMap.invalidateSize();
      }
    });
  }

  // دریافت وضعیت لابی
  function listenToGame() {
    if (typeof socket === "undefined") return;

    socket.on("roomState", room => {
      if (!room) return;

      latestRoom = room;

      createMap();
      refreshMapColors();
    });
  }

  // راه‌اندازی مستقل نقشه
  function initializeMap() {
    createMap();
    loadCountryList();
    listenToGame();

    setTimeout(() => {
      if (worldMap) {
        worldMap.invalidateSize();
      }
    }, 500);
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initializeMap
    );
  } else {
    initializeMap();
  }

  console.log("WORLD WAR interactive world map loaded.");

})();
