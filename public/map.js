"use strict";

// ================================================
// WORLD WAR - WORLD OWNERSHIP MAP
// نقشه سیاسی جهان در صفحه اصلی بازی
// ================================================

(function () {
  let worldMap = null;
  let worldLayer = null;
  let mapCountries = [];
  let latestRoom = null;
  let mapReady = false;
  let mapLoading = false;
  let countriesLoading = false;

  const $ = id => document.getElementById(id);

  function setMapMessage(message, error = false) {
    const element = $("mapStatus");
    if (!element) return;
    element.textContent = message;
    element.style.color = error ? "#ff8995" : "#9cabc0";
  }

  function getCurrentPlayerId() {
    return localStorage.getItem("ww_player_id");
  }

  function getPlayers() {
    return Array.isArray(latestRoom?.players) ? latestRoom.players : [];
  }

  function findCountry(code) {
    return mapCountries.find(country =>
      String(country.id || "").toUpperCase() === code
    );
  }

  function getOwner(code) {
    return getPlayers().find(player =>
      String(player.countryId || "").toUpperCase() === code
    ) || null;
  }

  // رنگ ثابت و متفاوت برای هر کشور؛ با رفرش صفحه تغییر نمی‌کند.
  function getCountryColor(code) {
    let hash = 0;
    for (let i = 0; i < code.length; i++) {
      hash = (hash * 31 + code.charCodeAt(i)) % 360;
    }
    return `hsl(${hash}, 64%, 48%)`;
  }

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
      if (typeof value === "string" && /^[A-Z]{2}$/i.test(value.trim())) {
        return value.trim().toUpperCase();
      }
    }
    return null;
  }

  function getFeatureStyle(feature) {
    const code = getCountryCode(feature);
    const owner = code ? getOwner(code) : null;

    if (!code) {
      return {
        color: "#34465b",
        weight: 0.55,
        fillColor: "#26394f",
        fillOpacity: 0.18
      };
    }

    if (!owner) {
      return {
        color: "#8193a8",
        weight: 0.65,
        fillColor: getCountryColor(code),
        fillOpacity: 0.58
      };
    }

    const isMine = owner.id === getCurrentPlayerId();
    return {
      color: isMine ? "#a4ffe0" : "#ffffff",
      weight: isMine ? 2.2 : 1.5,
      fillColor: getCountryColor(code),
      fillOpacity: 0.96
    };
  }

  function refreshMapColors() {
    if (!worldLayer) return;
    worldLayer.eachLayer(layer => {
      if (layer.feature) layer.setStyle(getFeatureStyle(layer.feature));
    });
  }

  function onCountryFeature(feature, layer) {
    const code = getCountryCode(feature);
    if (!code) return;
    const country = findCountry(code);
    const geoName = feature?.properties?.ADMIN || feature?.properties?.name || code;
    const countryName = country?.name || geoName;
    const countryFlag = country?.flag || "";

    layer.bindTooltip(`${countryFlag} ${countryName}`, {
      sticky: true,
      direction: "top"
    });

    layer.on("click", () => {
      const owner = getOwner(code);
      const label = !owner
        ? (country ? "کشور بدون بازیکن" : "کشور خارج از فهرست انتخاب فعلی بازی")
        : owner.id === getCurrentPlayerId()
          ? "کشور تحت فرمان شما"
          : `کشور تحت فرمان ${owner.name}`;

      const content = document.createElement("div");
      content.className = "map-popup";
      const title = document.createElement("strong");
      title.textContent = `${countryFlag} ${countryName}`;
      const status = document.createElement("small");
      status.textContent = label;
      content.append(title, status);
      layer.bindPopup(content).openPopup();
    });
  }

  async function loadCountryList() {
    if (countriesLoading) return;
    countriesLoading = true;
    try {
      const response = await fetch("/api/countries");
      if (!response.ok) throw new Error("Country API error");
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("Invalid country list");
      mapCountries = data;
      refreshMapColors();
    } catch (error) {
      console.error("Country list error:", error);
      setMapMessage("دریافت فهرست کشورها ناموفق بود.", true);
    } finally {
      countriesLoading = false;
    }
  }

  async function loadWorldGeoJSON() {
    if (mapLoading || mapReady || !worldMap) return;
    mapLoading = true;
    const url = "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

    try {
      setMapMessage("در حال دریافت مرز کشورهای جهان...");
      const response = await fetch(url);
      if (!response.ok) throw new Error("World map download failed");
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
      setMapMessage("نقشه سیاسی جهان آماده است.");
    } catch (error) {
      console.error("World map error:", error);
      setMapMessage("بارگذاری نقشه ناموفق بود؛ اتصال اینترنت را بررسی کن.", true);
    } finally {
      mapLoading = false;
    }
  }

  function createMap() {
    const mapElement = $("worldMap");
    if (!mapElement) return;

    if (typeof L === "undefined") {
      setMapMessage("کتابخانه نقشه بارگذاری نشده است.", true);
      return;
    }

    if (!worldMap) {
      worldMap = L.map("worldMap", {
        center: [25, 15],
        zoom: 2,
        minZoom: 2,
        maxZoom: 7,
        zoomControl: true,
        scrollWheelZoom: true,
        worldCopyJump: true
      });

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        subdomains: "abcd",
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap &copy; CARTO"
      }).addTo(worldMap);

      loadWorldGeoJSON();
    }

    requestAnimationFrame(() => {
      if (worldMap) worldMap.invalidateSize(true);
    });
  }

  function handleRoomState(room) {
    if (!room) return;
    latestRoom = room;

    // نقشه فقط پس از شروع بازی ساخته و نمایش داده می‌شود؛ نه در انتخاب کشور.
    if (room.status === "development" || room.status === "ended") {
      createMap();
      refreshMapColors();
      setTimeout(() => {
        if (worldMap) worldMap.invalidateSize(true);
      }, 250);
    }
  }

  function initializeMap() {
    loadCountryList();
    if (typeof socket !== "undefined") {
      socket.on("roomState", handleRoomState);
    }
    console.log("WORLD WAR ownership map ready.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeMap);
  } else {
    initializeMap();
  }
})();
