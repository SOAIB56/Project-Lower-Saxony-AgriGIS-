/* =========================================================
   AGRICULTURAL CROP MONITORING SYSTEM - FRONTEND
   ========================================================= */

/* =========================================================
   ENTRY / ACCOUNT FLOW
   ========================================================= */

const entryScreen = document.getElementById("entry-screen");
const welcomePanel = document.getElementById("welcome-panel");
const accountChoicePanel = document.getElementById("account-choice-panel");
const existingAccountPanel = document.getElementById("existing-account-panel");
const newAccountPanel = document.getElementById("new-account-panel");

const startMonitoringButton = document.getElementById("start-monitoring");
const existingAccountButton = document.getElementById(
  "existing-account-button",
);
const newAccountButton = document.getElementById("new-account-button");
const backToWelcome = document.getElementById("back-to-welcome");
const backToAccountChoiceExisting = document.getElementById(
  "back-to-account-choice-existing",
);
const backToAccountChoiceNew = document.getElementById(
  "back-to-account-choice-new",
);

const registrationForm = document.getElementById("registration-form");
const registrationMessage = document.getElementById("registration-message");
const existingAccountForm = document.getElementById("existing-account-form");
const existingAccountMessage = document.getElementById(
  "existing-account-message",
);

const appShell = document.querySelector(".app-shell");
const logoutButton = document.getElementById("logout-button");
const profileButton = document.getElementById("profile-button");
const profileEmailPopup = document.getElementById("profile-email-popup");
const profileEmailText = document.getElementById("profile-email-text");
/* =========================================================
   LOGOUT
   ========================================================= */

logoutButton?.addEventListener("click", async () => {
  try {
    const response = await fetch("/api/logout", {
      method: "POST",
    });

    if (!response.ok) {
      throw new Error("Could not log out.");
    }

    // Reload the page so the user returns to the
    // clean Welcome screen.
    window.location.reload();
  } catch (error) {
    alert(error.message || "Could not log out.");
  }
});
function showEntryPanel(panel) {
  [
    welcomePanel,
    accountChoicePanel,
    existingAccountPanel,
    newAccountPanel,
  ].forEach((item) => {
    if (item) item.classList.add("hidden");
  });
  if (panel) panel.classList.remove("hidden");
}

function hideEntryAndOpenApp(user) {
  if (entryScreen) entryScreen.style.display = "none";
  if (appShell) appShell.style.display = "grid";

  applyUserWelcome(user);
  setupCropWorkflow();
}

function showEntryAgain() {
  if (entryScreen) entryScreen.style.display = "flex";
  if (appShell) appShell.style.display = "grid";
}

startMonitoringButton?.addEventListener("click", () =>
  showEntryPanel(accountChoicePanel),
);
existingAccountButton?.addEventListener("click", () =>
  showEntryPanel(existingAccountPanel),
);
newAccountButton?.addEventListener("click", () =>
  showEntryPanel(newAccountPanel),
);
backToWelcome?.addEventListener("click", () => showEntryPanel(welcomePanel));
backToAccountChoiceExisting?.addEventListener("click", () =>
  showEntryPanel(accountChoicePanel),
);
backToAccountChoiceNew?.addEventListener("click", () =>
  showEntryPanel(accountChoicePanel),
);

function splitFullName(fullName) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return { firstName: parts[0] || "", lastName: "" };
  }
  return {
    firstName: parts.shift(),
    lastName: parts.join(" "),
  };
}

registrationForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const firstName =
    document.getElementById("registration-first-name")?.value.trim() || "";
  const lastName =
    document.getElementById("registration-last-name")?.value.trim() || "";
  const email =
    document.getElementById("registration-email")?.value.trim().toLowerCase() ||
    "";
  const consent =
    document.getElementById("registration-consent")?.checked || false;

  if (registrationMessage) {
    registrationMessage.className = "registration-message";
    registrationMessage.textContent = "Creating your account...";
  }

  try {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        first_name: firstName,
        last_name: lastName,
        email,
        consent_given: consent,
      }),
    });

    const contentType = response.headers.get("content-type") || "";
    let data;

    if (contentType.includes("application/json")) {
      data = await response.json();
    } else {
      const text = await response.text();
      throw new Error(
        `Server returned an unexpected response: ${text.slice(0, 180)}`,
      );
    }

    if (!response.ok) {
      throw new Error(data.error || "Registration failed.");
    }

    if (registrationMessage) {
      registrationMessage.className = "registration-message success";
      registrationMessage.textContent = "Account created successfully.";
    }

    hideEntryAndOpenApp(data.user);
  } catch (error) {
    if (registrationMessage) {
      registrationMessage.className = "registration-message error";
      registrationMessage.textContent = error.message || String(error);
    }
  }
});

/* =========================================================
   EXISTING ACCOUNT LOGIN
   ========================================================= */

existingAccountForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const fullName =
    document.getElementById("existing-full-name")?.value.trim() || "";

  const email =
    document.getElementById("existing-email")?.value.trim().toLowerCase() || "";

  if (!fullName || !email) {
    if (existingAccountMessage) {
      existingAccountMessage.className = "registration-message error";
      existingAccountMessage.textContent =
        "Please enter your full name and email address.";
    }
    return;
  }

  if (existingAccountMessage) {
    existingAccountMessage.className = "registration-message";
    existingAccountMessage.textContent = "Checking your account...";
  }

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        full_name: fullName,
        email: email,
      }),
    });

    const contentType = response.headers.get("content-type") || "";

    let data;

    if (contentType.includes("application/json")) {
      data = await response.json();
    } else {
      const text = await response.text();

      throw new Error(
        `Server returned an unexpected response: ${text.slice(0, 180)}`,
      );
    }

    if (!response.ok) {
      throw new Error(data.error || "Could not find your account.");
    }

    if (existingAccountMessage) {
      existingAccountMessage.className = "registration-message success";

      existingAccountMessage.textContent = "Account found. Welcome back!";
    }

    hideEntryAndOpenApp(data.user);

    /*
     * Load ONLY this user's saved fields
     * after the login session has been created.
     */
    await loadSavedFields();
  } catch (error) {
    if (existingAccountMessage) {
      existingAccountMessage.className = "registration-message error";

      existingAccountMessage.textContent = error.message || String(error);
    }
  }
});

async function restoreSession() {
  try {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();

    if (data.registered && data.user) {
      hideEntryAndOpenApp({
        id: data.user.id,
        first_name: data.user.name?.split(" ")[0] || "",
        last_name: data.user.name?.split(" ").slice(1).join(" ") || "",
        email: data.user.email,
        name: data.user.name,
      });
    }
  } catch (error) {
    console.warn("Could not restore session:", error);
  }
}

function applyUserWelcome(user) {
  const fullName =
    user?.name ||
    `${user?.first_name || ""} ${user?.last_name || ""}`.trim() ||
    "Farmer";

  const eyebrow = document.querySelector(".fields-sidebar .eyebrow");
  const sidebarTitle = document.querySelector(
    ".fields-sidebar .sidebar-header h1",
  );
  const addFieldButton = document.getElementById("toggle-field-form");

  if (eyebrow) {
    eyebrow.textContent = "WELCOME";
  }

  if (sidebarTitle) {
    const firstName =
      user?.first_name || fullName.split(" ").slice(0, -1).join(" ");

    const lastName = user?.last_name || fullName.split(" ").slice(-1).join(" ");

    sidebarTitle.textContent = `${lastName}, ${firstName}`;
  }

  if (addFieldButton) {
    addFieldButton.style.display = "none";
  }

  const brand = document.getElementById("profile-button");

  if (brand) {
    brand.textContent = (user?.first_name || "F").charAt(0).toUpperCase();

    const email = user?.email || "";

    brand.title = email ? `Email: ${email}` : "Farmer account";

    brand.dataset.email = email;

    if (profileEmailText) {
      profileEmailText.textContent = email || "No email available";
    }
  }
}
profileButton?.addEventListener("click", (event) => {
  event.stopPropagation();

  if (!profileEmailPopup) return;

  profileEmailPopup.classList.toggle("hidden");
});

document.addEventListener("click", (event) => {
  if (
    profileEmailPopup &&
    !profileEmailPopup.contains(event.target) &&
    event.target !== profileButton
  ) {
    profileEmailPopup.classList.add("hidden");
  }
});
/* =========================================================
   MAP
   ========================================================= */

const map = L.map("map", {
  minZoom: 7,
  zoomControl: false,
}).setView([52.75, 9.5], 7);

L.control.zoom({ position: "bottomright" }).addTo(map);

const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

let lowerSaxonyGeoJSON = null;

fetch("/static/NI_geoJSON_SHP.geojson")
  .then((response) => response.json())
  .then((data) => {
    lowerSaxonyGeoJSON = data;

    try {
      map.fitBounds(L.geoJSON(data).getBounds().pad(0.03));
    } catch (_) {}

    console.log("Lower Saxony boundary loaded.");
  })
  .catch((error) => {
    console.error("Could not load Lower Saxony boundary:", error);
  });

fetch("/static/differnces.geojson")
  .then((response) => response.json())
  .then((data) => {
    L.geoJSON(data, {
      style: {
        fillColor: "#ffffff",
        fillOpacity: 1,
        color: "#ffffff",
        weight: 0,
      },
    }).addTo(map);

    console.log("Outside Lower Saxony mask loaded.");
  })
  .catch((error) => {
    console.error("Could not load Lower Saxony mask:", error);
  });

const drawnItems = new L.FeatureGroup().addTo(map);

let currentLayer = null;
let ndviOverlay = null;
let savedFieldsData = [];
let selectedField = null;
let selectedFieldLayer = null;
let selectedFieldId = null;
let workflowInitialized = false;
let workflowMode = null;

const savedFieldsLayer = new L.GeoJSON(null, {
  style: (feature) => ({
    color: feature.properties?.id === selectedFieldId ? "#ffffff" : "#25c468",
    weight: feature.properties?.id === selectedFieldId ? 4 : 2.5,
    fillColor: "#1a9b4c",
    fillOpacity: feature.properties?.id === selectedFieldId ? 0.22 : 0.12,
  }),
  onEachFeature: (feature, layer) => {
    layer.on("click", () => selectSavedField(feature, layer));
    const p = feature.properties || {};
    layer.bindTooltip(
      `${escapeHtml(p.name || "Field")} · ${p.area_ha ?? "—"} ha`,
    );
  },
}).addTo(map);

const drawControl = new L.Control.Draw({
  position: "bottomright",
  edit: {
    featureGroup: drawnItems,
    edit: false,
    remove: true,
  },
  draw: {
    polygon: {
      allowIntersection: false,
      showArea: true,
      shapeOptions: {
        color: "#ffffff",
        weight: 3,
        fillColor: "#1bb95f",
        fillOpacity: 0.25,
      },
    },
    marker: false,
    polyline: false,
    rectangle: false,
    circle: false,
    circlemarker: false,
  },
});

map.addControl(drawControl);
/* =========================================================
   LOWER SAXONY SELECTION WARNING
   ========================================================= */
