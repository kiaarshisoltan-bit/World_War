"use strict";

// ================================================
// WORLD WAR - INTERACTIVE WORLD MAP
// ================================================

(function () {
  let worldMap = null;
  let worldLayer = null;
  let mapCountries = [];
  let latestRoom = null;
  let mapReady = false;

  const mapStatus = () => document.getElementById("mapStatus");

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

  function setMapMessage(message, error = false) {
    const element = mapStatus();

    if (!element) return;

    element.textContent = message;
    element.style.color = error ? "#ff8995" : "#9cabc0";
  }

  // تلاش برای خواندن کد کشور از اطلاعات GeoJSON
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

  function findCountry(code) {
    return mapCountries.find(country => country.id === code);
  }

  function getPlayers() {
    return latestRoom?.players || [];
  }

  function getOwner(code) {
    return getPlayers().find(player => player.countryId === code);
  }

  function getCurrentPlayerId() {
    return localStorage.getItem("ww_player_id");
  }

  function getPlayerColor(player) {
    if (!player) return "#52677e";

    if (player.id === getCurrentPlayerId()) {
      return "#20a879";
    }

    const players = getPlayers();
    const index = players.findIndex(item => item.id === player.id);

    return countryColors[
      Math.max(0, index) % countryColors.length
    ];
  }

  // رنگ کشورها بر اساس وضعیت انتخاب
  function getFeatureStyle(feature) {
    const code = getCountryCode(feature);
    const country = code ? findCountry(code) : null;

    // کشورهایی که در فهرست بازی وجود ندارند
    if (!country) {
      return {
        color: "#34465b",
        weight: 0.7,
        fillColor: "#26394f",
        fillOpacity: 0.48
      };
    }

    const owner = getOwner(code);

    // کشور آزاد
    if (!owner) {
      return {
        color: "#a7b5c5",
        weight: 0.9,
        fillColor: "#52677e",
        fillOpacity: 0.78
      };
    }

    // کشور انتخاب‌شده توسط بازیکن
    const isMine = owner.id === getCurrentPlayerId();

    return {
      color: isMine ? "#75ffd0" : "#f4d18a",
      weight: isMine ? 2 : 1.3,
      fillColor: getPlayerColor(owner),
      fillOpacity: 0.9
    };
  }

  // به‌روزرسانی رنگ کشورها پس از تغییر بازیکنان
  function refreshMapColors() {
    if (!worldLayer) return;

    worldLayer.eachLayer(layer => {
      layer.setStyle(getFeatureStyle(layer.feature));
    });
  }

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
      setMapMessage("شناسه بازیکن پیدا نشد. دوباره وارد لابی شو.", true);
      return;
    }

    const owner = getOwner(code);

    if (owner && owner.id !== myId) {
      setMapMessage(
        `${country.name} قبلاً توسط بازیکن دیگری انتخاب شده است.`,
        true
      );
      return;
    }

    if (typeof socket === "undefined") {
      setMapMessage("اتصال بازی به سرور برقرار نیست.", true);
      return;
    }

    setMapMessage(`در حال انتخاب ${country.name}...`);

    socket.emit("chooseCountry", code, result => {
      if (result?.ok) {
        setMapMessage(
          `کشور ${country.flag} ${country.name} با موفقیت انتخاب شد.`
        );
      } else {
        setMapMessage(
          result?.error || "انتخاب کشور انجام نشد.",
          true
        );
      }
    });
  }

  function onCountryFeature(feature, layer) {
    const code = getCountryCode(feature);
    const country = code ? findCountry(code) : null;

    if (!country) return;

    const owner = getOwner(code);

    let detail = "کشور آزاد";

    if (owner) {
      detail = owner.id === getCurrentPlayerId()
        ? "کشور شما"
        : "انتخاب‌شده توسط بازیکن دیگر";
    }

    layer.bindTooltip(
      `${country.flag} ${country.name}`,
      {
        sticky: true,
        direction: "top"
      }
    );

    layer.on("click", () => {
      const currentOwner = getOwner(code);

      let currentDetail = "کشور آزاد";

      if (currentOwner) {
        currentDetail =
          currentOwner.id === getCurrentPlayerId()
            ? "کشور شما"
            : "انتخاب‌شده توسط بازیکن دیگر";
      }

      const popupContent = `
        <div class="map-popup">
          <strong>${country.flag} ${country.name}</strong>
          <small>${currentDetail}</small>
        </div>
      `;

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

  async function loadCountryList() {
    try {
      const response = await fetch("/api/countries");

      if (!response.ok) {
        throw new Error("Country API error");
      }

      mapCountries = await response.json();

      if (mapReady) {
        refreshMapColors();
      }
    } catch (error) {
      console.error("Map country list error:", error);

      setMapMessage(
        "دریافت اطلاعات کشورها ناموفق بود. فهرست انتخاب کشور همچنان فعال است.",
        true
      );
    }
  }

  async function loadWorldGeoJSON() {
    const geoJSONUrl =
      "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

    try {
      setMapMessage("در حال دریافت نقشه جهان...");

      const response = await fetch(geoJSONUrl);

      if (!response.ok) {
        throw new Error("World map download failed");
      }

      const geoData = await response.json();

      worldLayer = L.geoJSON(geoData, {
        style: getFeatureStyle,
        onEachFeature: onCountryFeature
      }).addTo(worldMap);

      mapReady = true;

      refreshMapColors();

      setMapMessage(
        "نقشه آماده است. روی یکی از کشورهای قابل انتخاب بزن."
      );

    } catch (error) {
      console.error("World map error:", error);

      setMapMessage(
        "بارگذاری نقشه ناموفق بود. می‌توانی از فهرست کشورها استفاده کنی.",
        true
      );
    }
  }

  function createMap() {
    if (worldMap) {
      worldMap.invalidateSize();
      return;
    }

    if (typeof L === "undefined") {
      setMapMessage(
        "کتابخانه نقشه بارگذاری نشد. فهرست کشورها همچنان قابل استفاده است.",
        true
      );
      return;
    }

    const mapElement = document.getElementById("worldMap");

    if (!mapElement) return;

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
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
      }
    ).addTo(worldMap);

    loadWorldGeoJSON();

    setTimeout(() => {
      if (worldMap) {
        worldMap.invalidateSize();
      }
    }, 350);
  }

  // دریافت وضعیت جدید لابی
  if (typeof socket !== "undefined") {
    socket.on("roomState", room => {
      if (!room) return;

      latestRoom = room;

      if (!worldMap) {
        createMap();
      } else {
        worldMap.invalidateSize();
      }

      refreshMapColors();
    });
  }

  // بارگذاری مستقل فهرست کشورها
  loadCountryList();

  console.log("WORLD WAR interactive map loaded.");
})();
