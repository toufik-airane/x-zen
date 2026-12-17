(function startLocalWeather() {
  "use strict";

  const STORAGE_KEY = "weather";
  const STALE_AFTER_MS = 30 * 60 * 1000;
  const WIDGET_GAP_PX = 14;
  const MIN_WIDGET_HEIGHT_PX = 120;
  const ACCOUNT_SELECTOR =
    'header[role="banner"] [data-testid="SideNav_AccountSwitcher_Button"]';
  let weatherState = { data: null, enabled: false };
  let bootObserver;
  let clearFailed = false;
  let observedPomodoro;
  let positionFrame;
  let requestRevision = 0;
  let activeRequest;
  let statusMessage = "";
  let weatherTimer;
  let widgetResizeObserver;

  function scheduleWidgetPosition() {
    if (positionFrame !== undefined) return;
    positionFrame = window.requestAnimationFrame(() => {
      positionFrame = undefined;
      const pomodoro = document.querySelector("#x-zen-pomodoro");
      const weather = document.querySelector("#x-zen-weather");
      if (!pomodoro || !weather) return;
      const top = pomodoro.getBoundingClientRect().bottom + WIDGET_GAP_PX;
      const accountTop = document
        .querySelector(ACCOUNT_SELECTOR)
        ?.getBoundingClientRect().top;
      const bottomLimit = Number.isFinite(accountTop)
        ? accountTop - WIDGET_GAP_PX
        : window.innerHeight - 82;
      const searchSpace = document.documentElement.dataset.xZenHideRightRail === "true"
        && window.innerWidth >= 1072 ? 64 : 0;
      const availableHeight = Math.max(0, Math.floor(bottomLimit - top - searchSpace));
      weather.style.top = `${top}px`;
      weather.style.maxHeight = `${availableHeight}px`;
      weather.dataset.hasSpace = String(
        availableHeight >= MIN_WIDGET_HEIGHT_PX
      );
      const weatherRect = weather.getBoundingClientRect();
      document.documentElement.style.setProperty(
        "--x-zen-search-top",
        `${weatherRect.height > 0 ? weatherRect.bottom + WIDGET_GAP_PX : top}px`
      );
    });
  }

  function observeWidgetPosition() {
    const pomodoro = document.querySelector("#x-zen-pomodoro");
    if (!pomodoro) return false;
    if (pomodoro !== observedPomodoro) {
      widgetResizeObserver ??= new ResizeObserver(scheduleWidgetPosition);
      widgetResizeObserver.disconnect();
      widgetResizeObserver.observe(pomodoro);
      const weather = document.querySelector("#x-zen-weather");
      if (weather) widgetResizeObserver.observe(weather);
      observedPomodoro = pomodoro;
    }
    scheduleWidgetPosition();
    return true;
  }

  function describeWeather(code) {
    if (code === 0) return "Clear";
    if (code === 1) return "Mostly clear";
    if (code === 2) return "Partly cloudy";
    if (code === 3) return "Overcast";
    if (code === 45 || code === 48) return "Foggy";
    if (code >= 51 && code <= 57) return "Drizzle";
    if (code >= 61 && code <= 67) return "Rain";
    if (code >= 71 && code <= 77) return "Snow";
    if (code >= 80 && code <= 82) return "Showers";
    if (code === 85 || code === 86) return "Snow showers";
    if (code >= 95) return "Thunderstorm";
    return "Mixed conditions";
  }

  function weatherIcon(code) {
    const cloud = '<path d="M8 23h17a6 6 0 0 0 0-12 8 8 0 0 0-15-2A7 7 0 0 0 8 23Z"/>';
    const sun = '<circle cx="16" cy="16" r="6"/><path d="M16 2v3m0 22v3M2 16h3m22 0h3M6 6l2 2m16 16 2 2M6 26l2-2M24 8l2-2"/>';
    let drawing = cloud;
    if (code === 0 || code === 1) drawing = sun;
    else if (code === 2) drawing = '<circle cx="9" cy="8" r="5"/>' + cloud;
    else if (code === 45 || code === 48) drawing = cloud + '<path d="M4 27h24M8 31h16"/>';
    else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) drawing = cloud + '<path d="m10 26-2 4m10-4-2 4m10-4-2 4"/>';
    else if ((code >= 71 && code <= 77) || code === 85 || code === 86) drawing = cloud + '<path d="M10 26v6m-3-3h6m10-3v6m-3-3h6"/>';
    else if (code >= 95) drawing = cloud + '<path d="m18 21-5 6h6l-4 5"/>';
    return `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
  }

  function sanitizeData(value) {
    const numericKeys = [
      "apparentTemperature",
      "high",
      "low",
      "temperature",
      "updatedAt",
      "weatherCode"
    ];
    if (!numericKeys.every((key) => Number.isFinite(value?.[key]))) return null;

    const place = typeof value?.place === "string" ? value.place.slice(0, 80) : "";
    return {
      ...Object.fromEntries(numericKeys.map((key) => [key, value[key]])),
      ...(place ? { place } : {})
    };
  }

  function relativeUpdateTime(updatedAt) {
    const minutes = Math.max(0, Math.floor((Date.now() - updatedAt) / 60000));
    if (minutes < 1) return "Updated now";
    return `Updated ${minutes} min ago`;
  }

  function render() {
    const widget = document.querySelector("#x-zen-weather");
    if (!widget) return;

    const data = weatherState.data;
    const loading = Boolean(activeRequest);
    widget.dataset.loading = String(loading);
    widget.querySelector(".x-zen-weather-consent").hidden = Boolean(data) || clearFailed;
    widget.querySelector(".x-zen-weather-current").hidden = !data;
    widget.querySelector(".x-zen-weather-update").hidden = !weatherState.enabled;
    widget.querySelector(".x-zen-weather-disable").hidden = !weatherState.enabled && !clearFailed;
    const place = widget.querySelector(".x-zen-weather-place");
    place.textContent = data?.place || "";
    place.hidden = !data?.place;
    widget.querySelector(".x-zen-weather-status").textContent =
      statusMessage || (loading ? "Updating" : data ? relativeUpdateTime(data.updatedAt) : "Opt in");

    if (data) {
      widget.querySelector(".x-zen-weather-icon").innerHTML = weatherIcon(data.weatherCode);
      widget.querySelector(".x-zen-weather-temperature").textContent = `${Math.round(data.temperature)}°`;
      widget.querySelector(".x-zen-weather-condition").textContent = describeWeather(data.weatherCode);
      widget.querySelector(".x-zen-weather-range").textContent =
        `H ${Math.round(data.high)}°  L ${Math.round(data.low)}°  Feels ${Math.round(data.apparentTemperature)}°`;
    }
  }

  function getPosition() {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        maximumAge: STALE_AFTER_MS,
        timeout: 12000
      });
    });
  }

  async function lookupPlace(latitude, longitude, signal) {
    // Best-effort: a missing city label should never break the forecast.
    try {
      const query = new URLSearchParams({
        latitude,
        longitude,
        localityLanguage: "en"
      });
      const response = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?${query}`,
        { signal }
      );
      if (!response.ok) return "";
      const payload = await response.json();
      const city = payload.city || payload.locality || payload.principalSubdivision;
      if (typeof city !== "string" || !city.trim()) return "";
      const country =
        typeof payload.countryCode === "string" && payload.countryCode.trim()
          ? ` ${payload.countryCode.trim()}`
          : "";
      return `${city.trim()}${country}`;
    } catch {
      return "";
    }
  }

  async function updateWeather() {
    if (!weatherState.enabled || activeRequest) return;
    const requestedRevision = ++requestRevision;
    const controller = new AbortController();
    activeRequest = controller;
    let timeout;
    statusMessage = "";
    render();

    try {
      const position = await getPosition();
      if (requestedRevision !== requestRevision) return;
      timeout = window.setTimeout(() => controller.abort(), 12000);
      const latitude = position.coords.latitude.toFixed(2);
      const longitude = position.coords.longitude.toFixed(2);
      const query = new URLSearchParams({
        current: "temperature_2m,apparent_temperature,weather_code",
        daily: "temperature_2m_max,temperature_2m_min",
        forecast_days: "1",
        latitude,
        longitude,
        temperature_unit: "celsius",
        timezone: "auto"
      });
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
        signal: controller.signal
      });
      if (requestedRevision !== requestRevision) return;
      if (!response.ok) throw new Error(`Weather request failed: ${response.status}`);
      const payload = await response.json();
      if (requestedRevision !== requestRevision) return;
      const data = sanitizeData({
        apparentTemperature: payload.current?.apparent_temperature,
        high: payload.daily?.temperature_2m_max?.[0],
        low: payload.daily?.temperature_2m_min?.[0],
        temperature: payload.current?.temperature_2m,
        updatedAt: Date.now(),
        weatherCode: payload.current?.weather_code,
        place: await lookupPlace(latitude, longitude, controller.signal)
      });
      if (!data) throw new Error("Weather response was incomplete");
      if (requestedRevision !== requestRevision) return;

      weatherState = { data, enabled: true };
      await chrome.storage.local
        .set({ [STORAGE_KEY]: weatherState })
        .catch(() => {});
    } catch (error) {
      if (requestedRevision !== requestRevision) return;
      if (!weatherState.data) weatherState.enabled = false;
      statusMessage = error?.code === 1 ? "Location access is off" : "Weather unavailable";
    } finally {
      window.clearTimeout(timeout);
      if (requestedRevision === requestRevision) {
        activeRequest = undefined;
        render();
      }
    }
  }

  function applyStoredWeather(value) {
    requestRevision += 1;
    activeRequest?.abort();
    activeRequest = undefined;
    statusMessage = "";
    clearFailed = false;
    const enabled = value?.enabled === true;
    weatherState = { enabled, data: enabled ? sanitizeData(value.data) : null };
    render();
  }

  async function disableWeather() {
    applyStoredWeather();
    const revision = requestRevision;
    try {
      await chrome.storage.local.remove(STORAGE_KEY);
    } catch {
      if (revision !== requestRevision) return;
      clearFailed = true;
      statusMessage = "Could not clear cache. Retry Turn off.";
      render();
    }
  }

  function ensureWidget() {
    if (!document.body) return false;
    if (document.querySelector("#x-zen-weather")) return true;

    const widget = document.createElement("aside");
    widget.id = "x-zen-weather";
    widget.setAttribute("aria-label", "Local weather");
    widget.innerHTML = `
      <div class="x-zen-weather-heading">
        <strong>Weather</strong>
        <button type="button" class="x-zen-weather-update" aria-label="Update local weather" hidden>↻</button>
      </div>
      <div class="x-zen-weather-consent">
        <p>x-zen rounds your browser location and sends it to Open-Meteo for the forecast and to BigDataCloud for an approximate city label. Coordinates are not stored.</p>
        <button type="button" class="x-zen-weather-enable">Share approximate location</button>
      </div>
      <div class="x-zen-weather-current" hidden>
        <div class="x-zen-weather-now">
          <div class="x-zen-weather-temperature">--°</div>
          <span class="x-zen-weather-icon" aria-hidden="true"></span>
        </div>
        <div class="x-zen-weather-condition">Unavailable</div>
        <div class="x-zen-weather-place" hidden></div>
        <div class="x-zen-weather-range"></div>
      </div>
      <div class="x-zen-weather-footer">
        <span class="x-zen-weather-status">Opt in</span>
        <button type="button" class="x-zen-weather-disable" hidden>Turn off</button>
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
      </div>
    `;
    widget.addEventListener("click", (event) => {
      // The host page can dispatch synthetic clicks on content-script controls.
      if (!event.isTrusted) return;
      if (event.target.closest?.(".x-zen-weather-disable")) {
        disableWeather();
      } else if (event.target.closest?.(".x-zen-weather-enable")) {
        weatherState.enabled = true;
        updateWeather();
      } else if (event.target.closest?.(".x-zen-weather-update")) {
        updateWeather();
      }
    });
    document.body.append(widget);
    render();
    return true;
  }

  function bootWidgets() {
    if (ensureWidget() && observeWidgetPosition()) bootObserver?.disconnect();
  }

  const initialLoadRevision = requestRevision;
  chrome.storage.local
    .get(STORAGE_KEY)
    .then((result) => {
      if (initialLoadRevision !== requestRevision) return;
      applyStoredWeather(result[STORAGE_KEY]);
      if (
        weatherState.enabled &&
        (!weatherState.data || Date.now() - weatherState.data.updatedAt >= STALE_AFTER_MS)
      ) {
        updateWeather();
      }
    })
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[STORAGE_KEY]) return;
    applyStoredWeather(changes[STORAGE_KEY].newValue);
  });

  bootObserver = new MutationObserver(bootWidgets);
  bootObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
  window.addEventListener("resize", scheduleWidgetPosition, { passive: true });
  window.addEventListener(
    "pagehide",
    (event) => {
      if (event.persisted) return;
      requestRevision += 1;
      activeRequest?.abort();
      bootObserver.disconnect();
      widgetResizeObserver?.disconnect();
      if (positionFrame !== undefined) window.cancelAnimationFrame(positionFrame);
      window.clearInterval(weatherTimer);
    }
  );
  bootWidgets();
  weatherTimer = window.setInterval(() => {
    render();
    if (
      weatherState.enabled &&
      weatherState.data &&
      !activeRequest &&
      Date.now() - weatherState.data.updatedAt >= STALE_AFTER_MS
    ) {
      updateWeather();
    }
  }, 60000);
})();