function getLowerSaxonyBoundaryFeature() {
  if (!lowerSaxonyGeoJSON) return null;

  // Already a single Feature
  if (lowerSaxonyGeoJSON.type === "Feature") {
    return lowerSaxonyGeoJSON;
  }

  // GeoJSON exported from QGIS is often a FeatureCollection
  if (lowerSaxonyGeoJSON.type === "FeatureCollection") {
    const polygonFeatures = lowerSaxonyGeoJSON.features.filter((feature) => {
      const type = feature?.geometry?.type;
      return type === "Polygon" || type === "MultiPolygon";
    });

    if (polygonFeatures.length === 0) {
      return null;
    }

    // One polygon/multipolygon = use it directly
    if (polygonFeatures.length === 1) {
      return polygonFeatures[0];
    }

    // Multiple polygons = combine them into one MultiPolygon
    return turf.combine(turf.featureCollection(polygonFeatures)).features[0];
  }

  return null;
}
function showLowerSaxonySelectionPopup(layer) {
  const center = layer.getBounds().getCenter();

  L.popup({
    className: "lower-saxony-warning-popup",
    closeButton: true,
    autoClose: true,
    closeOnClick: true,
    maxWidth: 380,
  })
    .setLatLng(center)
    .setContent(
      `
      <div class="selection-warning-content">
        <div class="selection-warning-title">
          Selection not allowed
        </div>

        <div class="selection-warning-text">
          The selected area is not entirely within Lower Saxony.
          Please select an area that lies completely within
          Lower Saxony.
        </div>
      </div>
    `,
    )
    .openOn(map);
}

/* Spacebar finishes the polygon after at least 3 points. */
if (L.drawLocal?.draw?.handlers?.polygon?.tooltip) {
  L.drawLocal.draw.handlers.polygon.tooltip.end = "To finish, press SPACE";
}

document.addEventListener("keydown", (event) => {
  if (event.code !== "Space") return;

  const polygonHandler = drawControl?._toolbars?.draw?._modes?.polygon?.handler;

  if (
    polygonHandler &&
    polygonHandler._enabled &&
    polygonHandler._markers &&
    polygonHandler._markers.length >= 3
  ) {
    event.preventDefault();
    polygonHandler._finishShape();
  }
});

/* =========================================================
   DOM REFERENCES
   ========================================================= */

const saveButton = document.getElementById("save-field");
const weatherButton = document.getElementById("load-weather");
const sentinelButton = document.getElementById("search-sentinel");
const ndviButton = document.getElementById("load-ndvi");
const fieldResult = document.getElementById("field-result");
const weatherResult = document.getElementById("weather-result");
const sentinelResult = document.getElementById("sentinel-result");
const fieldsList = document.getElementById("fields-list");
const fieldSearch = document.getElementById("field-search");
const layerMenu = document.getElementById("layer-menu");
const fieldForm = document.getElementById("field-form");

/* =========================================================
   DRAWING / FIELD SELECTION
   ========================================================= */

map.on(L.Draw.Event.CREATED, (event) => {
  drawnItems.clearLayers();
  currentLayer = event.layer;
  drawnItems.addLayer(currentLayer);

  const geometry = currentLayer.toGeoJSON().geometry;

  if (!lowerSaxonyGeoJSON) {
    fieldResult.className = "inline-message error";
    fieldResult.textContent =
      "Lower Saxony boundary is still loading. Please try again.";
    drawnItems.clearLayers();
    currentLayer = null;
    enableFieldButtons(false);
    return;
  }

  /* Exact field must be completely inside Lower Saxony. */
  try {
    const fieldFeature = turf.feature(geometry);
    const boundaryFeature = getLowerSaxonyBoundaryFeature();

    if (!boundaryFeature) {
      throw new Error("Lower Saxony boundary is not a valid polygon.");
    }

    const isInsideLowerSaxony = turf.booleanWithin(
      fieldFeature,
      boundaryFeature,
    );

    if (!isInsideLowerSaxony) {
      showLowerSaxonySelectionPopup(event.layer);

      fieldResult.className = "inline-message error";
      fieldResult.textContent =
        "Your field must be completely inside Lower Saxony.";

      drawnItems.clearLayers();
      currentLayer = null;
      enableFieldButtons(false);
      clearTemporarySelectionUI();
      return;
    }
  } catch (error) {
    console.error("Boundary validation failed:", error);

    showLowerSaxonySelectionPopup(event.layer);

    fieldResult.className = "inline-message error";
    fieldResult.textContent =
      "Could not validate the field against the Lower Saxony boundary.";

    drawnItems.clearLayers();
    currentLayer = null;
    enableFieldButtons(false);
    clearTemporarySelectionUI();
    return;
  }

  selectedField = {
    id: null,
    name: document.getElementById("field-name")?.value.trim() || "New field",
    geometry,
    area_ha: calculateAreaHa(geometry),
  };

  selectedFieldLayer = currentLayer;
  selectedFieldId = null;

  if (fieldResult) {
    fieldResult.className = "inline-message success";
    fieldResult.textContent = `Field selected · ${selectedField.area_ha.toFixed(2)} ha`;
  }

  if (workflowInitialized) {
    syncWorkflowWithCurrentSelection();
  }

  enableFieldButtons(true);
});

map.on(L.Draw.Event.DELETED, () => {
  currentLayer = null;
  selectedField = null;
  selectedFieldLayer = null;
  selectedFieldId = null;

  clearTemporarySelectionUI();
  enableFieldButtons(false);

  if (workflowInitialized) {
    syncWorkflowWithCurrentSelection();
  }
});

function selectSavedField(feature, layer) {
  selectedField = {
    id: feature.properties?.id ?? null,
    name: feature.properties?.name || "Field",
    geometry: feature.geometry,
    area_ha: Number(feature.properties?.area_ha || 0),
    crop: feature.properties?.crop || "",
    cultivation_date: feature.properties?.cultivation_date || "",
  };

  selectedFieldId = selectedField.id;
  selectedFieldLayer = layer;

  if (currentLayer) {
    drawnItems.removeLayer(currentLayer);
    currentLayer = null;
  }

  savedFieldsLayer.setStyle((savedFeature) => ({
    color:
      savedFeature.properties?.id === selectedFieldId ? "#ffffff" : "#25c468",
    weight: savedFeature.properties?.id === selectedFieldId ? 4 : 2.5,
    fillColor: "#1a9b4c",
    fillOpacity: savedFeature.properties?.id === selectedFieldId ? 0.22 : 0.12,
  }));

  try {
    map.fitBounds(layer.getBounds().pad(0.15));
  } catch (_) {}

  renderSelectedFieldInfo();

  if (workflowInitialized) {
    syncWorkflowWithCurrentSelection();
  }

  enableFieldButtons(true);
}

function clearTemporarySelectionUI() {
  if (fieldResult) {
    fieldResult.className = "inline-message";
    fieldResult.textContent = "";
  }
}

function enableFieldButtons(enabled) {
  [saveButton, weatherButton, sentinelButton, ndviButton].forEach((button) => {
    if (button) button.disabled = !enabled;
  });
}

function renderSelectedFieldInfo() {
  if (!fieldResult || !selectedField) return;

  const cropText = selectedField.crop
    ? ` · Crop: ${escapeHtml(selectedField.crop)}`
    : "";

  fieldResult.className = "inline-message success";
  fieldResult.innerHTML =
    `Selected: <strong>${escapeHtml(selectedField.name)}</strong> · ` +
    `${Number(selectedField.area_ha || 0).toFixed(2)} ha${cropText}`;
}

/* =========================================================
   HELPERS
   ========================================================= */

function calculateAreaHa(geometry) {
  try {
    return turf.area(turf.feature(geometry)) / 10000;
  } catch (_) {
    return 0;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function showResult(element, message, type = "") {
  if (!element) return;

  element.className = `inline-message ${type}`.trim();
  element.textContent = message;
}

function setLoading(button, loading, loadingText = "Loading...") {
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function getSelectedGeometry() {
  if (selectedField?.geometry) {
    return selectedField.geometry;
  }

  if (currentLayer) {
    return currentLayer.toGeoJSON().geometry;
  }

  return null;
}

function getBboxFromGeometry(geometry) {
  if (!geometry) return null;

  try {
    const bbox = turf.bbox(turf.feature(geometry));

    return {
      west: bbox[0],
      south: bbox[1],
      east: bbox[2],
      north: bbox[3],
    };
  } catch (error) {
    console.error("Could not calculate bbox:", error);
    return null;
  }
}

function getBboxParams() {
  const geometry = getSelectedGeometry();
  const bbox = getBboxFromGeometry(geometry);

  if (!bbox) return null;

  const params = {
    ...bbox,
    geometry: JSON.stringify(geometry),
  };

  // Use the current monitoring/visit date for Sentinel analysis
  if (window.currentMonitoringDate) {
    params.monitoring_date = window.currentMonitoringDate;
  }

  return params;
}

/* =========================================================
   FIELD DATA
   ========================================================= */

async function loadSavedFields() {
  try {
    const response = await fetch("/api/fields", {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Could not load fields (${response.status})`);
    }

    const data = await response.json();

    /*
     * The backend returns a GeoJSON FeatureCollection:
     * {
     *   type: "FeatureCollection",
     *   features: [...]
     * }
     *
     * Convert those features into the simple field objects
     * used by the new sidebar workflow.
     */
    if (Array.isArray(data.features)) {
      savedFieldsData = data.features.map((feature) => ({
        id: feature.id ?? feature.properties?.id,
        name: feature.properties?.name || "Field",
        crop: feature.properties?.crop || "",
        cultivation_date: feature.properties?.cultivation_date || null,
        suggested_cultivation_date:
          feature.properties?.suggested_cultivation_date || null,
        created_at: feature.properties?.created_at || null,
        area_ha: feature.properties?.area_ha || 0,
        geometry: feature.geometry || null,
      }));
    } else if (Array.isArray(data.fields)) {
      savedFieldsData = data.fields;
    } else if (Array.isArray(data)) {
      savedFieldsData = data;
    } else {
      savedFieldsData = [];
    }

    renderSavedFields();
  } catch (error) {
    console.error("Could not load saved fields:", error);

    if (fieldsList) {
      fieldsList.innerHTML = `<div class="empty-state">Could not load saved fields.</div>`;
    }
  }
}

function renderSavedFields() {
  if (!fieldsList) return;

  const query = fieldSearch?.value.trim().toLowerCase() || "";

  const filteredFields = savedFieldsData.filter((field) => {
    const name = String(field.name || "").toLowerCase();
    const crop = String(field.crop || "").toLowerCase();

    return !query || name.includes(query) || crop.includes(query);
  });

  fieldsList.innerHTML = "";

  if (!filteredFields.length) {
    fieldsList.innerHTML = `<div class="empty-state">No agricultural fields found.</div>`;
  }

  filteredFields.forEach((field) => {
    const item = document.createElement("button");

    item.type = "button";
    item.className = "field-list-item";
    item.dataset.fieldId = field.id;

    if (Number(field.id) === Number(selectedFieldId)) {
      item.classList.add("active");
    }

    item.innerHTML = `
      <span class="field-list-main">
        <strong>${escapeHtml(field.name || "Field")}</strong>
        <small>${escapeHtml(field.crop || "No crop selected")}</small>
      </span>
      <span class="field-list-meta">
        ${Number(field.area_ha || 0).toFixed(2)} ha
      </span>
    `;

    item.addEventListener("click", () => {
      const layer = findSavedFieldLayer(field.id);

      if (layer?.feature) {
        selectSavedField(layer.feature, layer.layer);
      }
    });

    fieldsList.appendChild(item);
  });

  renderSavedFieldsOnMap();
}

function findSavedFieldLayer(fieldId) {
  let result = null;

  savedFieldsLayer.eachLayer((layer) => {
    const id = layer.feature?.properties?.id;

    if (Number(id) === Number(fieldId)) {
      result = {
        layer,
        feature: layer.feature,
      };
    }
  });

  return result;
}

function renderSavedFieldsOnMap() {
  savedFieldsLayer.clearLayers();

  const features = savedFieldsData
    .filter((field) => field.geometry)
    .map((field) => ({
      type: "Feature",
      geometry: field.geometry,
      properties: {
        ...field,
        id: field.id,
      },
    }));

  if (features.length) {
    savedFieldsLayer.addData({
      type: "FeatureCollection",
      features,
    });
  }
}

fieldSearch?.addEventListener("input", renderSavedFields);

/* =========================================================
   LAYER MENU
   ========================================================= */

layerMenu?.addEventListener("change", () => {
  const value = layerMenu.value;

  if (value === "osm") {
    if (!map.hasLayer(osm)) {
      osm.addTo(map);
    }
  }
});

/* =========================================================
   OLD FIELD FORM SUPPORT
   ========================================================= */

document.getElementById("toggle-field-form")?.addEventListener("click", () => {
  if (!fieldForm) return;

  fieldForm.classList.toggle("hidden");
});

document.getElementById("cancel-field")?.addEventListener("click", () => {
  if (fieldForm) {
    fieldForm.classList.add("hidden");
  }
});

document.getElementById("field-name")?.addEventListener("input", () => {
  if (workflowInitialized) {
    updateWorkflowSaveButton();
  }
});

document.getElementById("crop")?.addEventListener("change", () => {
  if (workflowInitialized) {
    updateWorkflowSaveButton();
  }
});

/* =========================================================
   WEATHER / SENTINEL / NDVI HELPERS
   ========================================================= */

function formatNumber(value, digits = 1) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return number.toFixed(digits);
}

function formatArea(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "— ha";
  }

  return `${number.toFixed(2)} ha`;
}

function approximateLayerAreaHa(layer) {
  if (!layer) return 0;

  try {
    const geometry = layer.toGeoJSON().geometry;
    return turf.area(turf.feature(geometry)) / 10000;
  } catch (_) {
    return 0;
  }
}

function showError(element, error) {
  if (!element) return;

  element.className = "result-card error";
  element.textContent = error?.message || String(error);
}

/* =========================================================
   WORKFLOW SYNCHRONIZATION
   ========================================================= */

function syncWorkflowWithCurrentSelection() {
  updateNewWorkflowAfterFieldChange();

  const status = document.getElementById("workflow-field-status");

  if (!status) return;

  const layer = getActiveLayer();

  if (layer) {
    const area = approximateLayerAreaHa(layer);

    status.className = "workflow-field-status selected";
    status.textContent = `Field selected${area ? ` · ${area.toFixed(2)} ha` : ""}`;
  } else {
    status.className = "workflow-field-status";
    status.textContent = "No field selected. Draw a field on the map first.";
  }
}

/* =========================================================
   DRAWING STATE SUPPORT
   ========================================================= */

function refreshFieldSelectionAfterDraw() {
  if (!currentLayer) {
    selectedField = null;
    selectedFieldLayer = null;
    selectedFieldId = null;

    enableMonitoringButtons(false);
    enableFieldButtons(false);
  }

  syncWorkflowWithCurrentSelection();
}

/* =========================================================
   SELECTED FIELD UI
   ========================================================= */

function updateSelectionBar(feature) {
  const p = feature?.properties || {};

  const name = p.name || "Field";
  const area = Number(p.area_ha || 0);

  const selectionBar = document.getElementById("selection-bar");
  const selectionName = document.getElementById("selection-name");
  const selectionArea = document.getElementById("selection-area");

  if (selectionName) {
    selectionName.textContent = name;
  }

  if (selectionArea) {
    selectionArea.textContent = area > 0 ? `${area.toFixed(2)} ha` : "— ha";
  }

  if (selectionBar) {
    selectionBar.classList.remove("hidden");
  }
}

/* =========================================================
   FIELD SAVE COMPATIBILITY
   ========================================================= */

async function saveCurrentField(name, crop) {
  const geometry = getFieldGeometry();

  const response = await fetch("/api/fields", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      crop,
      geometry,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Could not save field.");
  }

  return data;
}

/* =========================================================
   MAP RESET
   ========================================================= */

function resetMapSelection() {
  if (currentLayer) {
    drawnItems.removeLayer(currentLayer);
  }

  currentLayer = null;
  selectedField = null;
  selectedFieldLayer = null;
  selectedFieldId = null;

  enableMonitoringButtons(false);
  enableFieldButtons(false);

  clearSelection();
  syncWorkflowWithCurrentSelection();
}

/* =========================================================
   SEARCH / FIELD LIST
   ========================================================= */

function searchFields() {
  renderSavedFields(savedFieldsData);
}

fieldSearch?.addEventListener("keyup", searchFields);

/* =========================================================
   FIELD INSPECTOR
   ========================================================= */

function updateInspectorForField(feature) {
  if (!feature) {
    clearSelection();
    return;
  }

  const p = feature.properties || {};

  const inspectorFieldName = document.getElementById("inspector-field-name");

  const inspectorCrop = document.getElementById("inspector-crop");

  const inspectorArea = document.getElementById("inspector-area");

  if (inspectorFieldName) {
    inspectorFieldName.textContent = p.name || "Field";
  }

  if (inspectorCrop) {
    inspectorCrop.textContent = p.crop || "—";
  }

  if (inspectorArea) {
    inspectorArea.textContent = p.area_ha
      ? `${Number(p.area_ha).toFixed(2)} ha`
      : "—";
  }

  updateSelectionBar(feature);
}

/* =========================================================
   EXISTING FIELD MONITORING
   ========================================================= */

async function monitorSelectedExistingField() {
  if (!selectedField) {
    throw new Error("Please select a field first.");
  }

  const geometry = getFieldGeometry();

  if (!geometry) {
    throw new Error("Selected field has no geometry.");
  }

  const center = getFieldCenter();

  return {
    geometry,
    center,
    field: selectedField,
  };
}

/* =========================================================
   EXISTING FIELD WORKFLOW REFRESH
   ========================================================= */

function refreshExistingWorkflow() {
  const container = document.getElementById("existing-fields-workflow");

  if (!container) return;

  if (!savedFieldsData.length) {
    container.innerHTML = `
      <div class="empty-fields">
        <strong>No saved fields yet.</strong>
        <p>Choose “Cultivate new crops” and draw your first field.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = savedFieldsData
    .map((feature) => {
      const p = feature.properties || {};

      return `
        <button
          type="button"
          class="existing-field-option"
          data-id="${p.id}"
        >
          <strong>${escapeHtml(p.name || "Field")}</strong>
          <span>
            ${escapeHtml(p.crop || "Crop not set")}
            ·
            ${formatArea(p.area_ha)}
          </span>
        </button>
      `;
    })
    .join("");

  container.querySelectorAll(".existing-field-option").forEach((button) => {
    button.addEventListener("click", () => {
      const id = Number(button.dataset.id);

      const feature = savedFieldsData.find(
        (item) => item.properties?.id === id,
      );

      if (!feature) return;

      const layer = findSavedLayer(id);

      selectSavedField(feature, layer);

      const status = document.getElementById("workflow-field-status");

      if (status) {
        status.className = "workflow-field-status selected";

        status.textContent = `Selected ${feature.properties?.name || "field"}`;
      }
    });
  });
}

/* =========================================================
   KEEP WORKFLOW IN SYNC AFTER SAVED FIELD LOAD
   ========================================================= */

const originalLoadSavedFields = loadSavedFields;

loadSavedFields = async function () {
  await originalLoadSavedFields();

  refreshExistingWorkflow();

  if (workflowInitialized) {
    syncWorkflowWithCurrentSelection();
  }
};

/* =========================================================
   DRAW EVENT WORKFLOW HOOK
   ========================================================= */

map.on(L.Draw.Event.CREATED, () => {
  setTimeout(() => {
    updateNewWorkflowAfterFieldChange();
  }, 0);
});

map.on(L.Draw.Event.DELETED, () => {
  setTimeout(() => {
    updateNewWorkflowAfterFieldChange();
  }, 0);
});

/* =========================================================
   DATE STORAGE SUPPORT
   ========================================================= */

function getCultivationDateForField(fieldId) {
  if (!fieldId) return "";

  return localStorage.getItem(`agri_cultivation_date_${fieldId}`) || "";
}

function setCultivationDateForField(fieldId, date) {
  if (!fieldId || !date) return;

  localStorage.setItem(`agri_cultivation_date_${fieldId}`, date);
}

/* =========================================================
   FIELD DATE DISPLAY
   ========================================================= */

function getFieldCultivationDate(feature) {
  const id = feature?.properties?.id;

  if (!id) return "";

  return getCultivationDateForField(id);
}

/* =========================================================
   WORKFLOW FIELD NAME SYNC
   ========================================================= */

function syncWorkflowFieldName() {
  const input = document.getElementById("workflow-field-name");

  if (!input) return;

  if (selectedField?.properties?.name && !input.value.trim()) {
    input.value = selectedField.properties.name;
  }
}

/* =========================================================
   WORKFLOW CROP SYNC
   ========================================================= */

function getWorkflowSelectedCrop() {
  return (
    document.querySelector("#crop-list .crop-option.selected")?.dataset.crop ||
    ""
  );
}

function clearWorkflowCropSelection() {
  document.querySelectorAll("#crop-list .crop-option").forEach((item) => {
    item.classList.remove("selected");
  });
}

/* =========================================================
   PERFECT CROP PLACEHOLDER
   ========================================================= */

function showPerfectCropPlaceholder() {
  const message = document.getElementById("perfect-crop-message");

  if (!message) return;

  message.classList.remove("hidden");

  message.innerHTML = `
    <strong>Crop suitability analysis</strong>
    <p>
      The system will use the selected field location,
      weather information and satellite data to determine
      suitable crops.
    </p>
  `;
}

/* =========================================================
   WORKFLOW RESET
   ========================================================= */

function resetCultivationWorkflow() {
  const date = document.getElementById("cultivation-date");

  const name = document.getElementById("workflow-field-name");

  const cropListArea = document.getElementById("crop-list-area");

  const perfectMessage = document.getElementById("perfect-crop-message");

  const save = document.getElementById("workflow-save-field");

  if (date) {
    date.value = new Date().toISOString().slice(0, 10);
  }

  if (name) {
    name.value = "";
  }

  clearWorkflowCropSelection();

  cropListArea?.classList.add("hidden");
  perfectMessage?.classList.add("hidden");

  if (perfectMessage) {
    perfectMessage.textContent = "";
  }

  if (save) {
    save.disabled = true;
    save.textContent = "Save Selected Field";
  }

  updateNewWorkflowAfterFieldChange();
}

/* =========================================================
   WORKFLOW NAVIGATION SUPPORT
   ========================================================= */

document.addEventListener("click", (event) => {
  const target = event.target;

  if (!(target instanceof HTMLElement)) return;

  if (target.matches(".workflow-main-button")) {
    setTimeout(() => {
      syncWorkflowFieldName();
      updateNewWorkflowAfterFieldChange();
    }, 0);
  }
});

/* =========================================================
   STARTUP
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  enableFieldButtons(false);
  enableMonitoringButtons(false);

  loadSavedFields();

  restoreSession();

  setTimeout(() => {
    if (workflowInitialized) {
      syncWorkflowWithCurrentSelection();
    }
  }, 500);
}); /* =========================================================
   NDVI OVERLAY
   ========================================================= */

ndviButton?.addEventListener("click", async () => {
  sentinelResult.className = "result-card";
  sentinelResult.textContent = "Creating Sentinel-2 NDVI image...";

  try {
    const params = getBboxParams();

    const response = await fetch(`/api/sentinel/ndvi?${params}`);

    if (!response.ok) {
      let message = "NDVI request failed.";

      try {
        const data = await response.json();
        message = data.error || message;
      } catch (_) {}

      throw new Error(message);
    }

    const blob = await response.blob();
    const imageUrl = URL.createObjectURL(blob);
    const b = getActiveLayer().getBounds();

    if (ndviOverlay) {
      map.removeLayer(ndviOverlay);

      if (ndviOverlay._agriObjectUrl) {
        URL.revokeObjectURL(ndviOverlay._agriObjectUrl);
      }
    }

    ndviOverlay = L.imageOverlay(
      imageUrl,
      [
        [b.getSouth(), b.getWest()],
        [b.getNorth(), b.getEast()],
      ],
      {
        opacity: 0.78,
        interactive: false,
      },
    ).addTo(map);

    ndviOverlay._agriObjectUrl = imageUrl;

    sentinelResult.innerHTML =
      "<strong>NDVI layer loaded.</strong><br>" +
      `Least-cloudy Sentinel-2 L2A imagery around the monitoring date (${window.currentMonitoringDate || "selected date"}).`;

    const activeLayerName = document.getElementById("active-layer-name");

    if (activeLayerName) {
      activeLayerName.textContent = "NDVI";
    }

    const topStatus = document.getElementById("top-status-text");

    if (topStatus) {
      topStatus.textContent = "NDVI monitoring layer is visible";
    }
  } catch (error) {
    showError(sentinelResult, error);
  }
});

/* =========================================================
   HELPERS
   ========================================================= */

function approximateLayerAreaHa(layer) {
  try {
    const latlngs = layer.getLatLngs()[0];

    const areaM2 = L.GeometryUtil?.geodesicArea
      ? L.GeometryUtil.geodesicArea(latlngs)
      : 0;

    return areaM2 ? Number((areaM2 / 10000).toFixed(2)) : 0;
  } catch (_) {
    return 0;
  }
}

function formatArea(value) {
  const number = Number(value);

  return Number.isFinite(number) ? `${number.toFixed(2)} ha` : "—";
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }

  return Number(value).toFixed(1);
}

function formatDate(value) {
  if (!value) return "—";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) {
    return value;
  }

  return d.toLocaleString();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/* =========================================================
   OLD UI CONTROLS
   ========================================================= */

fieldSearch?.addEventListener("input", () =>
  renderSavedFields(savedFieldsData),
);

document
  .getElementById("toggle-field-form")
  ?.addEventListener("click", () => fieldForm?.classList.toggle("hidden"));

document
  .getElementById("close-field-form")
  ?.addEventListener("click", () => fieldForm?.classList.add("hidden"));

document
  .getElementById("layer-menu-button")
  ?.addEventListener("click", () => layerMenu?.classList.toggle("hidden"));

document.querySelectorAll(".layer-option").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll(".layer-option")
      .forEach((b) => b.classList.remove("active"));

    button.classList.add("active");

    const layer = button.dataset.layer;

    const activeLayerName = document.getElementById("active-layer-name");

    if (activeLayerName) {
      activeLayerName.textContent =
        layer === "osm"
          ? "OpenStreetMap"
          : layer === "ndvi"
            ? "Vegetation"
            : layer === "weather"
              ? "Weather"
              : "Field boundary";
    }
  });
});

document.getElementById("menu-ndvi")?.addEventListener("click", () => {
  layerMenu?.classList.add("hidden");

  if (ndviButton && !ndviButton.disabled) {
    ndviButton.click();
  }
});

document.addEventListener("click", (event) => {
  if (
    !event.target.closest("#layer-menu") &&
    !event.target.closest("#layer-menu-button")
  ) {
    layerMenu?.classList.add("hidden");
  }
});

document.getElementById("zoom-selected")?.addEventListener("click", () => {
  const layer = getActiveLayer();

  if (layer) {
    map.fitBounds(layer.getBounds().pad(0.35));
  }
});

document.getElementById("refresh-selected")?.addEventListener("click", () => {
  if (weatherButton && !weatherButton.disabled) {
    weatherButton.click();
  }

  if (sentinelButton && !sentinelButton.disabled) {
    sentinelButton.click();
  }
});

document
  .getElementById("clear-selection")
  ?.addEventListener("click", clearSelection);

/* =========================================================
   NEW CROP CULTIVATION WORKFLOW
   ========================================================= */

function setupCropWorkflow() {
  const sidebar = document.querySelector(".fields-sidebar");

  if (!sidebar) {
    return;
  }

  /* Do not create the workflow more than once */
  if (document.getElementById("new-crop-workflow")) {
    return;
  }
  /* Hide all old sidebar content */

  const oldSeasonCard = sidebar.querySelector(".season-card");
  const oldFieldForm = document.getElementById("field-form");
  const oldSearch = sidebar.querySelector(".field-search");
  const oldFieldsList = document.getElementById("fields-list");
  const oldSidebarFooter = sidebar.querySelector(".sidebar-footer");
  const oldPlusButton = document.getElementById("toggle-field-form");

  if (oldSeasonCard) {
    oldSeasonCard.style.display = "none";
  }

  if (oldFieldForm) {
    oldFieldForm.style.display = "none";
  }

  if (oldSearch) {
    oldSearch.style.display = "none";
  }

  if (oldFieldsList) {
    oldFieldsList.style.display = "none";
  }

  if (oldSidebarFooter) {
    oldSidebarFooter.style.display = "none";
  }

  if (oldPlusButton) {
    oldPlusButton.style.display = "none";
  }

  if (oldPlusButton) {
    oldPlusButton.style.display = "none";
  }

  /* Change dashboard heading */
  const heading = sidebar.querySelector(".sidebar-header h1");
  const eyebrow = sidebar.querySelector(".sidebar-header .eyebrow");

  if (eyebrow) {
    eyebrow.textContent = "WELCOME";
  }

  if (eyebrow) {
    eyebrow.textContent = "WELCOME";
  }

  /* Create new workflow */
  const workflow = document.createElement("div");

  workflow.id = "new-crop-workflow";

  workflow.innerHTML = `
    <!-- MAIN SIDEBAR SCREEN -->
    <div id="crop-main-screen">

      <button
        id="saved-fields-button"
        class="saved-fields-button"
        type="button"
      >
        MY SAVED FIELDS
      </button>

      <div class="crop-main-options">

        <button
          id="cultivate-new-crops"
          class="crop-main-button"
          type="button"
        >
          Cultivate new crops
        </button>

        <button
          id="monitor-existing-field"
          class="crop-main-button secondary"
          type="button"
        >
          Monitor your existing field
        </button>

      </div>

    </div>

    <!-- SAVED FIELDS SCREEN -->
    <div
      id="saved-fields-screen"
      class="saved-fields-screen hidden"
    >

      <button
        id="saved-fields-back"
        class="saved-fields-back"
        type="button"
      >
        ← Back
      </button>

      <div class="saved-fields-title">
        MY SAVED FIELDS
      </div>

      <div class="saved-fields-search">
        <span>🔍</span>

        <input
          id="saved-fields-search-input"
          type="search"
          placeholder="Search field"
          autocomplete="off"
        />
      </div>

      <div
        id="saved-fields-list"
        class="saved-fields-list"
      ></div>

    </div>

    <div
      id="cultivation-form"
      class="cultivation-form hidden"
    >

      <div class="workflow-title">
        Cultivate New Crops
      </div>

      <div class="workflow-row">

        <label for="cultivation-date">
          SELECT CULTIVATION DATE
        </label>

        <input
          id="cultivation-date"
          type="date"
        />

      </div>

      <div class="workflow-row">

        <label for="workflow-field-name">
          FIELD NAME
        </label>

        <input
          id="workflow-field-name"
          type="text"
          placeholder="Enter field name"
        />

      </div>

      <div class="workflow-row">

        

        <p class="crop-question">
          Do you want to see the perfect crop
          for your selected field?
        </p>

        <div class="crop-choice-buttons">

          <button
            id="perfect-crop-button"
            type="button"
            class="crop-choice-button"
          >
            Yes, show me suitable crops
          </button>

          <button
            id="own-crop-button"
            type="button"
            class="crop-choice-button secondary"
          >
            Let me select
          </button>

        </div>

      </div>

      <div
        id="crop-list-area"
        class="crop-list-area hidden"
      >

        <p class="crop-list-title">
          Select your crop
        </p>

        <div id="crop-list"></div>

      </div>

      <div
        id="perfect-crop-message"
        class="perfect-crop-message hidden"
      ></div>

      <div
        id="workflow-field-status"
        class="workflow-field-status"
      >
        Please draw or select a field on the map.
      </div>

      <button
        id="workflow-save-field"
        class="workflow-save-button"
        type="button"
        disabled
      >
        Save Selected Field
      </button>

    </div>

    <div
      id="existing-field-workflow"
      class="existing-field-workflow hidden"
    >

      <div class="workflow-title">
        Monitor Your Existing Field
      </div>

      <p>
        Select one of your saved fields on the map
        to continue monitoring.
      </p>

    </div>
  `;

  sidebar.appendChild(workflow);

  /* =========================================================
     USER NAME
     ========================================================= */

  /* =========================================================
     BUTTONS
     ========================================================= */

  const cultivateButton = document.getElementById("cultivate-new-crops");

  const monitorButton = document.getElementById("monitor-existing-field");

  const savedFieldsButton = document.getElementById("saved-fields-button");

  const savedFieldsScreen = document.getElementById("saved-fields-screen");

  const savedFieldsBack = document.getElementById("saved-fields-back");

  const savedFieldsList = document.getElementById("saved-fields-list");

  const savedFieldsSearchInput = document.getElementById(
    "saved-fields-search-input",
  );

  const cropMainScreen = document.getElementById("crop-main-screen");

  const mainOptions = document.querySelector(".crop-main-options");

  const cultivationForm = document.getElementById("cultivation-form");

  const existingFieldWorkflow = document.getElementById(
    "existing-field-workflow",
  );
  function askVisitDate(defaultDate) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");

      overlay.style.cssText = `
      position:fixed;
      inset:0;
      background:rgba(0,0,0,0.35);
      display:flex;
      align-items:center;
      justify-content:center;
      z-index:99999;
    `;

      overlay.innerHTML = `
      <div style="
        background:white;
        width:360px;
        padding:24px;
        border-radius:14px;
        box-shadow:0 10px 35px rgba(0,0,0,0.25);
        font-family:Arial,sans-serif;
      ">
        <div style="
          font-size:20px;
          font-weight:800;
          margin-bottom:8px;
        ">
          When are you visiting this field?
        </div>

        <div style="
          font-size:13px;
          color:#666;
          margin-bottom:16px;
        ">
          Select the actual date of your field visit.
        </div>

        <input
          id="field-visit-date"
          type="date"
          value="${defaultDate || ""}"
          style="
            width:100%;
            box-sizing:border-box;
            padding:12px;
            border:1px solid #ccc;
            border-radius:8px;
            font-size:16px;
            margin-bottom:18px;
          "
        />

        <div style="
          display:flex;
          gap:10px;
        ">
          <button
            id="cancel-field-visit"
            type="button"
            style="
              flex:1;
              padding:11px;
              border:1px solid #ccc;
              border-radius:8px;
              background:white;
              cursor:pointer;
            "
          >
            Cancel
          </button>

          <button
            id="confirm-field-visit"
            type="button"
            style="
              flex:1;
              padding:11px;
              border:none;
              border-radius:8px;
              background:#19a75a;
              color:white;
              font-weight:800;
              cursor:pointer;
            "
          >
            Continue
          </button>
        </div>
      </div>
    `;

      document.body.appendChild(overlay);

      const dateInput = overlay.querySelector("#field-visit-date");
      const cancelButton = overlay.querySelector("#cancel-field-visit");
      const confirmButton = overlay.querySelector("#confirm-field-visit");

      cancelButton.addEventListener("click", () => {
        overlay.remove();
        resolve(null);
      });

      confirmButton.addEventListener("click", () => {
        if (!dateInput.value) {
          alert("Please select a visit date.");
          return;
        }

        const selectedDate = dateInput.value;

        overlay.remove();
        resolve(selectedDate);
      });
    });
  }
  async function getFieldVisitStatus(fieldId) {
    const response = await fetch(`/api/fields/${fieldId}/visit-status`, {
      cache: "no-store",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || "Could not determine the field visit status.",
      );
    }

    return data;
  }
  function renderMonitorSavedFields() {
    if (!existingFieldWorkflow) return;

    existingFieldWorkflow.innerHTML = `
    <div class="workflow-title">
      Monitor Your Existing Field
    </div>

    <p>
      Select a saved field to analyze its current condition.
    </p>

    <div class="monitor-saved-fields-list"></div>
  `;

    const list = existingFieldWorkflow.querySelector(
      ".monitor-saved-fields-list",
    );

    if (!list) return;

    if (!savedFieldsData.length) {
      list.innerHTML = `
      <div class="monitor-empty">
        No saved fields yet.
      </div>
    `;
      return;
    }

    savedFieldsData.forEach((field) => {
      const item = document.createElement("div");
      item.className = "monitor-saved-field";

      item.innerHTML = `
      <div class="monitor-field-info">
        <strong>${escapeHtml(field.name || "Field")}</strong>

        <span>
          ${escapeHtml(field.crop || "Crop not set")}
          ·
          ${Number(field.area_ha || 0).toFixed(2)} ha
        </span>
      </div>

      <button
        type="button"
        class="monitor-analysis-button"
      >
        Analysis
      </button>
    `;

      const analysisButton = item.querySelector(".monitor-analysis-button");

      analysisButton?.addEventListener("click", async (event) => {
        event.stopPropagation();

        list.querySelectorAll(".monitor-saved-field").forEach((fieldItem) => {
          fieldItem.classList.remove("active");
        });

        const layer = findSavedFieldLayer(field.id);

        if (!layer?.feature) {
          alert("Could not find this field on the map.");
          return;
        }

        selectSavedField(layer.feature, layer.layer);
        item.classList.add("active");

        list.querySelectorAll(".monitor-analysis-button").forEach((button) => {
          button.textContent = "Analysis";
          button.disabled = false;
        });

        const visitDate = await askVisitDate(
          field.suggested_cultivation_date || field.cultivation_date,
        );

        if (!visitDate) {
          return;
        }
        window.currentMonitoringDate = visitDate;

        try {
          const statusResponse = await fetch(
            `/api/fields/${field.id}/visit-status`,
            {
              cache: "no-store",
            },
          );

          const visitStatus = await statusResponse.json();

          if (!statusResponse.ok) {
            throw new Error(
              visitStatus.error || "Could not determine field visit status.",
            );
          }

          const cultivationDate = visitStatus.cultivation_date;

          if (cultivationDate && visitDate < cultivationDate) {
            alert(
              `The cultivation date is ${cultivationDate}.\n\n` +
                `Please select a date on or after the cultivation date.`,
            );

            analysisButton.disabled = false;
            analysisButton.textContent = "Analysis";

            return;
          }

          analysisButton.disabled = true;
          analysisButton.textContent = "Analysing...";
          const response = await fetch(`/api/fields/${field.id}/analysis`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              analysis_date: visitDate,
            }),
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.error || "Field analysis failed.");
          }

          if (Number(data.visit_number) === 1) {
            layer.layer?.setStyle?.({
              color: "#7a5a32",
              weight: 4,
              fillColor: "#b98b55",
              fillOpacity: 0.55,
            });
          }

          const temperature = data.weather?.temperature_c;
          const humidity = data.weather?.humidity_percent;

          const popupContent = document.createElement("div");
          const scheduledVisitDate = visitStatus.next_visit_date;

          const visitIsBeforeScheduledDate =
            scheduledVisitDate && visitDate < scheduledVisitDate;

          const conditionButtonsHtml = visitIsBeforeScheduledDate
            ? `
    <div style="
      margin-top:12px;
    ">
      <button
        id="current-condition-${field.id}"
        type="button"
        style="
          width:100%;
          padding:10px;
          border:none;
          border-radius:8px;
          background:#19a75a;
          color:white;
          font-weight:800;
          cursor:pointer;
        "
      >
        CURRENT CONDITION
      </button>
    </div>
  `
            : `
    <div style="
      display:flex;
      gap:8px;
      margin-top:12px;
    ">
      <button
        id="current-condition-${field.id}"
        type="button"
        style="
          flex:1;
          padding:10px;
          border:none;
          border-radius:8px;
          background:#19a75a;
          color:white;
          font-weight:800;
          cursor:pointer;
        "
      >
        CURRENT CONDITION
      </button>

      <button
        id="previous-condition-${field.id}"
        type="button"
        style="
          flex:1;
          padding:10px;
          border:1px solid #999;
          border-radius:8px;
          background:#f4f1eb;
          color:#333;
          font-weight:800;
          cursor:pointer;
        "
      >
        PREVIOUS CONDITION
      </button>
    </div>
  `;
          popupContent.style.cssText = `
      width: 330px;
      font-family: Arial, sans-serif;
      padding: 4px;
    `;

          popupContent.innerHTML = `
      <div style="
        font-size:18px;
        font-weight:800;
        margin-bottom:14px;
        color:#18221b;
        border-bottom:1px solid #ddd;
        padding-bottom:10px;
      ">
        Your Land Cultivation Summary
      </div>

      <div style="
        font-size:13px;
        line-height:1.6;
        color:#303730;
      ">
        <div>
          <strong>Field:</strong>
          ${escapeHtml(data.field?.name || field.name || "Field")}
        </div>

        <div>
          <strong>Crop:</strong>
          ${escapeHtml(data.field?.crop || "—")}
        </div>

        <div>
          <strong>Area:</strong>
          ${Number(data.field?.area_ha || 0).toFixed(2)} ha
        </div>

        <div>
          <strong>Temperature:</strong>
          ${
            temperature != null
              ? Number(temperature).toFixed(1) + " °C"
              : "Not available"
          }
        </div>

        <div>
          <strong>Humidity:</strong>
          ${
            humidity != null
              ? Number(humidity).toFixed(1) + " %"
              : "Not available"
          }
        </div>

        <div>
          <strong>Visit count:</strong>
          ${data.visit_number}
        </div>

        <div>
          <strong>Cultivation date:</strong>
          ${data.field?.cultivation_date || "—"}
        </div>

        <div>
          <strong>Analysis date:</strong>
          ${data.analysis_date || "—"}
        </div>

        <div>
          <strong>Next visit:</strong>
          ${data.next_visit_date || "—"}
        </div>
      </div>

      <button
        id="download-analysis-report-${field.id}"
        type="button"
        style="
          width:100%;
          margin-top:16px;
          padding:11px 14px;
          border:none;
          border-radius:8px;
          background:#19a75a;
          color:white;
          font-size:14px;
          font-weight:800;
          cursor:pointer;
        "
      >
        DOWNLOAD LAND SUMMARY
      </button>

            ${conditionButtonsHtml}
`;
          if (layer.layer?.bindPopup) {
            layer.layer
              .bindPopup(popupContent, {
                maxWidth: 380,
                minWidth: 330,
                closeButton: true,
              })
              .openPopup();
          }
          // -------------------------------------------------
          // CURRENT CONDITION
          // -------------------------------------------------

          setTimeout(() => {
            const currentButton = popupContent.querySelector(
              `#current-condition-${field.id}`,
            );

            const previousButton = popupContent.querySelector(
              `#previous-condition-${field.id}`,
            );

            currentButton?.addEventListener("click", async () => {
              currentButton.disabled = true;
              // Before the 10th day:
              // current condition is still the initial mud state.
              if (visitIsBeforeScheduledDate) {
                layer.layer?.setStyle?.({
                  color: "#7a5a32",
                  weight: 4,
                  fillColor: "#b98b55",
                  fillOpacity: 0.55,
                });

                currentButton.textContent = "CURRENT CONDITION ✓";
                currentButton.disabled = false;

                return;
              }

              currentButton.textContent = "Loading Sentinel...";
              //currentButton.textContent = "Loading Sentinel...";

              try {
                const params = getBboxParams();

                if (!params) {
                  throw new Error(
                    "Could not determine the selected field geometry.",
                  );
                }

                const query = new URLSearchParams(params);

                const response = await fetch(
                  `/api/sentinel/ndvi?${query.toString()}`,
                );

                if (!response.ok) {
                  let message = "Sentinel-2 request failed.";

                  try {
                    const errorData = await response.json();
                    message = errorData.error || message;
                  } catch (_) {}

                  throw new Error(message);
                }

                const blob = await response.blob();
                const imageUrl = URL.createObjectURL(blob);

                const bounds = layer.layer.getBounds();

                // -------------------------------------------------
                // REMOVE OLD CROP ICONS
                // -------------------------------------------------

                if (window.cropConditionMarkers) {
                  window.cropConditionMarkers.forEach((marker) => {
                    map.removeLayer(marker);
                  });

                  window.cropConditionMarkers = [];
                } else {
                  window.cropConditionMarkers = [];
                }

                // -------------------------------------------------
                // READ SENTINEL IMAGE
                // -------------------------------------------------

                const image = new Image();

                image.onload = () => {
                  const canvas = document.createElement("canvas");

                  canvas.width = image.width;
                  canvas.height = image.height;

                  const ctx = canvas.getContext("2d");
                  ctx.drawImage(image, 0, 0);

                  const pixels = ctx.getImageData(
                    0,
                    0,
                    canvas.width,
                    canvas.height,
                  ).data;

                  // -------------------------------------------------
                  // CREATE CROP ICON
                  // -------------------------------------------------

                  function createCropIcon(color) {
                    return L.divIcon({
                      className: "crop-condition-icon",
                      html: `
        <svg
          width="28"
          height="28"
          viewBox="0 0 28 28"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M14 25 C14 18 14 13 14 7"
            stroke="${color}"
            stroke-width="3"
            stroke-linecap="round"
            fill="none"
          />

          <path
            d="M14 14 C8 13 5 10 5 6 C10 6 14 8 14 14Z"
            fill="${color}"
          />

          <path
            d="M14 18 C20 17 23 14 23 10 C18 10 14 12 14 18Z"
            fill="${color}"
          />
        </svg>
      `,
                      iconSize: [28, 28],
                      iconAnchor: [14, 14],
                    });
                  }

                  // -------------------------------------------------
                  // NDVI CONDITION COLORS
                  // -------------------------------------------------

                  function getConditionFromPixel(r, g, b, a) {
                    // Outside the field / no valid Sentinel pixel
                    if (a < 20) {
                      return null;
                    }

                    /*
      Existing Sentinel classification:

      NDVI < 0.0  = dark blue
      NDVI < 0.2  = brown
      NDVI < 0.4  = yellow
      NDVI < 0.6  = light green
      NDVI >= 0.6  = dark green

      We simplify these into 3 crop conditions.
    */

                    // RED = very low vegetation / bare / stressed
                    if ((b > r && b > g) || (r > 150 && g > 100 && g < 180)) {
                      return {
                        name: "red",
                        color: "#e53935",
                      };
                    }

                    // YELLOW = moderate / needs attention
                    if (r > 180 && g > 150 && b < 120) {
                      return {
                        name: "yellow",
                        color: "#f2c230",
                      };
                    }

                    // GREEN = healthy vegetation
                    if (g > r && g > b) {
                      return {
                        name: "green",
                        color: "#20a957",
                      };
                    }

                    return null;
                  }

                  // -------------------------------------------------
                  // PLACE CROP ICONS
                  // -------------------------------------------------

                  const rows = 10;
                  const cols = 10;

                  const greenPoints = [];
                  const yellowPoints = [];
                  const redPoints = [];

                  for (let row = 0; row < rows; row++) {
                    for (let col = 0; col < cols; col++) {
                      const x = Math.floor(((col + 0.5) / cols) * canvas.width);

                      const y = Math.floor(
                        ((row + 0.5) / rows) * canvas.height,
                      );

                      const index = (y * canvas.width + x) * 4;

                      const r = pixels[index];
                      const g = pixels[index + 1];
                      const b = pixels[index + 2];
                      const a = pixels[index + 3];

                      const condition = getConditionFromPixel(r, g, b, a);

                      if (!condition) continue;

                      const lat =
                        bounds.getNorth() -
                        (y / canvas.height) *
                          (bounds.getNorth() - bounds.getSouth());

                      const lng =
                        bounds.getWest() +
                        (x / canvas.width) *
                          (bounds.getEast() - bounds.getWest());

                      const point = [lat, lng];

                      if (condition.name === "green") {
                        greenPoints.push(point);
                      }

                      if (condition.name === "yellow") {
                        yellowPoints.push(point);
                      }

                      if (condition.name === "red") {
                        redPoints.push(point);
                      }
                    }
                  }

                  // -------------------------------------------------
                  // ADD ICONS TO MAP
                  // -------------------------------------------------

                  function addCropMarkers(points, color) {
                    points.forEach((point) => {
                      const marker = L.marker(point, {
                        icon: createCropIcon(color),
                        interactive: false,
                      }).addTo(map);

                      window.cropConditionMarkers.push(marker);
                    });
                  }

                  addCropMarkers(greenPoints, "#20a957");

                  addCropMarkers(yellowPoints, "#f2c230");

                  addCropMarkers(redPoints, "#e53935");

                  // -------------------------------------------------
                  // CREATE MAP LEGEND
                  // -------------------------------------------------

                  let legend = document.getElementById("crop-condition-legend");

                  if (!legend) {
                    legend = document.createElement("div");

                    legend.id = "crop-condition-legend";

                    legend.className = "crop-condition-legend";

                    document
                      .querySelector(".map-workspace")
                      ?.appendChild(legend);
                  }

                  legend.innerHTML = `
    <div class="crop-condition-legend-title">
      Crops Condition
    </div>

    <div class="crop-condition-row">
      <span
        class="crop-condition-icon-small"
        style="color:#20a957;"
      >🌱</span>

      <div>
        <strong>Green — Good</strong>
        <small>
          Vegetation looks healthy. No special care needed.
        </small>
      </div>
    </div>

    <div class="crop-condition-row">
      <span
        class="crop-condition-icon-small"
        style="color:#f2c230;"
      >🌱</span>

      <div>
        <strong>Yellow — Needs attention</strong>
        <small>
          Vegetation is moderate or weaker. Check the field.
        </small>
      </div>
    </div>

    <div class="crop-condition-row">
      <span
        class="crop-condition-icon-small"
        style="color:#e53935;"
      >🌱</span>

      <div>
        <strong>Red — Needs inspection</strong>
        <small>
          Very low vegetation or possible crop stress.
        </small>
      </div>
    </div>
  `;
                  // -------------------------------------------------
                  // COMPARISON REPORT BUTTON
                  // -------------------------------------------------

                  let reportButton = document.getElementById(
                    "crop-comparison-report-button",
                  );

                  if (!reportButton) {
                    reportButton = document.createElement("button");

                    reportButton.id = "crop-comparison-report-button";

                    reportButton.type = "button";

                    reportButton.className = "crop-comparison-report-button";

                    reportButton.textContent =
                      "DOWNLOAD CROP CONDITION COMPARISON";

                    document
                      .querySelector(".map-workspace")
                      ?.appendChild(reportButton);
                  }

                  reportButton.onclick = async () => {
                    reportButton.disabled = true;

                    reportButton.textContent = "PREPARING REPORT...";

                    try {
                      const response = await fetch(
                        `/api/fields/${field.id}/analysis/report`,
                      );

                      if (!response.ok) {
                        const errorData = await response
                          .json()
                          .catch(() => ({}));

                        throw new Error(
                          errorData.error ||
                            "Could not create the comparison report.",
                        );
                      }

                      const blob = await response.blob();

                      const url = window.URL.createObjectURL(blob);

                      const link = document.createElement("a");

                      link.href = url;

                      link.download = `field_${field.id}_crop_condition_comparison.docx`;

                      document.body.appendChild(link);

                      link.click();

                      link.remove();

                      setTimeout(() => {
                        window.URL.revokeObjectURL(url);
                      }, 10000);

                      reportButton.textContent = "REPORT DOWNLOADED ✓";
                    } catch (error) {
                      console.error("Comparison report error:", error);

                      reportButton.disabled = false;

                      reportButton.textContent = "DOWNLOAD COMPARISON REPORT";

                      alert(
                        error.message ||
                          "Could not download the comparison report.",
                      );
                    }
                  };
                  legend.style.display = "block";

                  URL.revokeObjectURL(imageUrl);

                  currentButton.textContent = "CURRENT CONDITION ✓";
                };

                image.src = imageUrl;

                currentButton.textContent = "CURRENT CONDITION ✓";
              } catch (error) {
                console.error("Current condition error:", error);

                currentButton.disabled = false;
                currentButton.textContent = "CURRENT CONDITION";

                alert(error.message || "Could not load Sentinel-2 condition.");
              }
            });

            // -------------------------------------------------
            // PREVIOUS CONDITION
            // -------------------------------------------------

            previousButton?.addEventListener("click", () => {
              layer.layer?.setStyle?.({
                color: "#7a5a32",
                weight: 4,
                fillColor: "#b98b55",
                fillOpacity: 0.55,
              });

              if (ndviOverlay) {
                map.removeLayer(ndviOverlay);

                if (ndviOverlay._agriObjectUrl) {
                  URL.revokeObjectURL(ndviOverlay._agriObjectUrl);
                }

                ndviOverlay = null;
              }
            });
          }, 100);
          setTimeout(() => {
            const downloadButton = document.getElementById(
              `download-analysis-report-${field.id}`,
            );

            downloadButton?.addEventListener("click", async () => {
              downloadButton.disabled = true;
              downloadButton.textContent = "Preparing PDF...";

              try {
                const docxResponse = await fetch(
                  `/api/fields/${field.id}/analysis/report?type=land-summary`,
                );

                if (!docxResponse.ok) {
                  throw new Error("Could not create the PDF report.");
                }

                const blob = await docxResponse.blob();
                const url = window.URL.createObjectURL(blob);

                const link = document.createElement("a");
                link.href = url;
                link.download = `field_${field.id}_visit_${data.visit_number}_land_summary.docx`;

                document.body.appendChild(link);
                link.click();
                link.remove();

                /*
                 * Give the browser enough time to finish the download
                 * before releasing the Blob URL.
                 */
                setTimeout(() => {
                  window.URL.revokeObjectURL(url);
                }, 10000);
                downloadButton.textContent = "LAND SUMMARY DOWNLOADED ✓";
              } catch (error) {
                console.error("PDF download error:", error);

                downloadButton.disabled = false;
                downloadButton.textContent = "DOWNLOAD LAND SUMMARY";

                alert(error.message || "Could not download the PDF.");
              }
            });
          }, 100);

          analysisButton.disabled = false;
          analysisButton.textContent = "✓ Analysis";
        } catch (error) {
          console.error("Field analysis error:", error);

          analysisButton.disabled = false;
          analysisButton.textContent = "Analysis";

          alert(error.message || "Could not analyse this field.");
        }
      });

      list.appendChild(item);
    });
  }
  function renderSavedFieldsScreen() {
    if (!savedFieldsList) return;

    const query = savedFieldsSearchInput?.value.trim().toLowerCase() || "";

    const filteredFields = savedFieldsData.filter((field) => {
      const name = String(field.name || "").toLowerCase();
      const crop = String(field.crop || "").toLowerCase();

      return !query || name.includes(query) || crop.includes(query);
    });

    savedFieldsList.innerHTML = "";

    if (!filteredFields.length) {
      savedFieldsList.innerHTML = `
        <div class="saved-fields-empty">
          ${
            savedFieldsData.length
              ? "No matching field found."
              : "No saved fields yet."
          }
        </div>
      `;
      return;
    }

    filteredFields.forEach((field) => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "saved-field-item";

      button.innerHTML = `
  <strong>
    ${escapeHtml(field.name || "Field")}
  </strong>

  <span class="saved-field-details">
    ${escapeHtml(field.crop || "Crop not set")}
    ·
    ${Number(field.area_ha || 0).toFixed(2)} ha
  </span>

  <span class="saved-field-actions">
    <button type="button" class="saved-field-view">
      View
    </button>

    <button type="button" class="saved-field-delete">
      Delete
    </button>
  </span>
`;

      /* VIEW */
      const viewButton = button.querySelector(".saved-field-view");

      viewButton?.addEventListener("click", (event) => {
        event.stopPropagation();

        /*
         * Remove active state from all saved fields.
         */
        savedFieldsList
          ?.querySelectorAll(".saved-field-item")
          .forEach((item) => item.classList.remove("active"));

        const layer = findSavedFieldLayer(field.id);

        if (layer?.feature) {
          selectSavedField(layer.feature, layer.layer);
        }

        /*
         * Mark this field as the only selected field.
         */
        button.classList.add("active");

        /*
         * Hide the main cultivation/monitor buttons
         * while viewing the selected field.
         */
        cropMainScreen?.classList.add("hidden");
      });

      /* DELETE */
      const deleteButton = button.querySelector(".saved-field-delete");

      deleteButton?.addEventListener("click", async (event) => {
        event.stopPropagation();

        const confirmed = window.confirm(
          `Delete "${field.name || "this field"}"?`,
        );

        if (!confirmed) {
          return;
        }

        deleteButton.disabled = true;
        deleteButton.textContent = "Deleting...";

        try {
          const response = await fetch(`/api/fields/${field.id}`, {
            method: "DELETE",
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.error || "Could not delete field.");
          }

          /*
           * If the deleted field was selected,
           * clear the current selection.
           */
          if (Number(selectedFieldId) === Number(field.id)) {
            selectedField = null;
            selectedFieldLayer = null;
            selectedFieldId = null;

            savedFieldsLayer.setStyle({
              color: "#25c468",
              weight: 2.5,
              fillColor: "#1a9b4c",
              fillOpacity: 0.12,
            });
          }

          /*
           * Reload fields from the database.
           */
          await loadSavedFields();

          renderSavedFieldsScreen();
        } catch (error) {
          console.error(error);

          deleteButton.disabled = false;
          deleteButton.textContent = "Delete";

          alert(error.message || "Could not delete field.");
        }
      });

      savedFieldsList.appendChild(button);
    });
  }
  savedFieldsButton?.addEventListener("click", () => {
    cropMainScreen?.classList.add("hidden");
    savedFieldsScreen?.classList.remove("hidden");

    sidebar.querySelector(".sidebar-header")?.classList.add("hidden");

    renderSavedFieldsScreen();
  });

  savedFieldsBack?.addEventListener("click", () => {
    savedFieldsScreen?.classList.add("hidden");
    cropMainScreen?.classList.remove("hidden");

    /*
     * Show the main action buttons again.
     */
    mainOptions?.classList.remove("hidden");

    sidebar.querySelector(".sidebar-header")?.classList.remove("hidden");

    resetCultivationWorkflow();

    cultivationForm?.classList.add("hidden");
    existingFieldWorkflow?.classList.add("hidden");

    cultivateButton?.classList.remove("active");
    monitorButton?.classList.remove("active");

    /*
     * Clear the active state from saved-field buttons.
     */
    savedFieldsList
      ?.querySelectorAll(".saved-field-item")
      .forEach((item) => item.classList.remove("active"));
  });

  savedFieldsSearchInput?.addEventListener("input", () => {
    renderSavedFieldsScreen();
  });
  /* Cultivate new crops */

  cultivateButton?.addEventListener("click", () => {
    mainOptions?.classList.add("hidden");

    cultivationForm?.classList.remove("hidden");

    existingFieldWorkflow?.classList.add("hidden");

    cultivateButton.classList.add("active");

    monitorButton?.classList.remove("active");
  });

  /* Monitor existing field */

  monitorButton?.addEventListener("click", async () => {
    mainOptions?.classList.add("hidden");

    cultivationForm?.classList.add("hidden");

    existingFieldWorkflow?.classList.remove("hidden");

    monitorButton.classList.add("active");

    cultivateButton?.classList.remove("active");

    /*
     * Make sure the latest saved fields are loaded
     * before displaying the monitor list.
     */
    await loadSavedFields();

    renderMonitorSavedFields();
  });

  /* =========================================================
     CULTIVATION INPUTS
     ========================================================= */

  const cultivationDate = document.getElementById("cultivation-date");

  const fieldName = document.getElementById("workflow-field-name");

  const perfectCropButton = document.getElementById("perfect-crop-button");

  const ownCropButton = document.getElementById("own-crop-button");

  const cropListArea = document.getElementById("crop-list-area");

  const cropList = document.getElementById("crop-list");

  const perfectCropMessage = document.getElementById("perfect-crop-message");

  const fieldStatus = document.getElementById("workflow-field-status");

  const saveWorkflowButton = document.getElementById("workflow-save-field");

  /* =========================================================
     CROPS
     ========================================================= */

  const crops = [
    "Wheat",
    "Barley",
    "Maize",
    "Rapeseed",
    "Potato",
    "Sugar beet",
    "Rye",
    "Oats",
    "Field peas",
    "Grass / forage",
  ];

  let selectedCrop = "";
  let suggestedCultivationDate = "";
  let manualCropSelection = false;

  /* =========================================================
     SELECT CROP BY OWN
     ========================================================= */

  ownCropButton?.addEventListener("click", () => {
    manualCropSelection = true;

    perfectCropMessage?.classList.add("hidden");

    if (!cropList) return;

    cropListArea?.classList.remove("hidden");

    cropList.innerHTML = "";

    crops.forEach((crop) => {
      const button = document.createElement("button");

      button.type = "button";

      button.className = "crop-option";

      button.textContent = crop;
      button.addEventListener("click", () => {
        selectedCrop = crop;
        suggestedCultivationDate = cultivationDate?.value || "";

        document.querySelectorAll("#crop-list .crop-option").forEach((item) => {
          item.classList.remove("selected");

          const originalCrop = item.dataset.crop;
          if (originalCrop) {
            item.textContent = originalCrop;
          }
        });

        button.classList.add("selected");
        button.dataset.crop = crop;
        button.textContent = `✓ ${crop}`;

        updateNewWorkflowAfterFieldChange();
      });

      cropList.appendChild(button);
    });

    ownCropButton.classList.add("active");

    perfectCropButton?.classList.remove("active");

    updateNewWorkflowAfterFieldChange();
  });

  /* =========================================================
     PERFECT CROP
     ========================================================= */
  perfectCropButton?.addEventListener("click", async () => {
    manualCropSelection = false;
    const activeLayer = getActiveLayer();

    if (!activeLayer) {
      alert("Please draw or select a field on the map first.");
      return;
    }

    const selectedDate = cultivationDate?.value || "";

    if (!selectedDate) {
      alert("Please select a cultivation date first.");
      return;
    }

    cropListArea?.classList.remove("hidden");
    perfectCropMessage?.classList.remove("hidden");

    if (perfectCropMessage) {
      perfectCropMessage.innerHTML =
        "<p>Calculating suitable crops from DWD climate data...</p>";
    }

    if (cropList) {
      cropList.innerHTML = "<p>Loading 12-month crop suitability...</p>";
    }

    perfectCropButton.classList.add("active");
    ownCropButton?.classList.remove("active");

    try {
      const response = await fetch("/api/crop-suitability", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          field_id: selectedField?.id || null,
          field_name: selectedField?.name || "New field",
          geometry: selectedField?.geometry || activeLayer.toGeoJSON().geometry,
          cultivation_date: selectedDate,
          manual_crop_selection: false,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not calculate crop suitability.");
      }

      window.cropSuitabilityData = data;
      suggestedCultivationDate =
        data.suggested_cultivation_date || selectedDate;

      renderCropSuitabilityResults(data);
    } catch (error) {
      console.error("Crop suitability error:", error);

      if (perfectCropMessage) {
        perfectCropMessage.innerHTML = `<p>Could not calculate crop suitability: ${escapeHtml(
          error.message,
        )}</p>`;
      }

      if (cropList) {
        cropList.innerHTML = "";
      }
    }
  });
  function renderCropSuitabilityResults(data) {
    if (!cropList) {
      return;
    }

    cropList.innerHTML = "";

    const months = data.months || [];

    if (!months.length) {
      cropList.innerHTML = "<p>No suitability data available.</p>";
      return;
    }

    // 75% or higher = suitable crop
    const SUITABLE_THRESHOLD = 75;

    /*
     * Find the first month with at least one suitable crop.
     * If earlier months have no suitable crops, remember
     * those months so we can explain the gap to the user.
     */
    let selectedMonths = [];
    let skippedMonths = [];

    for (let i = 0; i < months.length; i++) {
      const month = months[i];

      const suitable = (month?.crops || []).filter(
        (crop) => Number(crop.percentage) >= SUITABLE_THRESHOLD,
      );

      if (suitable.length) {
        selectedMonths = [month];

        if (months[i + 1]) {
          selectedMonths.push(months[i + 1]);
        }

        break;
      }

      skippedMonths.push(month);
    }

    /*
     * If no suitable crop exists anywhere in the
     * available period, show the available months.
     */
    if (!selectedMonths.length) {
      selectedMonths = months.slice(0, 2);
    }

    /*
     * If we skipped one or more months before finding
     * a suitable month, explain this to the user.
     */
    if (skippedMonths.length && selectedMonths.length) {
      const skippedMonthNames = skippedMonths
        .map((month) => month.month_name)
        .join(", ");

      const firstSuitableMonth = selectedMonths[0].month_name;

      const layer = getActiveLayer();

      if (layer) {
        const center = layer.getBounds().getCenter();

        L.popup({
          className: "crop-gap-popup",
          closeButton: true,
          autoClose: true,
          closeOnClick: true,
          maxWidth: 360,
        })
          .setLatLng(center)
          .setContent(
            `
        <div class="crop-gap-popup-content">

          <div class="crop-gap-popup-title">
            Crop suitability update
          </div>

          <div class="crop-gap-popup-text">
            No suitable crop options were identified for
            this field during
            <strong>${escapeHtml(skippedMonthNames)}</strong>.
          </div>

          <div class="crop-gap-popup-highlight">
            Suitable crop conditions were identified from
            <strong>${escapeHtml(firstSuitableMonth)}</strong>.
            We are therefore showing the recommended crops
            for the next suitable cultivation period.
          </div>

        </div>
      `,
          )
          .openOn(map);
      }
    }

    selectedMonths.forEach((month) => {
      const monthSection = document.createElement("div");

      monthSection.className = "crop-month-section";

      const monthTitle = document.createElement("div");

      monthTitle.className = "crop-month-title";

      monthTitle.textContent = month.month_name;

      monthSection.appendChild(monthTitle);

      if (!month.data_available) {
        const unavailable = document.createElement("div");

        unavailable.className = "crop-data-unavailable";

        unavailable.textContent = "Weather data unavailable for this month.";

        monthSection.appendChild(unavailable);

        cropList.appendChild(monthSection);

        return;
      }

      const weather = document.createElement("div");

      weather.className = "crop-month-weather";

      weather.textContent =
        `Temperature: ${Number(month.temperature_c).toFixed(1)} °C | ` +
        `Rain: ${Number(month.rain_mm).toFixed(1)} mm | ` +
        `Wind: ${Number(month.wind_ms).toFixed(1)} m/s`;

      monthSection.appendChild(weather);

      const suitableCrops = (month.crops || []).filter(
        (crop) => Number(crop.percentage) >= SUITABLE_THRESHOLD,
      );

      if (!suitableCrops.length) {
        const noCrop = document.createElement("div");

        noCrop.className = "crop-data-unavailable";

        noCrop.textContent = "No highly suitable crops for this month.";

        monthSection.appendChild(noCrop);

        cropList.appendChild(monthSection);

        return;
      }

      suitableCrops.forEach((crop) => {
        const button = document.createElement("button");

        button.type = "button";

        button.className = "crop-result-option";

        button.dataset.crop = crop.crop;

        const name = document.createElement("span");

        name.className = "crop-result-name";

        name.textContent = crop.crop;

        const bar = document.createElement("span");

        bar.className = "crop-result-bar";

        const fill = document.createElement("span");

        fill.className = "crop-result-fill";

        fill.style.width = `${Math.min(100, Number(crop.percentage))}%`;

        bar.appendChild(fill);

        const percentage = document.createElement("span");

        percentage.className = "crop-result-percentage";

        percentage.textContent = `${crop.percentage}%`;

        button.appendChild(name);

        button.appendChild(bar);

        button.appendChild(percentage);

        button.addEventListener("click", () => {
          document.querySelectorAll(".crop-result-option").forEach((item) => {
            item.classList.remove("selected");
          });

          button.classList.add("selected");

          selectedCrop = crop.crop;

          // Show crop information on the map
          showCropSuitabilityPopup(month, crop);

          // IMPORTANT:
          // update the real Save-button function
          updateNewWorkflowAfterFieldChange();
        });

        monthSection.appendChild(button);
      });

      cropList.appendChild(monthSection);
    });

    if (perfectCropMessage) {
      perfectCropMessage.innerHTML = `
      <p>
        Showing the current 2-month crop suitability window.
        Crops with suitability of 75% or higher are shown.
      </p>
    `;
    }
  }
  function showCropSuitabilityPopup(month, crop) {
    const layer = getActiveLayer();

    if (!layer) {
      return;
    }

    const requirements = crop.requirements || {};

    const temp = requirements.temperature || {};
    const rain = requirements.rain || {};
    const wind = requirements.wind || {};
    const humidity = requirements.humidity || {};

    const center = layer.getBounds().getCenter();

    L.popup({
      className: "crop-suitability-popup",
      closeButton: true,
      autoClose: true,
      closeOnClick: true,
      maxWidth: 360,
    })
      .setLatLng(center)
      .setContent(
        `
      <div class="crop-popup-content">

        <div class="crop-popup-title">
          ${escapeHtml(crop.crop)}
        </div>

        <div class="crop-popup-score">
          Suitability:
          <strong>${crop.percentage}%</strong>
        </div>

        <div class="crop-popup-month">
          ${escapeHtml(month.month_name)}
        </div>

        <hr>

        <div class="crop-popup-heading">
          Field conditions
        </div>

        <div>
          Temperature:
          ${Number(month.temperature_c).toFixed(1)} °C
        </div>

        <div>
          Rain:
          ${Number(month.rain_mm).toFixed(1)} mm
        </div>

        <div>
          Wind:
          ${Number(month.wind_ms).toFixed(1)} m/s
        </div>

        <div>
          Humidity:
          ${Number(month.humidity_percent).toFixed(1)}%
        </div>

        <hr>

        <div class="crop-popup-heading">
          Suitable conditions
        </div>

        <div>
          Temperature:
          ${escapeHtml(String(temp.min ?? "—"))} –
          ${escapeHtml(String(temp.max ?? "—"))} °C
        </div>

        <div>
          Rain:
          ${escapeHtml(String(rain.min ?? "—"))} –
          ${escapeHtml(String(rain.max ?? "—"))} mm
        </div>

        <div>
          Wind:
          ${escapeHtml(String(wind.min ?? "—"))} –
          ${escapeHtml(String(wind.max ?? "—"))} m/s
        </div>

        <div>
          Humidity:
          ${escapeHtml(String(humidity.min ?? "—"))} –
          ${escapeHtml(String(humidity.max ?? "—"))}%
        </div>

        <div class="crop-popup-selected">
          ✓ This crop is now selected.
        </div>

      </div>
    `,
      )
      .openOn(map);
  }
  /* =========================================================
     SAVE BUTTON
     ========================================================= */

  function updateNewWorkflowAfterFieldChange() {
    if (!saveWorkflowButton) return;

    const dateSelected = cultivationDate?.value.trim() !== "";

    const nameSelected = fieldName?.value.trim() !== "";

    const fieldSelected = Boolean(
      selectedField || selectedFieldLayer || currentLayer,
    );

    const cropSelected = selectedCrop !== "";

    saveWorkflowButton.disabled = !(
      dateSelected &&
      nameSelected &&
      fieldSelected &&
      cropSelected
    );

    if (!fieldStatus) return;

    if (!fieldSelected) {
      fieldStatus.textContent = "Please draw or select a field on the map.";
    } else if (!dateSelected) {
      fieldStatus.textContent = "Please select the cultivation date.";
    } else if (!nameSelected) {
      fieldStatus.textContent = "Please enter a field name.";
    } else if (!cropSelected) {
      fieldStatus.textContent = "Please select a crop.";
    } else {
      fieldStatus.textContent =
        "Everything is ready. You can save the selected field.";
    }
  }

  /* Make this function available to the rest of app.js */
  window.updateNewWorkflowAfterFieldChange = updateNewWorkflowAfterFieldChange;

  /* =========================================================
     INPUT CHANGES
     ========================================================= */

  cultivationDate?.addEventListener(
    "change",
    updateNewWorkflowAfterFieldChange,
  );

  fieldName?.addEventListener("input", updateNewWorkflowAfterFieldChange);

  /* =========================================================
     SAVE FIELD
     ========================================================= */

  saveWorkflowButton?.addEventListener("click", async () => {
    if (saveWorkflowButton.disabled) {
      return;
    }

    const geometry =
      typeof getFieldGeometry === "function"
        ? getFieldGeometry()
        : selectedField?.geometry || currentLayer?.toGeoJSON().geometry;

    if (!geometry) {
      fieldStatus.textContent = "Please draw or select a field first.";

      return;
    }

    saveWorkflowButton.disabled = true;

    saveWorkflowButton.textContent = "Saving...";

    try {
      const response = await fetch("/api/fields", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          name: fieldName.value.trim(),
          crop: selectedCrop,
          cultivation_date: cultivationDate.value,
          suggested_cultivation_date: manualCropSelection
            ? cultivationDate.value
            : window.cropSuitabilityData?.suggested_cultivation_date ||
              cultivationDate.value,
          geometry: geometry,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not save field.");
      }

      /* Store cultivation date */
      if (data.id && cultivationDate.value) {
        localStorage.setItem(
          `agri_cultivation_date_${data.id}`,
          cultivationDate.value,
        );
      }

      fieldStatus.textContent = "Field saved successfully.";

      /*
       * Saving is finished.
       * Return to the main WELCOME screen and prepare
       * the cultivation workflow for a completely new field.
       */
      resetCultivationWorkflow();

      mainOptions?.classList.remove("hidden");
      cultivationForm?.classList.add("hidden");
      existingFieldWorkflow?.classList.add("hidden");

      cultivateButton?.classList.remove("active");
      monitorButton?.classList.remove("active");

      cropMainScreen?.classList.remove("hidden");
      savedFieldsScreen?.classList.add("hidden");

      sidebar.querySelector(".sidebar-header")?.classList.remove("hidden");

      /*
       * Reload saved fields after the UI has returned
       * to the main screen.
       */
      if (typeof loadSavedFields === "function") {
        await loadSavedFields();
      }
    } catch (error) {
      console.error(error);

      fieldStatus.textContent = error.message || "Could not save field.";

      saveWorkflowButton.disabled = false;

      saveWorkflowButton.textContent = "Save Selected Field";
    }
  });

  /* Initial state */

  updateNewWorkflowAfterFieldChange();
}

/* =========================================================
   BUTTON DESIGN
   ========================================================= */

/* =========================================================
   SUPPORT FUNCTIONS FOR NEW WORKFLOW
   ========================================================= */

function getFieldGeometry() {
  if (selectedField?.geometry) {
    return selectedField.geometry;
  }

  if (currentLayer) {
    return currentLayer.toGeoJSON().geometry;
  }

  if (selectedFieldLayer) {
    try {
      return selectedFieldLayer.toGeoJSON().geometry;
    } catch (_) {}
  }

  return null;
}

function getActiveLayer() {
  if (currentLayer) {
    return currentLayer;
  }

  if (selectedFieldLayer) {
    return selectedFieldLayer;
  }

  return null;
}

function enableMonitoringButtons(enabled) {
  const buttons = [weatherButton, sentinelButton, ndviButton];

  buttons.forEach((button) => {
    if (button) {
      button.disabled = !enabled;
    }
  });
}

function clearSelection() {
  if (ndviOverlay) {
    map.removeLayer(ndviOverlay);

    if (ndviOverlay._agriObjectUrl) {
      URL.revokeObjectURL(ndviOverlay._agriObjectUrl);
    }

    ndviOverlay = null;
  }

  selectedField = null;
  selectedFieldLayer = null;
  selectedFieldId = null;

  if (currentLayer) {
    drawnItems.removeLayer(currentLayer);
    currentLayer = null;
  }
}

function findSavedLayer(fieldId) {
  let result = null;

  savedFieldsLayer.eachLayer((layer) => {
    const id = layer.feature?.properties?.id;

    if (Number(id) === Number(fieldId)) {
      result = layer;
    }
  });

  return result;
}
/* =========================================================
   KEEP NEW WORKFLOW IN SYNC AFTER FIELD CHANGES
   ========================================================= */

/* =========================================================
   INITIAL LOAD
   ========================================================= */

loadSavedFields();

setupCropWorkflow();

restoreSession(); /* =========================================================
   FINAL NDVI DISPLAY / MAP CONTROLS
   ========================================================= */

function displayNDVIOverlay(imageUrl, bounds) {
  if (!imageUrl || !bounds) return;

  if (ndviOverlay) {
    map.removeLayer(ndviOverlay);

    if (ndviOverlay._agriObjectUrl) {
      URL.revokeObjectURL(ndviOverlay._agriObjectUrl);
    }
  }

  ndviOverlay = L.imageOverlay(
    imageUrl,
    [
      [bounds.getSouth(), bounds.getWest()],
      [bounds.getNorth(), bounds.getEast()],
    ],
    {
      opacity: 0.78,
      interactive: false,
    },
  ).addTo(map);

  ndviOverlay._agriObjectUrl = imageUrl;

  const activeLayerName = document.getElementById("active-layer-name");

  if (activeLayerName) {
    activeLayerName.textContent = "NDVI";
  }

  const topStatus = document.getElementById("top-status-text");

  if (topStatus) {
    topStatus.textContent = "NDVI monitoring layer is visible";
  }
}

/* =========================================================
   MAP LAYER MENU
   ========================================================= */

document.getElementById("layer-menu-button")?.addEventListener("click", () => {
  layerMenu?.classList.toggle("hidden");
});

document.querySelectorAll(".layer-option").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".layer-option").forEach((item) => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    const layer = button.dataset.layer;

    const activeLayerName = document.getElementById("active-layer-name");

    if (activeLayerName) {
      if (layer === "osm") {
        activeLayerName.textContent = "OpenStreetMap";
      } else if (layer === "ndvi") {
        activeLayerName.textContent = "Vegetation";
      } else if (layer === "weather") {
        activeLayerName.textContent = "Weather";
      } else {
        activeLayerName.textContent = "Field boundary";
      }
    }

    layerMenu?.classList.add("hidden");
  });
});

/* =========================================================
   NDVI MENU BUTTON
   ========================================================= */

document.getElementById("menu-ndvi")?.addEventListener("click", () => {
  layerMenu?.classList.add("hidden");

  if (ndviButton && !ndviButton.disabled) {
    ndviButton.click();
  }
});

/* =========================================================
   CLOSE LAYER MENU WHEN CLICKING OUTSIDE
   ========================================================= */

document.addEventListener("click", (event) => {
  if (
    !event.target.closest("#layer-menu") &&
    !event.target.closest("#layer-menu-button")
  ) {
    layerMenu?.classList.add("hidden");
  }
});

/* =========================================================
   ZOOM TO SELECTED FIELD
   ========================================================= */

document.getElementById("zoom-selected")?.addEventListener("click", () => {
  const layer = getActiveLayer();

  if (!layer) {
    return;
  }

  map.fitBounds(layer.getBounds().pad(0.35));
});

/* =========================================================
   REFRESH SELECTED FIELD DATA
   ========================================================= */

document.getElementById("refresh-selected")?.addEventListener("click", () => {
  if (weatherButton && !weatherButton.disabled) {
    weatherButton.click();
  }

  if (sentinelButton && !sentinelButton.disabled) {
    sentinelButton.click();
  }
});

/* =========================================================
   CLEAR SELECTED FIELD
   ========================================================= */

document.getElementById("clear-selection")?.addEventListener("click", () => {
  clearSelection();

  const workflowStatus = document.getElementById("workflow-field-status");

  if (workflowStatus) {
    workflowStatus.className = "workflow-field-status";

    workflowStatus.textContent =
      "No field selected. Draw a field on the map first.";
  }

  const workflowSave = document.getElementById("workflow-save-field");

  if (workflowSave) {
    workflowSave.disabled = true;
  }
});

/* =========================================================
   INITIAL LOAD
   ========================================================= */

loadSavedFields();

setupCropWorkflow();

restoreSession();
