import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

const GEOAPIFY_KEY = "f0bc4e2bac674186899264bbc0b50fa9";

const firebaseConfig = {
  apiKey: "AIzaSyDH1I3TaELY2JY6Mfki4pgEvKA1V8ES2_s",
  authDomain: "trackingapp-70264.firebaseapp.com",
  projectId: "trackingapp-70264",
  storageBucket: "trackingapp-70264.firebasestorage.app",
  messagingSenderId: "109932520213",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let users = [];
let unsubscribeUsers = null;
let selectedView = "overview";
let liveTimer = null;
let routeLine = null;
let animatedRouteLine = null;
let currentMarker = null;
let routePointsLayer = null;
let healthcareLayer = null;
let pinnedPlacesLayer = null;
let animationTimer = null;
let animationPoints = [];
let animationIndex = 0;
let animationPaused = false;
let mapExpanded = false;
let map = null;
let clientRows = [];
let reportRows = [];
let dailyVisitRows = [];
let clientAnalysisRows = [];

const ALGER_CIRCONSCRIPTIONS = [
  ["Zéralda", "alger_ouest", [
    ["46", "Zéralda"],
    ["45", "Staouéli"],
    ["49", "Souidania"],
    ["47", "Mahelma"],
    ["48", "Rahmania"]
  ]],

  ["Chéraga", "alger_ouest", [
    ["50", "Chéraga"],
    ["51", "Ouled Fayet"],
    ["44", "Aïn Benian"],
    ["23", "Dely Ibrahim"],
    ["24", "Hammamet"]
  ]],

  ["Draria", "alger_ouest", [
    ["54", "Douéra"],
    ["56", "Khraissia"],
    ["53", "Draria"],
    ["55", "Baba Hassen"],
    ["52", "El Achour"]
  ]],

  ["Birtouta", "alger_ouest", [
    ["34", "Birtouta"],
    ["36", "Ouled Chebel"],
    ["35", "Tessala El Merdja"]
  ]],

  ["Bir Mourad Raïs", "alger_centre", [
    ["09", "Bir Mourad Raïs"],
    ["12", "Birkhadem"],
    ["26", "Djasr Kasentina"],
    ["57", "Saoula"],
    ["28", "Hydra"]
  ]],

  ["Bouzaréah", "alger_centre", [
    ["11", "Bouzaréah"],
    ["32", "Béni Messous"],
    ["22", "Ben Aknoun"],
    ["10", "El Biar"]
  ]],

  ["Bab El Oued", "alger_centre", [
    ["05", "Bab El Oued"],
    ["08", "Oued Koriche"],
    ["06", "Bologhine"],
    ["25", "Raïs Hamidou"],
    ["07", "Casbah"]
  ]],

  ["Hussein Dey", "alger_est", [
    ["04", "Belouizdad"],
    ["17", "Hussein Dey"],
    ["18", "Kouba"],
    ["31", "El Magharia"]
  ]],

  ["Sidi M'Hamed", "alger_centre", [
    ["02", "Sidi M'Hamed"],
    ["03", "El Madania"],
    ["01", "Alger-Centre"],
    ["27", "El Mouradia"]
  ]],

  ["El Harrach", "alger_est", [
    ["19", "Bourouba"],
    ["16", "Bachdjerrah"],
    ["15", "Oued Smar"],
    ["13", "El Harrach"],
    ["29", "Mohammadia"]
  ]],

  ["Baraki", "alger_est", [
    ["14", "Baraki"],
    ["33", "Les Eucalyptus"],
    ["37", "Sidi Moussa"]
  ]],

  ["Dar El Beïda", "alger_est", [
    ["39", "Bordj El Bahri"],
    ["20", "Dar El Beïda"],
    ["21", "Bab Ezzouar"],
    ["30", "Bordj El Kiffan"]
  ]],

  ["Rouiba", "alger_est", [
    ["42", "Rouiba"],
    ["43", "Reghaïa"],
    ["41", "H'raoua"],
    ["38", "Aïn Taya"],
    ["40", "El Marsa"]
  ]]
];

const ALGER_COMMUNES = ALGER_CIRCONSCRIPTIONS.flatMap(
  ([circonscription, defaultZone, communes]) =>
    communes.map(([code, commune]) => ({
      code,
      wilaya: "Alger",
      circonscription,
      commune,
      defaultZone
    }))
);

if (ALGER_COMMUNES.length !== 57) {
  throw new Error("Erreur : la liste doit contenir 57 communes.");
}
// Configuration des zones commerciales
const ZONING_ZONES = {
  alger_est: "Zone 1",
  alger_ouest: "Zone 2",
  alger_centre: "Zone 3",
  zone_4: "Zone 4",
  zone_5: "Zone 5"
};
const ZONING_WILAYAS = [
  { code: "16", nom: "Alger" },
  { code: "44", nom: "Aïn Defla" },
  { code: "35", nom: "Boumerdès" },
  { code: "09", nom: "Blida" },
  { code: "42", nom: "Tipaza" }
];

let selectedZoningWilaya = null;

// Document de configuration dans Firebase
const ZONING_CONFIG_REF = [
  "tracking_latest",
  "_zoning_alger_config"
];

// Données du module
let zoningCommunes = [];
let zoningAllCommunes = [];
let zoningAllWilayas = [];
let zoningReportRows = [];
let zoningLoading = false;

// =====================================================
// ZONING — CHARGEMENT ET AFFICHAGE DES COMMUNES
// =====================================================

async function loadZoningCommunes() {

  const response = await fetch(
    "./algeria-communes-58-wilayas.json"
  );

  if (!response.ok) {
    throw new Error("Impossible de charger les communes");
  }

  const toutesCommunes = await response.json();

  // Référentiel national complet : 58 wilayas
  zoningAllCommunes = toutesCommunes.map(c => ({
    code: `${String(c.wilaya_code).padStart(2, "0")}-${String(c.id).padStart(2, "0")}`,
    wilaya: c.wilaya_name_ascii || c.wilaya_name || "",
    wilayaCode: String(c.wilaya_code).padStart(2, "0"),
    commune: c.commune_name_ascii || c.commune_name || "",
    communeArabic: c.commune_name || "",
    circonscription: c.daira_name_ascii || c.daira_name || ""
  }));

  // Liste de toutes les wilayas
  zoningAllWilayas = [
    ...new Map(
      toutesCommunes.map(c => {
        const code = String(c.wilaya_code).padStart(2, "0");

        return [
          code,
          {
            code,
            nom: c.wilaya_name_ascii || c.wilaya_name || "",
            nomAr: c.wilaya_name || ""
          }
        ];
      })
    ).values()
  ];

  // IMPORTANT : conserver la configuration actuelle du zoning
  const wilayasAutorisees = ZONING_WILAYAS.map(
    w => w.code
  );

  const nouvellesCommunes = toutesCommunes
    .filter(c =>
      wilayasAutorisees.includes(c.wilaya_code) &&
      c.wilaya_code !== "16"
    )
    .map(c => ({
      code: `${c.wilaya_code}-${String(c.id).padStart(2, "0")}`,
      wilaya: ZONING_WILAYAS.find(
        w => w.code === c.wilaya_code
      ).nom,
      wilayaCode: c.wilaya_code,
      circonscription: c.daira_name_ascii,
      commune: c.commune_name_ascii,
      defaultZone: "",
      zoneId: ""
    }));

  // Conserver les 57 communes d'Alger et leurs anciens codes
  const communesAlger = ALGER_COMMUNES.map(c => ({
    ...c,
    wilayaCode: "16"
  }));

  const configRef = doc(db, ...ZONING_CONFIG_REF);
  const snapshot = await getDoc(configRef);

  const savedZones = snapshot.exists()
    ? snapshot.data().communes || {}
    : {};

  // Le zoning commercial reste strictement identique
  zoningCommunes = [
    ...communesAlger,
    ...nouvellesCommunes
  ].map(c => ({
    ...c,
    zoneId: ZONING_ZONES[savedZones[c.code]]
      ? savedZones[c.code]
      : c.defaultZone
  }));
}

// =====================================================
// AFFICHAGE DU TABLEAU DES COMMUNES
// =====================================================

function renderZoningWilayaButtons() {

  const container =
    document.getElementById("zoning-wilayas");

  if (!container) return;

  container.innerHTML = ZONING_WILAYAS.map(w => `
    <button
      type="button"
      class="primary-button"
      data-wilaya-code="${w.code}"
      style="
        padding:8px 14px;
        opacity:${selectedZoningWilaya === w.code ? 1 : 0.65};
      "
    >
      ${w.nom}
    </button>
  `).join("");

  container.querySelectorAll("button").forEach(button => {

    button.addEventListener("click", () => {

      const code = button.dataset.wilayaCode;

      selectedZoningWilaya =
        selectedZoningWilaya === code ? null : code;

      renderZoningWilayaButtons();
      renderZoningCommunesTable();
    });

  });
}

function renderZoningCommunesTable() {
  if (!els.zoningCommunesTable) return;

  const communesAffichees = selectedZoningWilaya
    ? zoningCommunes.filter(
        item => item.wilayaCode === selectedZoningWilaya
      )
    : [];

  els.zoningCommunesTable.innerHTML = communesAffichees.map((item) => `
    <tr>
      <td>${escapeHtml(item.code)}</td>
      <td>${escapeHtml(item.wilaya)}</td>
      <td>${escapeHtml(item.circonscription)}</td>
      <td><strong>${escapeHtml(item.commune)}</strong></td>
      <td>
        <select
          data-commune-code="${escapeHtml(item.code)}"
          class="zoning-zone-select"
        >
          <option value="" ${!item.zoneId ? "selected" : ""}>
            Non affectée
          </option>

          ${Object.entries(ZONING_ZONES).map(([id, label]) => `
            <option
              value="${id}"
              ${item.zoneId === id ? "selected" : ""}
            >
              ${label}
            </option>
          `).join("")}
        </select>
      </td>
    </tr>
  `).join("");
}

document
  .getElementById("zoning-communes-table")
  ?.addEventListener("change", (event) => {

    const select = event.target.closest(
      "select[data-commune-code]"
    );

    if (!select) return;

    const commune = zoningCommunes.find(
      c => c.code === select.dataset.communeCode
    );

    if (commune) {
      commune.zoneId = select.value;
    }

  });


// =====================================================
// STATISTIQUES DES TROIS ZONES
// =====================================================

function renderZoningZoneStats() {

  const counts = {
    alger_est: 0,
    alger_ouest: 0,
    alger_centre: 0,
    zone_4: 0,
    zone_5: 0
  };

  // Comptage des communes
  zoningCommunes.forEach((commune) => {
    if (counts[commune.zoneId] !== undefined) {
      counts[commune.zoneId]++;
    }
  });

  // Affichage du nombre de communes
  els.zoningEstCommunesCount.textContent = counts.alger_est;
  els.zoningOuestCommunesCount.textContent = counts.alger_ouest;
  els.zoningCentreCommunesCount.textContent = counts.alger_centre;
  els.zoningZone4CommunesCount.textContent = counts.zone_4;
  els.zoningZone5CommunesCount.textContent = counts.zone_5;

  const userCounts = {
    alger_est: 0,
    alger_ouest: 0,
    alger_centre: 0,
    zone_4: 0,
    zone_5: 0
  };

  // Comptage des utilisateurs
  users.forEach((user) => {
    const zone = user.commercialZone || user.zoneId;

    if (userCounts[zone] !== undefined) {
      userCounts[zone]++;
    }
  });

  // Affichage du nombre d'utilisateurs
  els.zoningEstUsersCount.textContent =
    `${userCounts.alger_est} utilisateur(s)`;

  els.zoningOuestUsersCount.textContent =
    `${userCounts.alger_ouest} utilisateur(s)`;

  els.zoningCentreUsersCount.textContent =
    `${userCounts.alger_centre} utilisateur(s)`;

  els.zoningZone4UsersCount.textContent =
    `${userCounts.zone_4} utilisateur(s)`;

  els.zoningZone5UsersCount.textContent =
    `${userCounts.zone_5} utilisateur(s)`;
}



// ==========================================
// AFFICHAGE DES UTILISATEURS PAR ZONE
// ==========================================

function renderZoningUsersTable() {
  if (!els.zoningUsersTable) return;

  if (!users.length) {
    els.zoningUsersTable.innerHTML = `
      <tr>
        <td colspan="3">Aucun utilisateur disponible.</td>
      </tr>
    `;
    return;
  }

  els.zoningUsersTable.innerHTML = users.map((user) => {
    const username = user.username ?? user.id;
    const fullName =
      `${user.Firstname ?? ""} ${user.Lastname ?? ""}`.trim();

    const currentZone = user.commercialZone || user.zoneId || "";

    return `
      <tr>
        <td>${escapeHtml(fullName || username)}</td>
        <td>${escapeHtml(username)}</td>
        <td>
          <select
            data-zoning-username="${escapeHtml(username)}"
            aria-label="Zone de ${escapeHtml(username)}"
          >
            <option value="" ${!currentZone ? "selected" : ""}>
              Non affecté
            </option>

            ${Object.entries(ZONING_ZONES).map(([id, label]) => `
              <option
                value="${id}"
                ${currentZone === id ? "selected" : ""}
              >
                ${label}
              </option>
            `).join("")}
          </select>
        </td>
      </tr>
    `;
  }).join("");
}


// ==========================================
// ENREGISTREMENT DES UTILISATEURS
// ==========================================

async function saveZoningUsers() {
  const selects = [
    ...els.zoningUsersTable.querySelectorAll(
      "select[data-zoning-username]"
    )
  ];

  if (!selects.length) {
    showToast("Aucun utilisateur à enregistrer.");
    return;
  }

  try {
    await Promise.all(selects.map((select) => {
      const username = select.dataset.zoningUsername;
      const zoneId = select.value || null;

      if (zoneId && !ZONING_ZONES[zoneId]) {
        throw new Error("Zone commerciale invalide.");
      }

      return setDoc(
        doc(db, "users", username),
        {
          commercialZone: zoneId,
          commercialZoneUpdatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }));

    users = users.map((user) => {
      const username = user.username ?? user.id;

      const select = selects.find(
        (item) => item.dataset.zoningUsername === username
      );

      if (!select) return user;

      return {
        ...user,
        commercialZone: select.value || null
      };
    });

    renderZoningUsersTable();
    renderZoningZoneStats();

    showToast("Affectations des utilisateurs enregistrées.");

    els.zoningStatus.textContent =
      "Les affectations des utilisateurs ont été enregistrées.";

  } catch (error) {
    console.error("Erreur affectation utilisateurs :", error);

    showToast("Erreur Firebase : " + error.message);

    els.zoningStatus.textContent =
      "Erreur d'enregistrement : " + error.message;
  }
}


// =====================================================
// ENREGISTREMENT DES AFFECTATIONS DANS FIREBASE
// =====================================================



async function saveZoningCommunes() {

  const expectedCommunesCount =
    ALGER_COMMUNES.length +
    zoningAllCommunes.filter(commune =>
      commune.wilayaCode !== "16" &&
      ZONING_WILAYAS.some(
        wilaya => wilaya.code === commune.wilayaCode
      )
    ).length;

  if (zoningCommunes.length !== expectedCommunesCount) {
    showToast("Erreur : liste des communes incomplète.");
    return;
  }

  const assignments = {};

  zoningCommunes.forEach(commune => {
    if (commune.zoneId && ZONING_ZONES[commune.zoneId]) {
      assignments[commune.code] = commune.zoneId;
    }
  });

  try {

    await setDoc(
      doc(db, ...ZONING_CONFIG_REF),
      {
        communes: assignments,
        updatedAt: serverTimestamp()
      },
      { mergeFields: ["communes", "updatedAt"] }
    );

    renderZoningZoneStats();

    els.zoningStatus.textContent =
      "Les affectations des 5 wilayas ont été enregistrées.";

    showToast("Zoning enregistré avec succès.");

  } catch (error) {

    console.error("Erreur sauvegarde Zoning :", error);

    showToast("Erreur Firebase : " + error.message);
  }
}


// =====================================================
// ZONING — LECTURE ET ANALYSE DES RAPPORTS COMMERCIAUX
// =====================================================

function normalizeZoningText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]/g, "");
}

const ZONING_COMMUNE_ALIASES = {
  guedeconstantine: "djasrkasentina",
  khraicia: "khraissia",
  heraoua: "hraoua",
  hraoua: "hraoua",
  "algercentre": "algercentre",
  raishamidou: "raishamidou"
};

function zoningCommuneKey(value) {
  const key = normalizeZoningText(value);
  return ZONING_COMMUNE_ALIASES[key] || key;
}
// =====================================================
// RECHERCHE DES COMMUNES D'ALGER
// =====================================================
function updateZoningCommuneSuggestions() {

  const input = els.zoningCommuneFilter;
  const datalist = document.getElementById(
    "zoning-communes-options"
  );

  if (!input || !datalist) return;

  const search = zoningCommuneKey(input.value.trim());

  datalist.innerHTML = "";

  if (search.length < 2) return;

  const matches = ALGER_COMMUNES
    .filter(commune =>
      zoningCommuneKey(commune.commune).startsWith(search)
    )
    .sort((a, b) =>
      a.commune.localeCompare(b.commune, "fr")
    );

  matches.forEach(commune => {

    const option = document.createElement("option");

    option.value = commune.commune;

    datalist.appendChild(option);

  });
}

function zoningWilayaCode(value) {

  const raw = String(value ?? "").trim();

  // Reconnaître les codes : 07 - Biskra, 16 - Alger...
  const match = raw.match(/^(\d{1,2})\s*[-–—]/);

  if (match) {
    const code = match[1].padStart(2, "0");

    if (zoningAllWilayas.some(w => w.code === code)) {
      return code;
    }
  }

  const key = normalizeZoningText(raw);

  // Compatibilité avec les anciens rapports
  const aliases = {
    "الجزائر": "16",
    "عينالدفلى": "44",
    "بومرداس": "35",
    "البليدة": "09",
    "تيبازة": "42",
    "وهران": "31",
    "سطيف": "19",
    "قسنطينة": "25"
  };

  if (aliases[key]) {
    return aliases[key];
  }

  // Recherche dans les 58 wilayas
  const wilaya = zoningAllWilayas.find(w =>
    w.code === key ||
    normalizeZoningText(w.nom) === key ||
    normalizeZoningText(w.nomAr) === key
  );

  if (wilaya) {
    return wilaya.code;
  }

  // Compatibilité avec les anciens rapports sans wilaya
  if (!key) {
    return "";
  }

  return "";
}

function zoningIsAlgerWilaya(value) {
  const wilaya = normalizeZoningText(value);

  // Si la wilaya est absente, on vérifie quand même
  // si la commune correspond au référentiel d'Alger.
  if (!wilaya) return true;

  return wilaya.includes("alger")
    || wilaya === "16"
    || wilaya.includes("الجزائر");
}

function zoningIsBonAchat(value) {
  const result = normalizeZoningText(value);
  return ["oui", "yes", "true", "1"].includes(result);
}

function zoningParseAmount(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  let raw = String(value ?? "")
    .replace(/\s/g, "")
    .replace(/[^\d,.-]/g, "");

  if (!raw) return 0;

  if (raw.includes(",") && raw.includes(".")) {
    if (raw.lastIndexOf(",") > raw.lastIndexOf(".")) {
      raw = raw.replace(/\./g, "").replace(",", ".");
    } else {
      raw = raw.replace(/,/g, "");
    }
  } else if (raw.includes(",")) {
    raw = raw.replace(",", ".");
  }

  const amount = Number(raw);
  return Number.isFinite(amount) ? amount : 0;
}

function zoningGetDate(value) {
  if (value?.toDate) return value.toDate();

  if (value instanceof Date) return value;

  if (value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
}

function zoningGetDateValue(value) {
  const date = zoningGetDate(value);

  if (!date) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}


// =====================================================
// ANALYSE CLIENTÈLE — CHARGEMENT FIREBASE
// =====================================================

const ANALYSIS_CLIENT_TYPES = [
  "Dentiste généraliste",
  "Spécialiste en orthodontie",
  "Spécialiste en pathologie / parodontologie",
  "Spécialiste en endodontie",
  "Spécialiste en prothèse",
  "Laboratoire de prothèse",
  "Clinique dentaire / laboratoire",
  "Clinique dentaire",
  "Comptoir dentaire"
];

async function loadClientAnalysis() {
  try {
    els.analysisTable.innerHTML =
      '<tr><td colspan="5">Chargement des données...</td></tr>';

    const snapshot = await getDocs(
      query(
        collection(db, "daily_reports"),
        limit(1000)
      )
    );

    clientAnalysisRows = [];

    snapshot.docs.forEach((document) => {
      const data = document.data();

      const reportDate =
        data.reportDate ?? data.createdAt ?? null;

      const visits =
        Array.isArray(data.visits) && data.visits.length
          ? data.visits
          : [data];

      visits.forEach((visit, index) => {
        const clientName = String(
          visit.clientName ?? data.clientName ?? ""
        ).trim();

        const clientType = String(
          visit.clientType ?? data.clientType ?? ""
        ).trim();

        if (!clientName || !clientType) return;

        const noVisit =
          visit.noVisit === true ||
          visit.clientSource === "no_visit";

        const bonAchat = zoningIsBonAchat(
          visit.bonAchat ?? data.bonAchat
        );

        const totalBonAchat = zoningParseAmount(
          visit.totalBonAchat ?? data.totalBonAchat
        );

        clientAnalysisRows.push({
          id: document.id,
          visitNumber: index + 1,
          username: String(data.username ?? ""),
          clientName,
          clientType,
          phone: String(visit.phone ?? data.phone ?? ""),
          reportDate,
          dateValue: zoningGetDateValue(reportDate),
          noVisit,
          bonAchat,
          totalBonAchat
        });
      });
    });

    // Remplir le filtre utilisateur
    const selectedUser = els.analysisUserFilter.value;

    els.analysisUserFilter.innerHTML =
      '<option value="">Tous les utilisateurs</option>';

    users.forEach((user) => {
      const username = user.username ?? user.id;
      const option = document.createElement("option");

      option.value = username;
      option.textContent = userLabel(user);

      els.analysisUserFilter.append(option);
    });

    els.analysisUserFilter.value = selectedUser;

    // Remplir le filtre par type de client
    const selectedType = els.analysisTypeFilter.value;

    els.analysisTypeFilter.innerHTML =
      '<option value="">Tous les types de clients</option>';

    ANALYSIS_CLIENT_TYPES.forEach((type) => {
      const option = document.createElement("option");

      option.value = type;
      option.textContent = type;

      els.analysisTypeFilter.append(option);
    });

    els.analysisTypeFilter.value = selectedType;

    renderClientAnalysis();

  } catch (error) {
    console.error("Erreur Analyse clientèle :", error);

    els.analysisTable.innerHTML =
      `<tr><td colspan="5">Erreur Firebase : ${escapeHtml(error.message)}</td></tr>`;

    showToast("Erreur de chargement de l'analyse clientèle");
  }
}


// =====================================================
// ANALYSE CLIENTÈLE — FILTRES ET CALCULS
// =====================================================

function renderClientAnalysis() {

  const userFilter = els.analysisUserFilter.value;
  const typeFilter = els.analysisTypeFilter.value;

  const dateFrom = els.analysisDateFrom.value;
  const dateTo = els.analysisDateTo.value;

  const filtered = clientAnalysisRows.filter((item) => {

    const matchesUser =
      !userFilter || item.username === userFilter;

    const matchesType =
      !typeFilter || item.clientType === typeFilter;

    const matchesDateFrom =
      !dateFrom || item.dateValue >= dateFrom;

    const matchesDateTo =
      !dateTo || item.dateValue <= dateTo;

    return (
      matchesUser &&
      matchesType &&
      matchesDateFrom &&
      matchesDateTo
    );
  });

  // Clients distincts
  const uniqueClients = new Map();

  filtered.forEach((item) => {

    const name = normalizeClientSearch(item.clientName);
    const phone = String(item.phone || "").trim();

    const key = phone
      ? `${name}|${phone}`
      : `${name}|${normalizeClientSearch(item.clientType)}`;

    if (!uniqueClients.has(key)) {
      uniqueClients.set(key, item);
    }
  });

  // Visites, bons et montants
  const totalVisits = filtered.filter(
    item => !item.noVisit
  ).length;

  const bons = filtered.filter(
    item => item.bonAchat
  );

  const totalAmount = bons.reduce(
    (total, item) => total + item.totalBonAchat,
    0
  );

  // Actualiser les indicateurs
  els.analysisTotalClients.textContent =
    uniqueClients.size.toLocaleString("fr-FR");

  els.analysisTotalVisits.textContent =
    totalVisits.toLocaleString("fr-FR");

  els.analysisTotalBons.textContent =
    bons.length.toLocaleString("fr-FR");

  els.analysisTotalAmount.textContent =
    new Intl.NumberFormat("fr-FR", {
      maximumFractionDigits: 2
    }).format(totalAmount) + " DA";

  // Regroupement par type de client
  const grouped = {};

  ANALYSIS_CLIENT_TYPES.forEach((type) => {
    grouped[type] = {
      clients: new Set(),
      visits: 0,
      bons: 0,
      amount: 0
    };
  });

  filtered.forEach((item) => {

    if (!grouped[item.clientType]) {
      grouped[item.clientType] = {
        clients: new Set(),
        visits: 0,
        bons: 0,
        amount: 0
      };
    }

    const group = grouped[item.clientType];

    const name = normalizeClientSearch(item.clientName);
    const phone = String(item.phone || "").trim();

    const clientKey = phone
      ? `${name}|${phone}`
      : `${name}|${normalizeClientSearch(item.clientType)}`;

    group.clients.add(clientKey);

    // Compter uniquement les visites réellement effectuées
    if (!item.noVisit) {
      group.visits++;
    }

    // Comptabiliser les bons d'achat même pour NO VISITE
    if (item.bonAchat) {
      group.bons++;
      group.amount += item.totalBonAchat;
    }
  });

  // Construire le tableau
  const rows = Object.entries(grouped)
    .filter(([type, group]) =>
      group.clients.size > 0
    );

  els.analysisTable.innerHTML = rows.length
    ? rows.map(([type, group]) => `
        <tr>
          <td>${escapeHtml(type)}</td>
          <td>${group.clients.size}</td>
          <td>${group.visits}</td>
          <td>${group.bons}</td>
          <td>
            ${new Intl.NumberFormat("fr-FR", {
              maximumFractionDigits: 2
            }).format(group.amount)} DA
          </td>
        </tr>
      `).join("")
    : '<tr><td colspan="5">Aucun résultat pour ces filtres.</td></tr>';

  els.analysisSummary.textContent =
    `${rows.length} type(s) de client trouvé(s)`;
  // Générer les trois graphiques
  renderAnalysisDonut(
    els.analysisClientsChart,
    els.analysisClientsLegend,
    rows.map(([type, group]) => ({
      label: type,
      value: group.clients.size
    }))
  );

  renderAnalysisDonut(
    els.analysisVisitsChart,
    els.analysisVisitsLegend,
    rows.map(([type, group]) => ({
      label: type,
      value: group.visits
    }))
  );

  renderAnalysisDonut(
    els.analysisAmountChart,
    els.analysisAmountLegend,
    rows.map(([type, group]) => ({
      label: type,
      value: group.amount
    }))
  );

}

function renderAnalysisDonut(container, legend, items) {
  if (!container || !legend) return;

  const colors = [
    "#3984D6",
    "#16A085",
    "#D69B32",
    "#9865CE",
    "#E76F51",
    "#48A9A6",
    "#D65DB1",
    "#78909C",
    "#8BC34A"
  ];

  const validItems = items.filter(
    item => Number(item.value) > 0
  );

  const total = validItems.reduce(
    (sum, item) => sum + Number(item.value),
    0
  );

  if (!total) {
    container.innerHTML =
      '<p class="empty-state">Aucune donnée disponible</p>';

    legend.innerHTML = "";
    return;
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;

  const circles = validItems.map((item, index) => {
    const value = Number(item.value);
    const length = circumference * value / total;
    const color = colors[index % colors.length];

    const circle = `
      <circle
        cx="60"
        cy="60"
        r="${radius}"
        fill="none"
        stroke="${color}"
        stroke-width="17"
        stroke-dasharray="${length} ${circumference - length}"
        stroke-dashoffset="${-offset}"
      />
    `;

    offset += length;

    return circle;
  }).join("");

  container.innerHTML = `
    <svg viewBox="0 0 120 120"
         role="img"
         aria-label="Graphique circulaire">
      <g transform="rotate(-90 60 60)">
        ${circles}
      </g>

      <text x="60" y="56"
            text-anchor="middle"
            font-size="11"
            font-weight="bold"
            fill="currentColor">
        ${new Intl.NumberFormat("fr-FR", {
          maximumFractionDigits: 2
        }).format(total)} DA
      </text>

      <text x="60" y="70"
            text-anchor="middle"
            font-size="8"
            fill="currentColor">
        Total
      </text>
    </svg>
  `;

  legend.innerHTML = validItems.map((item, index) => {
    const value = Number(item.value);
    const percentage = value / total * 100;
    const color = colors[index % colors.length];

    return `
      <div class="analysis-legend-item">
        <span class="analysis-legend-label">
          <span
            class="analysis-legend-color"
            style="background:${color}">
          </span>

          ${escapeHtml(item.label)}
        </span>

        <strong>
          ${new Intl.NumberFormat("fr-FR", {
            maximumFractionDigits: 1
          }).format(percentage)} %
        </strong>
      </div>
    `;
  }).join("");
}

function exportClientAnalysisPdf() {

  const userLabel =
    els.analysisUserFilter.selectedOptions[0]?.textContent ||
    "Tous les utilisateurs";

  const typeLabel =
    els.analysisTypeFilter.selectedOptions[0]?.textContent ||
    "Tous les types";

  const dateFrom = els.analysisDateFrom.value || "Non définie";
  const dateTo = els.analysisDateTo.value || "Non définie";

  const dateText = `
    Du ${escapeHtml(dateFrom)}
    au ${escapeHtml(dateTo)}
  `;

  const charts = [
    {
      title: "Répartition des clients par type",
      chart: els.analysisClientsChart.innerHTML,
      legend: els.analysisClientsLegend.innerHTML
    },
    {
      title: "Répartition des visites par type",
      chart: els.analysisVisitsChart.innerHTML,
      legend: els.analysisVisitsLegend.innerHTML
    },
    {
      title: "Montant des bons d'achat par type",
      chart: els.analysisAmountChart.innerHTML,
      legend: els.analysisAmountLegend.innerHTML
    }
  ];

  const chartsHtml = charts.map(item => `
    <div class="chart-card">
      <h3>${item.title}</h3>
      <div class="chart">${item.chart}</div>
      <div class="legend">${item.legend}</div>
    </div>
  `).join("");

  const html = `
    <!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">

      <title>Analyse clientèle</title>

      <style>
        body {
          font-family: Arial, sans-serif;
          padding: 25px;
          color: #263238;
        }

        h1 {
          text-align: center;
          color: #176B68;
          margin-bottom: 8px;
        }

        .subtitle {
          text-align: center;
          color: #666;
          margin-bottom: 25px;
        }

        .filters {
          padding: 15px;
          background: #f1f5f9;
          border-radius: 8px;
          margin-bottom: 20px;
          line-height: 2;
        }

        .kpis {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
          margin-bottom: 25px;
        }

        .kpi {
          border: 1px solid #ddd;
          border-radius: 8px;
          padding: 15px;
          text-align: center;
        }

        .kpi strong {
          display: block;
          font-size: 21px;
          color: #176B68;
          margin-top: 8px;
        }

        .charts {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 15px;
          margin-bottom: 25px;
        }

        .chart-card {
          border: 1px solid #ddd;
          border-radius: 8px;
          padding: 12px;
          text-align: center;
          break-inside: avoid;
        }

        .chart-card h3 {
          font-size: 13px;
        }

        .chart svg {
          width: 150px;
          height: 150px;
        }

        .legend {
          text-align: left;
          font-size: 11px;
        }

        .analysis-legend-item {
          display: flex;
          justify-content: space-between;
          margin: 6px 0;
        }

        .analysis-legend-label {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .analysis-legend-color {
          display: inline-block;
          width: 10px;
          height: 10px;
          border-radius: 50%;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 11px;
        }

        th {
          background: #176B68;
          color: white;
        }

        th, td {
          border: 1px solid #ddd;
          padding: 9px;
          text-align: center;
        }

        h2 {
          color: #176B68;
          margin-top: 25px;
        }

        @media print {
          body {
            padding: 10px;
          }

          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      </style>
    </head>

    <body>

      <h1>ANALYSE CLIENTÈLE</h1>

      <p class="subtitle">
        Rapport statistique de la clientèle commerciale
      </p>

      <div class="filters">
        <strong>Utilisateur :</strong>
        ${escapeHtml(userLabel)}<br>

        <strong>Type de client :</strong>
        ${escapeHtml(typeLabel)}<br>

        <strong>Période :</strong>
        ${dateText}
      </div>

      <div class="kpis">

        <div class="kpi">
          Clients distincts
          <strong>${els.analysisTotalClients.textContent}</strong>
        </div>

        <div class="kpi">
          Total visites
          <strong>${els.analysisTotalVisits.textContent}</strong>
        </div>

        <div class="kpi">
          Bons d'achat
          <strong>${els.analysisTotalBons.textContent}</strong>
        </div>

        <div class="kpi">
          Montant total
          <strong>${els.analysisTotalAmount.textContent}</strong>
        </div>

      </div>

      <h2>Graphiques statistiques</h2>

      <div class="charts">
        ${chartsHtml}
      </div>

      <h2>Tableau récapitulatif</h2>

      <table>
        <thead>
          <tr>
            <th>Type de client</th>
            <th>Clients</th>
            <th>Visites</th>
            <th>Bons d'achat</th>
            <th>Montant (DA)</th>
          </tr>
        </thead>

        <tbody>
          ${els.analysisTable.innerHTML}
        </tbody>
      </table>

    </body>
    </html>
  `;

  const win = window.open(
    "",
    "_blank",
    "width=1200,height=900"
  );

  if (!win) {
    showToast("Autorise les fenêtres pop-up pour exporter le PDF");
    return;
  }

  win.document.open();
  win.document.write(html);
  win.document.close();

  win.onload = () => {
    win.focus();
    win.print();
  };
}



// =====================================================
// FILTRE DES UTILISATEURS
// =====================================================

function renderZoningUserFilter() {
  if (!els.zoningUserFilter) return;

  const selected = els.zoningUserFilter.value;

  els.zoningUserFilter.innerHTML =
    `<option value="">Tous les utilisateurs</option>`;

  users.forEach((user) => {
    const username = user.username ?? user.id;
    const option = document.createElement("option");

    option.value = username;
    option.textContent = userLabel(user);

    els.zoningUserFilter.append(option);
  });

  if (
    selected &&
    users.some((user) => (user.username ?? user.id) === selected)
  ) {
    els.zoningUserFilter.value = selected;
  }
}


// =====================================================
// CHARGEMENT DES RAPPORTS FIREBASE
// =====================================================

async function loadZoningReports() {

  const snapshot = await getDocs(
    query(
      collection(db, "daily_reports"),
      limit(1000)
    )
  );

  const rows = [];

  snapshot.docs.forEach((document) => {

    const data = document.data();

    const reportDate =
      data.reportDate ?? data.createdAt ?? null;

    const username = String(data.username ?? "");

    const fullName = String(
      data.userFullName ??
      `${data.firstname ?? ""} ${data.lastname ?? ""}`.trim()
    );

    const visits =
      Array.isArray(data.visits) && data.visits.length
        ? data.visits
        : [data];

    visits.forEach((visit, index) => {
      const wilaya = String(
        visit.wilaya ?? data.wilaya ?? ""
      ).trim();

      const communeName = String(
        visit.commune ?? data.commune ?? ""
      ).trim();

      const communeKey = zoningCommuneKey(communeName);

      let wilayaCode = zoningWilayaCode(wilaya);

      // Anciennes visites sans wilaya : vérifier si la commune
      // appartient réellement au référentiel d'Alger.
      if (!wilayaCode && !wilaya) {
        const isAlgerCommune = ALGER_COMMUNES.some(
          item => zoningCommuneKey(item.commune) === communeKey
        );

        if (isAlgerCommune) {
          wilayaCode = "16";
        }
      }

      if (!wilayaCode) return;


      // Recherche dans le zoning commercial existant
      const communeZoning = zoningCommunes.find(
        item =>
          item.wilayaCode === wilayaCode &&
          zoningCommuneKey(item.commune) === communeKey
      );

      // Recherche dans le référentiel national
      const communeComplete = zoningAllCommunes.find(
        item =>
          item.wilayaCode === wilayaCode &&
          (
            zoningCommuneKey(item.commune) === communeKey ||
            zoningCommuneKey(item.communeArabic) === communeKey
          )
      );

      // Pour les autres wilayas, conserver la visite
      const commune =
        communeZoning ||
        communeComplete || {
          code: `${wilayaCode}-hors-zoning-${communeKey || index}`,
          wilayaCode,
          wilaya:
            zoningAllWilayas.find(
              w => w.code === wilayaCode
            )?.nom || wilaya,
          commune: communeName || "Commune non reconnue"
        };

      const bonAchat = zoningIsBonAchat(
        visit.bonAchat ?? data.bonAchat
      );

      const amount = zoningParseAmount(
        visit.totalBonAchat ?? data.totalBonAchat
      );

      rows.push({

        id: document.id,
        visitNumber: index + 1,

        username,
        userFullName: fullName,

        reportDate,
        dateValue: zoningGetDateValue(reportDate),

        commune: commune.commune,
        communeCode: commune.code,

        wilaya: commune.wilaya,
        wilayaCode: commune.wilayaCode ?? wilayaCode,

        clientName: String(
          visit.clientName ?? data.clientName ?? ""
        ),

        activityType: String(
          visit.activityType ?? data.activityType ?? ""
        ),

        bonAchat,
        totalBonAchat: amount

      });

    });

  });

  rows.sort((a, b) => {

    const dateA =
      zoningGetDate(a.reportDate)?.getTime() ?? 0;

    const dateB =
      zoningGetDate(b.reportDate)?.getTime() ?? 0;

    return dateB - dateA;

  });

  zoningReportRows = rows;

  console.log("=== RESULTAT CHARGEMENT ZONING ===");

  console.log(
    "Documents Firebase lus :",
    snapshot.docs.length
  );

  console.log(
    "Visites reconnues :",
    zoningReportRows.length
  );

  console.log(
    "Wilayas présentes :",
    [...new Set(zoningReportRows.map(r => r.wilaya))]
  );

  console.log(
    "Utilisateurs trouvés :",
    [...new Set(zoningReportRows.map(r => r.username))]
  );
}


// =====================================================
// CALCUL ET AFFICHAGE DES RESULTATS
// =====================================================

function zoningGetReportZoneId(report) {

  const wilayaCode = String(
    report.wilayaCode || ""
  ).padStart(2, "0");

  // Oran, Sétif et Constantine sont hors zoning
  if (["31", "19", "25"].includes(wilayaCode)) {
    return "__hors_zoning__";
  }

  const commune = zoningCommunes.find(
    item => item.code === report.communeCode
  );

  if (commune) {
    return commune.zoneId ||
           commune.defaultZone ||
           "__non_affectee__";
  }

  const wilayaDansZoning = ZONING_WILAYAS.some(
    item => item.code === wilayaCode
  );

  return wilayaDansZoning
    ? "__non_affectee__"
    : "__hors_zoning__";
}




function ensureHorsZoningFilterOption() {
  const filter = els.zoningZoneFilter;
  if (!filter) return;

  const options = [
    {
      value: "__hors_zoning__",
      label: "Hors zoning"
    },
    {
      value: "__non_affectee__",
      label: "Communes non affectées"
    }
  ];

  options.forEach(item => {
    const exists = [...filter.options].some(
      option => option.value === item.value
    );

    if (!exists) {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      filter.appendChild(option);
    }
  });
}


function renderZoningResults() {
  if (!els.zoningReportsTable) return;

  const zoneFilter = els.zoningZoneFilter?.value || "";
  const userFilter = els.zoningUserFilter?.value || "";
  const dateFrom = els.zoningDateFrom?.value || "";
  const dateTo = els.zoningDateTo?.value || "";

  const communeSearch = zoningCommuneKey(
    els.zoningCommuneFilter?.value.trim() || ""
  );

  // Appliquer les filtres indépendamment
  const filtered = zoningReportRows.filter(report => {

    const reportZone = zoningGetReportZoneId(report);

    const matchesZone =
      !zoneFilter || reportZone === zoneFilter;

    const matchesUser =
      !userFilter ||
      String(report.username || "").trim().toLowerCase() ===
      String(userFilter).trim().toLowerCase();

    const matchesDate =
      (!dateFrom || report.dateValue >= dateFrom) &&
      (!dateTo || report.dateValue <= dateTo);

    const matchesCommune =
      communeSearch.length < 2 ||
      (
        String(report.wilayaCode || "") === "16" &&
        zoningCommuneKey(report.commune).startsWith(communeSearch)
      );

    return (
      matchesZone &&
      matchesUser &&
      matchesDate &&
      matchesCommune
    );
  });

  // Calculer les clients distincts
  const distinctClients = new Set(
    filtered.map(report => {
      const client = normalizeZoningText(report.clientName);

      return client
        ? `${client}_${report.communeCode}`
        : `${report.id}_${report.visitNumber}`;
    })
  );

  // Nombre de visites avec bon d'achat
  const bonsCount = filtered.filter(
    report => report.bonAchat
  ).length;

  // Montant total des bons d'achat
  const bonsAmount = filtered.reduce(
    (total, report) =>
      total + (report.bonAchat ? report.totalBonAchat : 0),
    0
  );

  const money = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2
  }).format(bonsAmount);

  // Actualiser les indicateurs
  els.zoningKpiClients.textContent = distinctClients.size;
  els.zoningKpiVisits.textContent = filtered.length;
  els.zoningKpiBonsCount.textContent = bonsCount;
  els.zoningKpiBonsAmount.textContent = `${money} DA`;

  els.zoningResultsSummary.textContent =
    `${filtered.length} visite(s) correspondant aux filtres`;

  // Afficher toutes les visites, avec ou sans bon d'achat
  if (!filtered.length) {
    els.zoningReportsTable.innerHTML = `
      <tr>
        <td colspan="8">
          Aucune visite ne correspond aux filtres sélectionnés.
        </td>
      </tr>
    `;
    return;
  }

  els.zoningReportsTable.innerHTML = filtered.map(report => {

    const zoneId = zoningGetReportZoneId(report);

    const zoneLabel =
      ZONING_ZONES[zoneId] ||
      (zoneId === "__non_affectee__"
        ? "Non affectée"
        : "Hors zoning");

    const userName =
      report.userFullName ||
      zoningUserNameForReport(report.username);

    const amount = new Intl.NumberFormat("fr-FR", {
      maximumFractionDigits: 2
    }).format(report.totalBonAchat || 0);

    const date = zoningGetDate(report.reportDate);

    return `
      <tr>
        <td>
          ${date ? escapeHtml(date.toLocaleDateString("fr-FR")) : ""}
        </td>

        <td>${escapeHtml(userName)}</td>

        <td>${escapeHtml(zoneLabel)}</td>

        <td>${escapeHtml(report.clientName)}</td>

        <td>${escapeHtml(report.commune)}</td>

        <td>${escapeHtml(report.activityType)}</td>

        <td>
          ${report.bonAchat ? "Oui" : "Non"}
        </td>

        <td>
          ${report.bonAchat ? amount + " DA" : "—"}
        </td>
      </tr>
    `;
  }).join("");
}


function zoningUserNameForReport(username) {
  const user = users.find(
    (item) => (item.username ?? item.id) === username
  );

  return user ? userLabel(user) : username || "Utilisateur inconnu";
}

// =====================================================
// CHARGEMENT GENERAL DU ZONING
// =====================================================


async function loadZoningData() {
  if (zoningLoading) return;

  zoningLoading = true;

  els.zoningStatus.textContent =
    "Chargement des données commerciales...";

  try {
    // 1. Charger les communes et leurs zones
    await loadZoningCommunes();
    ensureHorsZoningFilterOption();
    renderZoningWilayaButtons();

    // 2. Afficher les communes
    renderZoningCommunesTable();

    // 3. Afficher les utilisateurs
    renderZoningUsersTable();
    renderZoningUserFilter();

    // 4. Actualiser les statistiques des zones
    renderZoningZoneStats();

    // 5. Charger les rapports commerciaux
    await loadZoningReports();

    // 6. Afficher les résultats
    renderZoningResults();

    els.zoningStatus.textContent =
      `${zoningCommunes.length} communes chargées — ` +
      `${zoningReportRows.length} visites commerciales analysées.`;

  } catch (error) {
    console.error("Erreur chargement Zoning :", error);

    els.zoningStatus.textContent =
      "Erreur de chargement : " + error.message;

    showToast("Erreur Zoning : " + error.message);

  } finally {
    zoningLoading = false;
  }
}



const REPORT_LOGO_DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/4QDERXhpZgAATU0AKgAAAAgABgEaAAUAAAABAAAAVgEbAAUAAAABAAAAXgEoAAMAAAABAAIAAAExAAIAAAAjAAAAZgEyAAIAAAAUAAAAiodpAAQAAAABAAAAngAAAAAACvyAAAAnEAAK/IAAACcQUGhvdG9wZWEgRWRpdG9yICh3d3cucGhvdG9wZWEuY29tKQAAMjAyNjowNToyOSAxMTo1ODoxMAAAAqACAAQAAAABAAABhqADAAQAAAABAAAAgQAAAAD/4QMlaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wLwA8P3hwYWNrZXQgYmVnaW49Iu+7vyIgaWQ9Ilc1TTBNcENlaGlIenJlU3pOVGN6a2M5ZCI/Pgo8eDp4bXBtZXRhIHhtbG5zOng9ImFkb2JlOm5zOm1ldGEvIiB4OnhtcHRrPSJBZG9iZSBYTVAgQ29yZSA1LjYtYzE0NSA3OS4xNjM0OTksIDIwMTgvMDgvMTMtMTY6NDA6MjIiPgo8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPgo8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1sbnM6dGlmZj0iaHR0cDovL25zLmFkb2JlLmNvbS90aWZmLzEuMC8iIHhtbG5zOmV4aWY9Imh0dHA6Ly9ucy5hZG9iZS5jb20vZXhpZi8xLjAvIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpJcHRjNHhtcENvcmU9Imh0dHA6Ly9pcHRjLm9yZy9zdGQvSXB0YzR4bXBDb3JlLzEuMC94bWxucy8iIHhtbG5zOnN0RXZ0PSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvc1R5cGUvUmVzb3VyY2VFdmVudCMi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";
let reportLogoDataUrl = REPORT_LOGO_DATA_URL;

const els = {
  loginView: document.querySelector("#login-view"),
  dashboardView: document.querySelector("#dashboard-view"),
  loginForm: document.querySelector("#login-form"),
  loginError: document.querySelector("#login-error"),
  logoutButton: document.querySelector("#logout-button"),
  pageTitle: document.querySelector("#page-title"),
  pageSubtitle: document.querySelector("#page-subtitle"),
  navButtons: document.querySelectorAll(".nav-button"),
  viewSections: {
    overview: document.querySelector("#overview-section"),
    users: document.querySelector("#users-section"),
    map: document.querySelector("#map-section"),
    clients: document.querySelector("#clients-section"),
    dailyVisits: document.querySelector("#daily-visits-section"),
    reports: document.querySelector("#reports-section"),
    zoning: document.querySelector("#zoning-section"),
    clientAnalysis: document.querySelector("#client-analysis-section"),
  },
  totalUsers: document.querySelector("#total-users"),
  onlineUsers: document.querySelector("#online-users"),
  offlineUsers: document.querySelector("#offline-users"),
  usersTable: document.querySelector("#users-table"),
  refreshUsers: document.querySelector("#refresh-users"),
  openUserModal: document.querySelector("#open-user-modal"),
  userModal: document.querySelector("#user-modal"),
  userForm: document.querySelector("#user-form"),
  userModalTitle: document.querySelector("#user-modal-title"),
  editingUsername: document.querySelector("#editing-username"),
  firstName: document.querySelector("#first-name"),
  userPhone: document.querySelector("#user-phone"),
  lastName: document.querySelector("#last-name"),
  username: document.querySelector("#username"),
  password: document.querySelector("#password"),
  commercialType: document.querySelector("#commercial-type"),
  cancelUser: document.querySelector("#cancel-user"),
  mapUserSelect: document.querySelector("#map-user-select"),
  mapClientUserFilter: document.querySelector("#map-client-user-filter"),
  historyDate: document.querySelector("#history-date"),
  historyStart: document.querySelector("#history-start"),
  historyEnd: document.querySelector("#history-end"),
  startTracking: document.querySelector("#start-tracking"),
  stopTracking: document.querySelector("#stop-tracking"),
  showRoute: document.querySelector("#show-route"),
  mapShell: document.querySelector("#map-shell"),
  fullscreenMap: document.querySelector("#fullscreen-map"),
  pauseRoute: document.querySelector("#pause-route"),
  clientsSummary: document.querySelector("#clients-summary"),
  clientsUserFilter: document.querySelector("#clients-user-filter"),
  clientsTypeFilter: document.querySelector("#clients-type-filter"),
  clientsNameSearch: document.querySelector("#clients-name-search"),
  clientsTable: document.querySelector("#clients-table"),
  refreshClients: document.querySelector("#refresh-clients"),
  exportClients: document.querySelector("#export-clients"),
  reportsSummary: document.querySelector("#reports-summary"),
  reportsUserFilter: document.querySelector("#reports-user-filter"),
  reportsDateFilter: document.querySelector("#reports-date-filter"),
  reportsTable: document.querySelector("#reports-table"),
  refreshReports: document.querySelector("#refresh-reports"),
    // VISITES JOURNALIÈRES
  dailyVisitsSummary: document.querySelector("#daily-visits-summary"),
  dailyVisitsUserFilter: document.querySelector("#daily-visits-user-filter"),
  dailyVisitsDateFilter: document.querySelector("#daily-visits-date-filter"),
  dailyVisitsTable: document.querySelector("#daily-visits-table"),
  refreshDailyVisits: document.querySelector("#refresh-daily-visits"),
  exportReports: document.querySelector("#export-reports"),
  // Zoning commercial
refreshZoning: document.querySelector("#refresh-zoning"),
zoningStatus: document.querySelector("#zoning-status"),

zoningEstCommunesCount: document.querySelector("#zoning-est-communes-count"),
zoningOuestCommunesCount: document.querySelector("#zoning-ouest-communes-count"),
zoningCentreCommunesCount: document.querySelector("#zoning-centre-communes-count"),
zoningZone4CommunesCount: document.querySelector("#zoning-zone4-communes-count"),
zoningZone5CommunesCount: document.querySelector("#zoning-zone5-communes-count"),

zoningEstUsersCount: document.querySelector("#zoning-est-users-count"),
zoningOuestUsersCount: document.querySelector("#zoning-ouest-users-count"),
zoningCentreUsersCount: document.querySelector("#zoning-centre-users-count"),
zoningZone4UsersCount: document.querySelector("#zoning-zone4-users-count"),
zoningZone5UsersCount: document.querySelector("#zoning-zone5-users-count"),

saveZoningCommunes: document.querySelector("#save-zoning-communes"),
zoningCommunesTable: document.querySelector("#zoning-communes-table"),

saveZoningUsers: document.querySelector("#save-zoning-users"),
zoningUsersTable: document.querySelector("#zoning-users-table"),

zoningZoneFilter: document.querySelector("#zoning-zone-filter"),
zoningUserFilter: document.querySelector("#zoning-user-filter"),
zoningCommuneFilter: document.querySelector("#zoning-commune-filter"),
zoningDateFrom: document.querySelector("#zoning-date-from"),
zoningDateTo: document.querySelector("#zoning-date-to"),
applyZoningFilters: document.querySelector("#apply-zoning-filters"),
resetZoningFilters: document.querySelector("#reset-zoning-filters"),

zoningKpiClients: document.querySelector("#zoning-kpi-clients"),
zoningKpiVisits: document.querySelector("#zoning-kpi-visits"),
zoningKpiBonsCount: document.querySelector("#zoning-kpi-bons-count"),
zoningKpiBonsAmount: document.querySelector("#zoning-kpi-bons-amount"),

zoningResultsSummary: document.querySelector("#zoning-results-summary"),
zoningReportsTable: document.querySelector("#zoning-reports-table"),
// ANALYSE CLIENTÈLE

analysisUserFilter: document.querySelector("#analysis-user-filter"),
analysisTypeFilter: document.querySelector("#analysis-type-filter"),
analysisDateFrom: document.querySelector("#analysis-date-from"),
analysisDateTo: document.querySelector("#analysis-date-to"),

analysisTotalClients: document.querySelector("#analysis-total-clients"),
analysisTotalVisits: document.querySelector("#analysis-total-visits"),
analysisTotalBons: document.querySelector("#analysis-total-bons"),
analysisTotalAmount: document.querySelector("#analysis-total-amount"),

analysisClientsChart: document.querySelector("#analysis-clients-chart"),
analysisVisitsChart: document.querySelector("#analysis-visits-chart"),
analysisAmountChart: document.querySelector("#analysis-amount-chart"),

analysisClientsLegend: document.querySelector("#analysis-clients-legend"),
analysisVisitsLegend: document.querySelector("#analysis-visits-legend"),
analysisAmountLegend: document.querySelector("#analysis-amount-legend"),

analysisTable: document.querySelector("#analysis-table"),
analysisSummary: document.querySelector("#analysis-summary"),

refreshClientAnalysis: document.querySelector("#refresh-client-analysis"),
resetClientAnalysis: document.querySelector("#reset-client-analysis"),
exportClientAnalysisPdf: document.querySelector("#export-client-analysis-pdf"),
  toast: document.querySelector("#toast"),
};

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.setTimeout(() => els.toast.classList.remove("show"), 2800);
}

function isOnline(user) {
  const rawDate = user.lastSeenAt?.toDate?.();
  if (!rawDate) return false;
  return Date.now() - rawDate.getTime() <= 6 * 60 * 1000;
}

function formatDateTime(value) {
  const date = value?.toDate?.() ?? value;
  if (!(date instanceof Date)) return "";
  return date.toLocaleString("fr-FR");
}

function formatDateOnly(value) {
  const date = value?.toDate?.() ?? value;
  if (!(date instanceof Date)) return "";
  return date.toLocaleDateString("fr-FR");
}

function todayInputValue() {
  const date = new Date();
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function setView(view) {
  selectedView = view;
  Object.entries(els.viewSections).forEach(([key, section]) => {
    section.classList.toggle("hidden", key !== view);
  });
  els.navButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });

  const titles = {
    overview: ["Dashboard", "Supervision des utilisateurs et positions GPS."],
    users: ["Users list", "Creation, modification et suppression des comptes."],
    map: ["GPS location", "Suivi live et historique des positions."],
    clients: ["Clients pointes", "Total, filtre utilisateur et export Excel."],
    dailyVisits: [
      "Visites journalières",
      "Consultation des visites clients par date et utilisateur."
    ],
    reports: ["Rapports journaliers", "Lecture, filtre et export Excel des rapports."],
    zoning: [
      "Zoning commercial",
      "Répartition territoriale et analyse des performances commerciales."
    ],
    clientAnalysis: [
      "Analyse clientèle",
      "Répartition des clients par type, visites et bons d'achat."
    ],
  };
  els.pageTitle.textContent = titles[view][0];
  els.pageSubtitle.textContent = titles[view][1];

  if (view === "map") {
    ensureMap();
    loadUserPinnedPlaces();
    setTimeout(() => map.invalidateSize(), 60);
  }
  if (view === "clients") {
    loadAllClients();
  }
  if (view === "dailyVisits") {
      loadDailyVisits();
  }
  if (view === "reports") {
    loadAllReports();
  }
  if (view === "zoning") {
    loadZoningData();
  }
  if (view === "clientAnalysis") {
    loadClientAnalysis();
  }
}

function showDashboard() {
  els.loginView.classList.add("hidden");
  els.dashboardView.classList.remove("hidden");
  startUsersListener();
  setView(selectedView);
}

function showLogin() {
  unsubscribeUsers?.();
  unsubscribeUsers = null;
  stopTracking();
  clearRouteLayers();
  users = [];
  els.dashboardView.classList.add("hidden");
  els.loginView.classList.remove("hidden");
}

async function logout() {
  await signOut(auth);
}

function startUsersListener() {
  unsubscribeUsers?.();
  const usersQuery = query(collection(db, "users"), orderBy("username"));
  unsubscribeUsers = onSnapshot(
    usersQuery,
    (snapshot) => {
      users = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      renderUsers();
      renderStats();
      renderMapUserSelect();
      renderMapClientUserFilter();
      renderClientsUserFilter();
      renderReportsUserFilter();
      renderDailyVisitsUserFilter();
      if (selectedView === "map") {
        ensureMap();
        loadUserPinnedPlaces();
      }
      if (selectedView === "clients") {
        loadAllClients();
      }
      if (selectedView === "reports") {
        loadAllReports();
      }
    },
    (error) => showToast(`Erreur Firebase : ${error.message}`)
  );
}

async function refreshUsersOnce() {
  const snapshot = await getDocs(query(collection(db, "users"), orderBy("username")));
  users = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderUsers();
  renderStats();
  renderMapUserSelect();
  renderMapClientUserFilter();
  renderClientsUserFilter();
  renderReportsUserFilter();
  renderDailyVisitsUserFilter();
  if (selectedView === "clients") {
    await loadAllClients();
  }
  if (selectedView === "reports") {
    await loadAllReports();
  }
  showToast("Users list refreshed");
}

function renderStats() {
  const onlineCount = users.filter(isOnline).length;
  els.totalUsers.textContent = users.length;
  els.onlineUsers.textContent = onlineCount;
  els.offlineUsers.textContent = Math.max(users.length - onlineCount, 0);
}

function renderUsers() {
  els.usersTable.innerHTML = "";
  if (!users.length) {
    const row = document.createElement("tr");
    row.innerHTML = `<td colspan="6">No users found.</td>`;
    els.usersTable.append(row);
    return;
  }

  users.forEach((user) => {
    const online = isOnline(user);
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${escapeHtml(user.Firstname ?? "")} ${escapeHtml(user.Lastname ?? "")}</td>
      <td>${escapeHtml(user.username ?? user.id)}</td>
      <td>${user.commercialType === "front_office"? "🏢 Front Office": "📍 Field Sales"}</td>
      <td>${escapeHtml(user.password ?? "")}</td>
      <td>
        <span class="status-pill ${online ? "online" : ""}">
          <span class="status-dot"></span>${online ? "Online" : "Offline"}
        </span>
      </td>
      <td>
        <div class="row-actions">
          <button class="edit-button" data-action="edit">Edit</button>
          <button class="delete-button" data-action="delete">Delete</button>
        </div>
      </td>
    `;
    row.querySelector('[data-action="edit"]').addEventListener("click", () => openUserModal(user));
    row.querySelector('[data-action="delete"]').addEventListener("click", () => deleteUser(user));
    els.usersTable.append(row);
  });
}

function renderMapUserSelect() {
    // Sélecteur de tracking supprimé.
  }

function renderMapClientUserFilter() {
  const selected = els.mapClientUserFilter.value;

  els.mapClientUserFilter.innerHTML =
    `<option value="">Tous les commerciaux</option>`;

  users.forEach((user) => {
    const username = user.username ?? user.id;

    const option = document.createElement("option");
    option.value = username;
    option.textContent = userLabel(user);

    els.mapClientUserFilter.append(option);
  });

  if (users.some(
    (user) => (user.username ?? user.id) === selected
  )) {
    els.mapClientUserFilter.value = selected;
  }
}

function renderClientsUserFilter() {
  const selected = els.clientsUserFilter.value;
  els.clientsUserFilter.innerHTML = `<option value="">Tous les utilisateurs</option>`;
  users.forEach((user) => {
    const username = user.username ?? user.id;
    const option = document.createElement("option");
    option.value = username;
    option.textContent = userLabel(user);
    els.clientsUserFilter.append(option);
  });
  if (selected && users.some((user) => (user.username ?? user.id) === selected)) {
    els.clientsUserFilter.value = selected;
  }
}


function renderClientsTypeFilter() {
  const filter = els.clientsTypeFilter;
  if (!filter) return;

  const selected = filter.value;

  const types = [
    "Dentiste généraliste",
    "Spécialiste en orthodontie",
    "Spécialiste en pathologie / parodontologie",
    "Spécialiste en endodontie",
    "Spécialiste en prothèse",
    "Laboratoire de prothèse",
    "Clinique dentaire / laboratoire",
    "Clinique dentaire",
    "Comptoir dentaire"
  ];

  filter.innerHTML =
    '<option value="">Tous les types de clients</option>';

  types.forEach(type => {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = type;
    filter.append(option);
  });

  filter.value = types.includes(selected) ? selected : "";
}



function userLabel(user) {
  const username = user.username ?? user.id;
  const fullName = `${user.Firstname ?? ""} ${user.Lastname ?? ""}`.trim();
  return fullName ? `${fullName} (${username})` : username;
}

  async function loadAllClients() {
  clientRows = [];
  renderClientsTable(true);
  try {
    const selectedUsername = els.clientsUserFilter.value;
    const usersToRead = users.filter((user) => {
      const username = user.username ?? user.id;
      return !selectedUsername || username === selectedUsername;
    });

    const rows = [];
    for (const user of usersToRead) {
      const username = user.username ?? user.id;
      const snapshot = await getDocs(
        query(
          collection(db, "users", username, "locations"),
          where("isManualPlace", "==", true),
          limit(500)
        )
      );

      snapshot.docs.forEach((item) => {
        const data = item.data();
        const latitude = Number(data.latitude);
        const longitude = Number(data.longitude);
        if (data.isDeleted === true || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return;
        }

        const creatorName = `${data.firstname ?? user.Firstname ?? ""} ${data.lastname ?? user.Lastname ?? ""}`.trim();
        const createdAt = data.deviceRecordedAt ?? data.createdAt ?? null;
        rows.push({
          name: String(data.clientName ?? data.label ?? "Client"),
          type: String(data.type ?? "Non defini"),
          userLabel: creatorName || username,
          phone: String(data.phone ?? data.clientPhone ?? ""),
          wilaya: String(data.wilaya ?? ""),
          commune: String(data.commune ?? ""),
          latitude,
          longitude,
          createdAt,
          sortTime: data.sortTime ?? createdAt,
        });
      });
    }

    rows.sort((a, b) => {
      const aDate = a.sortTime?.toDate?.()?.getTime?.() ?? 0;
      const bDate = b.sortTime?.toDate?.()?.getTime?.() ?? 0;
      return bDate - aDate;
    });
    clientRows = rows;
    renderClientsTypeFilter();
    renderClientsTable(false);
  } catch (error) {
    els.clientsSummary.textContent = "Erreur lecture clients";
    els.clientsTable.innerHTML = `<tr><td colspan="9">Erreur Firebase : ${escapeHtml(error.message)}</td></tr>`;
  }
}

// Normalisation pour la recherche sans distinction d'accents
function normalizeClientSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function renderClientsTable(isLoading = false) {

  els.clientsTable.innerHTML = "";

  if (isLoading) {
    els.clientsSummary.textContent = "Chargement...";
    els.clientsTable.innerHTML =
      `<tr><td colspan="9">Chargement des clients...</td></tr>`;
    return;
  }

  const search = normalizeClientSearch(
    els.clientsNameSearch?.value || ""
  );
  const selectedType =
    els.clientsTypeFilter?.value || "";

  // Filtrer les clients selon leur nom
  const visibleClients = clientRows.filter(client => {
    const matchesName = normalizeClientSearch(
      client.name
    ).includes(search);

    const matchesType =
      !selectedType || client.type === selectedType;

    return matchesName && matchesType;
  });

  
  els.clientsSummary.textContent =
    `${visibleClients.length} client(s)`;


  if (!clientRows.length) {
    els.clientsTable.innerHTML =
      `<tr><td colspan="9">Aucun client pointé.</td></tr>`;
    return;
  }

  if (!visibleClients.length) {
    els.clientsTable.innerHTML =
      `<tr><td colspan="9">Aucun client ne correspond à votre recherche.</td></tr>`;
    return;
  }

  visibleClients.forEach((client) => {

    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${escapeHtml(client.name)}</td>
      <td>${escapeHtml(client.type)}</td>
      <td>${escapeHtml(client.userLabel)}</td>
      <td>${escapeHtml(client.phone || "Non renseigné")}</td>
      <td>${escapeHtml(client.wilaya || "Non renseigné")}</td>
      <td>${escapeHtml(client.commune || "Non renseigné")}</td>
      <td>${client.latitude.toFixed(6)}</td>
      <td>${client.longitude.toFixed(6)}</td>
      <td>${escapeHtml(formatDateTime(client.createdAt))}</td>
    `;

    els.clientsTable.append(row);

  });
}


function exportClientsToExcel() {

  // Récupérer les filtres actuellement sélectionnés
  const search = normalizeClientSearch(
    els.clientsNameSearch?.value || ""
  );

  const selectedType =
    els.clientsTypeFilter?.value || "";

  // Reprendre exactement les critères du tableau affiché
  const visibleClients = clientRows.filter(client => {

    const matchesName = normalizeClientSearch(
      client.name
    ).includes(search);

    const matchesType =
      !selectedType || client.type === selectedType;

    return matchesName && matchesType;
  });

  // Vérifier qu'il existe des clients à exporter
  if (!visibleClients.length) {
    showToast("Aucun client à exporter selon les filtres");
    return;
  }

  // Préparer uniquement les clients visibles
  const rows = visibleClients.map((client) => `
    <tr>
      <td>${escapeHtml(client.name)}</td>
      <td>${escapeHtml(client.type)}</td>
      <td>${escapeHtml(client.userLabel)}</td>
      <td style="mso-number-format:'\@';">
        ${client.phone
          ? `&#39;${escapeHtml(String(client.phone).trim())}`
          : "Non renseigné"}
      </td>
      <td>${escapeHtml(client.wilaya || "Non renseigné")}</td>
      <td>${escapeHtml(client.commune || "Non renseigné")}</td>
      <td>${client.latitude.toFixed(6)}</td>
      <td>${client.longitude.toFixed(6)}</td>
      <td>${escapeHtml(formatDateTime(client.createdAt))}</td>
    </tr>
  `).join("");

  const html = `
    <html>
      <head><meta charset="UTF-8"></head>
      <body>
        <table border="1">
          <thead>
            <tr>
              <th>Nom</th>
              <th>Type</th>
              <th>Utilisateur</th>
              <th>Téléphone client</th>
              <th>Wilaya</th>
              <th>Commune</th>
              <th>Latitude</th>
              <th>Longitude</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </body>
    </html>
  `;

  const blob = new Blob(["\ufeff", html], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "clients_pointes.xls";

  document.body.append(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);

  showToast(
    `${visibleClients.length} client(s) exporté(s) avec succès`
  );
}


function renderReportsUserFilter() {
  const selected = els.reportsUserFilter.value;
  els.reportsUserFilter.innerHTML = `<option value="">Tous les utilisateurs</option>`;
  users.forEach((user) => {
    const username = user.username ?? user.id;
    const option = document.createElement("option");
    option.value = username;
    option.textContent = userLabel(user);
    els.reportsUserFilter.append(option);
  });
  if (selected && users.some((user) => (user.username ?? user.id) === selected)) {
    els.reportsUserFilter.value = selected;
  }
}

function renderDailyVisitsUserFilter() {
  const selected = els.dailyVisitsUserFilter.value;

  els.dailyVisitsUserFilter.innerHTML =
    `<option value="">Tous les utilisateurs</option>`;

  users.forEach((user) => {
    const username = user.username ?? user.id;

    const option = document.createElement("option");
    option.value = username;
    option.textContent = userLabel(user);

    els.dailyVisitsUserFilter.append(option);
  });

  if (selected && users.some(
    user => (user.username ?? user.id) === selected
  )) {
    els.dailyVisitsUserFilter.value = selected;
  }
}


// ================= GAMMES BON D'ACHAT =================

const GAMME_ACHAT_OPTIONS = [
  "Concept Zyttria",
  "Shofu",
  "Résine AKRODENT et ELEGOO",
  "Turbine Senda",
  "Fils de suture VMG",
  "Diadent Endodontie",
  "Imprimante 3D ELEGOO",
  "Fauteuil dentaire",
  "Denco Endodontie",
  "SIA Orthodontie"
];

function normalizeGamme(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// Affichage de toutes les gammes avec une croix
// devant celles achetées par le client.


function renderBonAchatCell(report) {
  const bonAchat = String(report.bonAchat || "Non").trim();
  const montant = Number(
    String(report.totalBonAchat ?? 0)
      .replace(/\s/g, "")
      .replace(",", ".")
  ) || 0;

  const montantFormate = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2
  }).format(montant);

  const achatEffectue = bonAchat === "Oui";

  return `
    <div class="bon-achat-compact">
      <span class="bon-achat-status ${achatEffectue ? "oui" : "non"}">
        ${achatEffectue ? "OUI" : "NON"}
      </span>

      <strong class="bon-achat-montant">
        ${montantFormate} DA
      </strong>
    </div>
  `;
}



async function loadAllReports() {
  reportRows = [];
  renderReportsTable(true);

  try {
    const selectedUsername = els.reportsUserFilter.value;
    const selectedDate = els.reportsDateFilter.value;
    const constraints = [limit(1000)];
    if (selectedUsername) {
      constraints.unshift(where("username", "==", selectedUsername));
    }
    const snapshot = await getDocs(query(collection(db, "daily_reports"), ...constraints));

    reportRows = snapshot.docs.flatMap((item) => {
      const data = item.data();
      const reportDate = data.reportDate ?? data.createdAt ?? null;
      if (selectedDate && toDateInputValue(reportDate) !== selectedDate) {
        return [];
      }
      const currentUser = users.find(
        (user) => user.username === data.username
      );

      const base = {
        id: item.id,
        userFullName: String(
          data.userFullName ??
          `${data.firstname ?? ""} ${data.lastname ?? ""}`.trim()
        ),
        username: String(data.username ?? ""),
        userPhone: String(
          data.userPhone || currentUser?.phone || ""
        ),
        reportDate,
      };

      const visits = Array.isArray(data.visits) && data.visits.length ? data.visits : [{
        clientName: data.clientName,
        clientType: data.clientType,
        activityType: data.activityType,
        phone: data.phone,
        wilaya: data.wilaya,
        commune: data.commune,
        interestedProducts: data.interestedProducts,
        bonAchat: data.bonAchat,
        gammesAchetees: data.gammesAchetees,
        totalBonAchat: data.totalBonAchat,
        observation: data.observation,
      }];
      return visits.map((visit, index) => {
        const activities = Array.isArray(visit.activityTypes)
          ? visit.activityTypes
          : String(visit.activityType || "")
              .split(",")
              .map(value => value.trim());

        const totalRecouvrement = Number(
          String(visit.totalRecouvrement ?? 0)
            .replace(/\s/g, "")
            .replace(",", ".")
        ) || 0;

        return {
          ...base,
          visitNumber: index + 1,
          visitsCount: visits.length,

          clientName: String(visit.clientName ?? ""),
          clientType: String(visit.clientType ?? ""),

          clientSource: String(visit.clientSource ?? ""),
          noVisit: visit.noVisit === true,

          activityType: activities.join(", "),
          hasRecouvrement: activities.includes("Recouvrement"),
          totalRecouvrement,

          phone: String(visit.phone ?? ""),
          wilaya: String(visit.wilaya ?? ""),
          commune: String(visit.commune ?? ""),

          interestedProducts: String(visit.interestedProducts ?? ""),
          bonAchat: String(visit.bonAchat ?? ""),

          gammesAchetees: Array.isArray(visit.gammesAchetees)
            ? visit.gammesAchetees.map(normalizeGamme)
            : [],

          totalBonAchat: Number(
            String(visit.totalBonAchat ?? 0)
              .replace(/\s/g, "")
              .replace(",", ".")
          ) || 0,

          observation: String(visit.observation ?? "")
        };
      });
    });

    reportRows.sort((a, b) => {
      const aDate = a.reportDate?.toDate?.()?.getTime?.() ?? 0;
      const bDate = b.reportDate?.toDate?.()?.getTime?.() ?? 0;
      return bDate - aDate;
    });
    renderReportsTable(false);
  } catch (error) {
    els.reportsSummary.textContent = "Erreur lecture rapports";
    els.reportsTable.innerHTML = `<tr><td colspan="13">Erreur Firebase : ${escapeHtml(error.message)}</td></tr>`;
  }
}


async function loadDailyVisits() {
  dailyVisitRows = [];
  renderDailyVisitsTable(true);

  try {
    if (!els.dailyVisitsDateFilter.value) {
      els.dailyVisitsDateFilter.value = todayInputValue();
    }

    const selectedDate = els.dailyVisitsDateFilter.value;
    const selectedUsername = els.dailyVisitsUserFilter.value;

    const selectedUsers = selectedUsername
      ? users.filter(u => (u.username ?? u.id) === selectedUsername)
      : users;

    const startDate = new Date(`${selectedDate}T00:00:00`);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    const results = await Promise.all(
      selectedUsers.map(async (user) => {
        const username = user.username ?? user.id;

        const visitsRef = collection(
          db,
          "users",
          username,
          "client_visits"
        );

        const visitsQuery = query(
          visitsRef,
          where("visitedAt", ">=", startDate),
          where("visitedAt", "<", endDate),
          orderBy("visitedAt", "desc"),
          limit(500)
        );

        const [visitsSnapshot, locationsSnapshot] = await Promise.all([
          getDocs(visitsQuery),
          getDocs(query(
            collection(db, "users", username, "locations"),
            limit(1000)
          ))
        ]);

        const locationsMap = new Map();

        locationsSnapshot.docs.forEach(doc => {
          locationsMap.set(doc.id, doc.data());
        });

        return visitsSnapshot.docs.map(doc => {
          const data = doc.data();

          const visitedAt =
            data.visitedAt?.toDate?.() ??
            data.createdAt?.toDate?.() ??
            null;

          const client = locationsMap.get(data.clientId) ?? {};

          return {
            id: doc.id,

            clientName: data.clientName ?? "",
            clientType: data.clientType ?? "",

            // Priorité aux informations enregistrées dans la visite
            // Sinon récupération depuis la fiche du client
            wilaya: data.wilaya ?? client.wilaya ?? client.wilayaName ?? "",
            commune: data.commune ?? client.commune ?? client.communeName ?? "",

            username: data.username ?? username,
            visitedAt
          };
        });
      })
    );

    dailyVisitRows = results.flat();

    dailyVisitRows.sort((a, b) =>
      (b.visitedAt?.getTime() ?? 0) -
      (a.visitedAt?.getTime() ?? 0)
    );

    renderDailyVisitsTable(false);

  } catch (error) {
    console.error("Erreur chargement visites :", error);

    els.dailyVisitsSummary.textContent = "Erreur de chargement";

    els.dailyVisitsTable.innerHTML = `
      <tr>
        <td colspan="6">
          Erreur Firebase : ${escapeHtml(error.message)}
        </td>
      </tr>
    `;
  }
}

function renderDailyVisitsTable(isLoading = false) {
  els.dailyVisitsTable.innerHTML = "";

  els.dailyVisitsSummary.textContent = isLoading
    ? "Chargement des visites..."
    : `${dailyVisitRows.length} visite(s) trouvée(s)`;

  if (isLoading) {
    els.dailyVisitsTable.innerHTML = `
      <tr><td colspan="6">Chargement...</td></tr>
    `;
    return;
  }

  if (!dailyVisitRows.length) {
    els.dailyVisitsTable.innerHTML = `
      <tr>
        <td colspan="6">Aucune visite pour cette sélection.</td>
      </tr>
    `;
    return;
  }

  dailyVisitRows.forEach(visit => {
    const date = visit.visitedAt;

    const dateText = date
      ? date.toLocaleDateString("fr-FR")
      : "";

    const timeText = date
      ? date.toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit"
        })
      : "";

    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${escapeHtml(visit.clientName)}</td>
      <td>${escapeHtml(visit.clientType)}</td>
      <td>${escapeHtml(visit.wilaya)}</td>
      <td>${escapeHtml(visit.commune)}</td>
      <td>${escapeHtml(dateText)}</td>
      <td>${escapeHtml(timeText)}</td>
    `;

    els.dailyVisitsTable.appendChild(row);
  });
}

function renderReportsTable(isLoading = false) {
  els.reportsTable.innerHTML = "";
  const reportGroups = groupReportsById(reportRows);
  els.reportsSummary.textContent = isLoading
    ? "Chargement..."
    : `${reportGroups.length} rapport${reportGroups.length > 1 ? "s" : ""} / ${reportRows.length} client${reportRows.length > 1 ? "s" : ""}`;

  if (isLoading) {
    els.reportsTable.innerHTML = `<tr><td colspan="13">Chargement des rapports...</td></tr>`;
    return;
  }

  if (!reportRows.length) {
    els.reportsTable.innerHTML = `<tr><td colspan="13">Aucun rapport journalier.</td></tr>`;
    return;
  }

  
  reportGroups.forEach((group) => {
    const report = group.rows[0];
    const multipleVisits = group.rows.length > 1;
    const rowSpan = group.rows.length;

    group.rows.forEach((item, index) => {
      const row = document.createElement("tr");

      row.className = multipleVisits
        ? "report-visit-row"
        : "";

      if (multipleVisits && index === 0) {
        row.classList.add("report-visit-first");
      }

      if (multipleVisits && index === rowSpan - 1) {
        row.classList.add("report-visit-last");
      }

      const sharedCells = index === 0 ? `
        <td rowspan="${rowSpan}" class="report-shared-cell">
          ${escapeHtml(formatDateOnly(report.reportDate))}
        </td>
        <td rowspan="${rowSpan}" class="report-shared-cell">
          ${escapeHtml(report.userFullName)}
        </td>
      ` : "";

      const actionCell = index === 0 ? `
        <td rowspan="${rowSpan}" class="report-shared-cell">
          <div class="row-actions">
            <button class="edit-button" data-action="excel">Excel</button>
            <button class="pdf-button" data-action="pdf">PDF</button>
            <button class="delete-button" data-action="delete">Supprimer</button>
          </div>
        </td>
      ` : "";

      row.innerHTML = `
        ${sharedCells}

        <td>
          ${
            item.noVisit || item.clientSource === "no_visit"
              ? `<span class="client-status no-visit">NO VISITE</span>`
              : item.clientSource === "pointage"
                ? `<span class="client-status visited">VISITE</span>`
                : ""
          }
          <strong>${escapeHtml(item.clientName)}</strong>
        </td>
        <td>${escapeHtml(item.clientType)}</td>
        <td>${escapeHtml(item.activityType)}</td>
        <td>${escapeHtml(item.phone)}</td>
        <td>${escapeHtml(item.wilaya)}</td>
        <td>${escapeHtml(item.commune)}</td>

        <td class="report-visit-content">
          ${escapeHtml(item.interestedProducts || "").replace(/\r\n|\r|\n/g, "<br>")}
        </td>

        <td class="report-visit-content">
          ${renderBonAchatCell(item)}
        </td>
        <td class="recouvrement-cell">
          ${
            item.hasRecouvrement && item.totalRecouvrement > 0
              ? `<span class="recouvrement-yes">
                  Oui — ${new Intl.NumberFormat("fr-FR")
                    .format(item.totalRecouvrement)} DA
                </span>`
              : `<span class="recouvrement-no">Non</span>`
          }
        </td>

        <td class="report-visit-content observation-cell">
          ${escapeHtml(item.observation || "").replace(/\r\n|\r|\n/g, "<br>")}
        </td>

        ${actionCell}
      `;

      if (index === 0) {
        row.querySelector('[data-action="excel"]')
          .addEventListener("click", () => exportReportToExcel(report.id));

        row.querySelector('[data-action="pdf"]')
          .addEventListener("click", () => exportReportToPdf(report.id));

        row.querySelector('[data-action="delete"]')
          .addEventListener("click", () => deleteReport(report));
      }

      els.reportsTable.append(row);
    });
  });

}

function groupReportsById(rows) {
  const mapById = new Map();
  rows.forEach((row) => {
    if (!mapById.has(row.id)) {
      mapById.set(row.id, []);
    }
    mapById.get(row.id).push(row);
  });
  return Array.from(mapById.entries()).map(([id, groupedRows]) => ({
    id,
    rows: groupedRows,
  }));
}

function toDateInputValue(value) {
  const date = value?.toDate?.() ?? value;
  if (!(date instanceof Date)) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

async function getReportLogoDataUrl() {
  return REPORT_LOGO_DATA_URL;
}


function renderPurchaseExport(report) {
  const purchased = new Set(
    Array.isArray(report.gammesAchetees)
      ? report.gammesAchetees.map(normalizeGamme)
      : []
  );

  const amount = Number(report.totalBonAchat) || 0;

  const rows = GAMME_ACHAT_OPTIONS.map(gamme => `
    <tr>
      <td>${escapeHtml(gamme)}</td>
      <td style="text-align:center;color:#15803d;font-weight:bold">
        ${report.bonAchat === "Oui" && purchased.has(normalizeGamme(gamme)) ? "✕" : "—"}
      </td>
    </tr>
  `).join("");

  return `
    <div style="font-size:11px;min-width:210px">
      <p><strong>Bon d'achat :</strong>
        ${escapeHtml(report.bonAchat || "Non renseigné")}
      </p>
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr>
            <th>Gamme</th>
            <th>Achat</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-weight:bold;color:#087443">
        TOTAL : ${new Intl.NumberFormat("fr-FR").format(amount)} DA
      </p>
    </div>
  `;
}




async function exportReportsToExcel(
  rows = reportRows,
  filename = "rapports_journaliers.xlsx"
) {
  if (!rows.length) {
    showToast("Aucun rapport à exporter");
    return;
  }

  if (typeof window.ExcelJS === "undefined") {
    showToast("La bibliothèque ExcelJS n'est pas chargée");
    return;
  }

  const workbook = new window.ExcelJS.Workbook();

  workbook.creator = "Supervisor Web";
  workbook.subject = "Rapports journaliers";
  workbook.created = new Date();

  const moneyFormat = '#,##0.00 "DA"';

  const colors = {
    navy: "172B4D",
    blue: "DBEAFE",
    white: "FFFFFF",
    border: "CBD5E1",
    green: "15803D",
    lightGreen: "DCFCE7",
    orange: "B45309",
    lightOrange: "FEF3C7",
    grey: "64748B",
    lightGrey: "F1F5F9"
  };

  const formatMoney = value =>
    Number(value || 0);

  // Regrouper les rapports par date
  const groupedReports = new Map();

  rows.forEach(report => {
    const dateKey =
      toDateInputValue(report.reportDate) || "date_inconnue";

    if (!groupedReports.has(dateKey)) {
      groupedReports.set(dateKey, []);
    }

    groupedReports.get(dateKey).push(report);
  });

  // Traiter chaque date dans une feuille indépendante
  for (const [dateKey, reports] of groupedReports) {

    const meta = buildReportMeta(reports);

    const safeDate = dateKey === "date_inconnue"
      ? "Date inconnue"
      : formatDateOnly(reports[0].reportDate);

    const sheetName = dateKey
      .replace(/[\\/?*[\]:]/g, "-")
      .substring(0, 31);

    const worksheet = workbook.addWorksheet(sheetName);

    // Largeur des colonnes
    worksheet.columns = [
      { width: 29 }, // Client
      { width: 22 }, // Type client
      { width: 27 }, // Activité
      { width: 17 }, // Téléphone
      { width: 17 }, // Wilaya
      { width: 17 }, // Commune
      { width: 32 }, // Produits intéressés
      { width: 15 }, // Bon achat
      { width: 29 }, // Gamme
      { width: 12 }, // Achat
      { width: 19 }, // Total achat
      { width: 23 }, // Recouvrement
      { width: 35 }  // Observation
    ];

    // Titre principal
    worksheet.mergeCells("A1:M1");

    const title = worksheet.getCell("A1");
    title.value = "RAPPORT JOURNALIER DE LA TOURNÉE COMMERCIALE";
    title.font = {
      name: "Arial",
      size: 18,
      bold: true,
      color: { argb: colors.white }
    };
    title.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: colors.navy }
    };
    title.alignment = {
      horizontal: "center",
      vertical: "middle"
    };
    worksheet.getRow(1).height = 38;

    // Informations utilisateur
    const information = [
      ["Utilisateur", meta.userFullName],
      ["Username", meta.username],
      ["Téléphone", meta.userPhone],
      ["Date du rapport", safeDate]
    ];

    information.forEach((item, index) => {
      const rowNumber = index + 2;

      worksheet.mergeCells(`A${rowNumber}:B${rowNumber}`);
      worksheet.mergeCells(`C${rowNumber}:M${rowNumber}`);

      const label = worksheet.getCell(`A${rowNumber}`);
      label.value = item[0];
      label.font = { bold: true, color: { argb: colors.navy } };
      label.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colors.blue }
      };

      const value = worksheet.getCell(`C${rowNumber}`);
      value.value = item[1] || "";
      value.font = { bold: true };
      value.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colors.lightGrey }
      };

      [label, value].forEach(cell => {
        cell.alignment = {
          vertical: "middle",
          horizontal: "left"
        };
        cell.border = {
          bottom: { style: "thin", color: { argb: colors.border } }
        };
      });

      worksheet.getRow(rowNumber).height = 24;
    });

    // En-têtes du tableau
    const headerRow = 7;

    const headers = [
      "Client",
      "Type client",
      "Activité",
      "Téléphone",
      "Wilaya",
      "Commune",
      "Produits intéressés",
      "Bon d'achat",
      "Gamme",
      "Achat",
      "TOTAL BON D'ACHAT",
      "Recouvrement",
      "Observation"
    ];

    worksheet.getRow(headerRow).values = headers;
    worksheet.getRow(headerRow).height = 32;

    worksheet.getRow(headerRow).eachCell(cell => {
      cell.font = {
        name: "Arial",
        bold: true,
        color: { argb: colors.white },
        size: 10
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colors.navy }
      };

      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true
      };

      cell.border = {
        top: { style: "medium", color: { argb: colors.navy } },
        bottom: { style: "medium", color: { argb: colors.navy } },
        left: { style: "thin", color: { argb: colors.white } },
        right: { style: "thin", color: { argb: colors.white } }
      };
    });

    let currentRow = headerRow + 1;

    let dailyPurchaseTotal = 0;
    let dailyRecoveryTotal = 0;

    // Une visite = un bloc de gammes détaillées
    for (const report of reports) {

      const firstRow = currentRow;
      const lastRow = firstRow + GAMME_ACHAT_OPTIONS.length - 1;

      const clientStatus =
        report.noVisit || report.clientSource === "no_visit"
          ? "NO VISITE — "
          : report.clientSource === "pointage"
            ? "VISITE — "
            : "";

      const purchaseDone =
        String(report.bonAchat || "").trim() === "Oui";

      const purchaseAmount = formatMoney(report.totalBonAchat);
      const recoveryAmount = formatMoney(report.totalRecouvrement);

      const purchased = new Set(
        Array.isArray(report.gammesAchetees)
          ? report.gammesAchetees.map(normalizeGamme)
          : []
      );

      dailyPurchaseTotal += purchaseAmount;

      if (report.hasRecouvrement) {
        dailyRecoveryTotal += recoveryAmount;
      }

      // Colonnes fusionnées verticalement
      const mergedColumns = [
        { col: 1, value: clientStatus + (report.clientName || "") },
        { col: 2, value: report.clientType || "" },
        { col: 3, value: report.activityType || "" },
        { col: 4, value: String(report.phone || "").trim() },
        { col: 5, value: report.wilaya || "" },
        { col: 6, value: report.commune || "" },
        { col: 7, value: report.interestedProducts || "" },
        { col: 8, value: purchaseDone ? "OUI" : "NON" },
        { col: 11, value: purchaseAmount },
        {
          col: 12,
          value: report.hasRecouvrement && recoveryAmount > 0
            ? `Oui — ${new Intl.NumberFormat("fr-FR").format(recoveryAmount)} DA`
            : "Non"
        },
        { col: 13, value: report.observation || "" }
      ];

      mergedColumns.forEach(item => {

        worksheet.mergeCells(
          firstRow,
          item.col,
          lastRow,
          item.col
        );

        const cell = worksheet.getCell(firstRow, item.col);
        cell.value = item.value;

        if (item.col === 4) {
          cell.numFmt = "@";
        }

        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true
        };

        cell.font = {
          name: "Arial",
          size: 10,
          color: { argb: colors.navy }
        };

        if (item.col === 1) {
          cell.font = {
            name: "Arial",
            size: 11,
            bold: true,
            color: {
              argb: clientStatus.startsWith("VISITE")
                ? colors.green
                : clientStatus.startsWith("NO VISITE")
                  ? colors.orange
                  : colors.navy
            }
          };
        }

        if (item.col === 8) {
          cell.font = {
            bold: true,
            color: {
              argb: purchaseDone ? colors.green : colors.grey
            }
          };
        }

        if (item.col === 11) {
          cell.numFmt = moneyFormat;
          cell.font = {
            bold: true,
            color: { argb: colors.green }
          };
        }

        if (item.col === 12) {
          cell.font = {
            bold: true,
            color: {
              argb: report.hasRecouvrement && recoveryAmount > 0
                ? colors.green
                : colors.grey
            }
          };
        }

        // Style des cellules fusionnées
        for (let r = firstRow; r <= lastRow; r++) {
          const currentCell = worksheet.getCell(r, item.col);

          currentCell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: {
              argb: reports.indexOf(report) % 2 === 0
                ? colors.white
                : colors.lightGrey
            }
          };

          currentCell.border = {
            left: { style: "thin", color: { argb: colors.border } },
            right: { style: "thin", color: { argb: colors.border } },
            top: r === firstRow
              ? { style: "thin", color: { argb: colors.border } }
              : undefined,
            bottom: r === lastRow
              ? { style: "thin", color: { argb: colors.border } }
              : undefined
          };
        }
      });

      // Tableau détaillé des gammes achetées
      GAMME_ACHAT_OPTIONS.forEach((gamme, index) => {

        const rowNumber = firstRow + index;
        const isPurchased =
          purchaseDone && purchased.has(normalizeGamme(gamme));

        const gammeCell = worksheet.getCell(rowNumber, 9);
        const checkCell = worksheet.getCell(rowNumber, 10);

        gammeCell.value = gamme;
        checkCell.value = isPurchased ? "✕" : "—";

        [gammeCell, checkCell].forEach(cell => {
          cell.font = {
            name: "Arial",
            size: 10,
            bold: isPurchased
          };

          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: {
              argb: isPurchased ? colors.lightGreen : colors.white
            }
          };

          cell.alignment = {
            horizontal: "center",
            vertical: "middle",
            wrapText: true
          };

          cell.border = {
            top: { style: "thin", color: { argb: colors.border } },
            bottom: { style: "thin", color: { argb: colors.border } },
            left: { style: "thin", color: { argb: colors.border } },
            right: { style: "thin", color: { argb: colors.border } }
          };
        });

        checkCell.font = {
          name: "Arial",
          size: 13,
          bold: true,
          color: {
            argb: isPurchased ? colors.green : colors.grey
          }
        };

        worksheet.getRow(rowNumber).height = 24;
      });

      // Séparation entre les clients
      for (let c = 1; c <= 13; c++) {
        worksheet.getCell(lastRow, c).border = {
          ...worksheet.getCell(lastRow, c).border,
          bottom: {
            style: "medium",
            color: { argb: colors.navy }
          }
        };
      }

      currentRow = lastRow + 1;
    }

    // Totaux journaliers
    currentRow += 1;

    worksheet.mergeCells(
      currentRow, 1,
      currentRow, 10
    );

    const purchaseLabel = worksheet.getCell(currentRow, 1);
    purchaseLabel.value = "TOTAL DES BONS D'ACHAT JOURNALIERS";
    purchaseLabel.font = {
      bold: true,
      color: { argb: colors.white }
    };

    const purchaseTotalCell = worksheet.getCell(currentRow, 11);
    purchaseTotalCell.value = dailyPurchaseTotal;
    purchaseTotalCell.numFmt = moneyFormat;

    worksheet.getCell(currentRow, 12).value =
      "TOTAL RECOUVREMENT JOURNALIER";

    worksheet.getCell(currentRow, 13).value = dailyRecoveryTotal;
    worksheet.getCell(currentRow, 13).numFmt = moneyFormat;

    for (let c = 1; c <= 13; c++) {
      const cell = worksheet.getCell(currentRow, c);

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colors.navy }
      };

      cell.font = {
        bold: true,
        color: { argb: colors.white },
        size: 10
      };

      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true
      };

      cell.border = {
        top: { style: "medium", color: { argb: colors.navy } },
        bottom: { style: "medium", color: { argb: colors.navy } }
      };
    }

    worksheet.getRow(currentRow).height = 34;

    // Présentation et impression
    worksheet.views = [{
      state: "frozen",
      ySplit: headerRow,
      xSplit: 0
    }];

    worksheet.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9
    };

    worksheet.pageSetup.margins = {
      left: 0.25,
      right: 0.25,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2
    };
  }

  // Télécharger le classeur
  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob(
    [buffer],
    {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename.replace(/\.xls$/i, ".xlsx");

  document.body.append(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);

  showToast(
    `${groupedReports.size} feuille(s) Excel exportée(s) avec succès`
  );
}



function exportReportToExcel(reportId) {
  exportReportsToExcel(
    reportRows.filter((report) => report.id === reportId),
    `rapport_journalier_${reportId}.xlsx`
  );
}

function exportReportToPdf(reportId) {
  const rows = reportRows.filter((report) => report.id === reportId);
  if (!rows.length) {
    showToast("Rapport introuvable");
    return;
  }
  const html = buildPrintableReportHtml(rows);
  const win = window.open("", "_blank", "width=1100,height=800");
  if (!win) {
    showToast("Popup bloquee par le navigateur");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}


function buildReportMeta(rows) {
  const userNames = new Set(
    rows.map(r => r.userFullName || "").filter(Boolean)
  );

  const usernames = new Set(
    rows.map(r => r.username || "").filter(Boolean)
  );

  const phones = new Set(
    rows.map(r => r.userPhone || "").filter(Boolean)
  );

  const dates = new Set(
    rows.map(r => formatDateOnly(r.reportDate)).filter(Boolean)
  );

  return {
    userFullName: userNames.size === 1
      ? [...userNames][0] : "Tous les utilisateurs",

    username: usernames.size === 1
      ? [...usernames][0] : "Plusieurs usernames",

    userPhone: phones.size === 1
      ? [...phones][0]
      : phones.size > 1
        ? "Plusieurs numéros"
        : "Non renseigné",

    reportDate: dates.size === 1
      ? [...dates][0] : "Plusieurs dates",
  };
}



function buildPrintableReportHtml(rows) {
  const meta = buildReportMeta(rows);

  const bodyRows = rows.map(report => `
    <tr>
      <td>${escapeHtml(report.clientName)}</td>
      <td>${escapeHtml(report.clientType)}</td>
      <td>${escapeHtml(report.activityType)}</td>
      <td>${escapeHtml(report.phone)}</td>
      <td>${escapeHtml(report.wilaya)}</td>
      <td>${escapeHtml(report.commune)}</td>
      <td>${escapeHtml(report.interestedProducts)}</td>
      <td>${escapeHtml(report.observation)}</td>
    </tr>
  `).join("");

  const purchases = rows.map(report => `
    <section class="purchase">
      <h3>${escapeHtml(report.clientName)}</h3>
      <p>Bon d'achat :
        <strong>${escapeHtml(report.bonAchat || "Non renseigné")}</strong>
      </p>
      ${renderPurchaseExport(report)}
    </section>
  `).join("");

  return `
  <!DOCTYPE html>
  <html lang="fr">
  <head>
    <meta charset="UTF-8">
    <title>Rapport commercial</title>
    <style>
      @page {size:A4 landscape;margin:12mm}
      body {font-family:Arial;color:#172033;font-size:11px}
      header {
        background:#172b4d;color:white;padding:18px;
        border-bottom:5px solid #e57b18;
      }
      h1 {font-size:21px;margin:0}
      
      .meta {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 12px;
        margin: 18px 0;
      }

      .meta div {
        background: #f1f5f9;
        padding: 14px;
        border: 1px solid #cbd5e1;
        border-radius: 5px;
        font-size: 16px;
        font-weight: bold;
        color: #172b4d;
      }

      table {width:100%;border-collapse:collapse;margin-bottom:18px}
      th {background:#172b4d;color:white}
      th,td {border:1px solid #cbd5e1;padding:7px;text-align:left}
      .purchase {
        border:1px solid #cbd5e1;padding:12px;
        margin:12px 0;break-inside:avoid;
      }
      .purchase h3 {color:#172b4d}
      .purchase table {width:100%;font-size:10px}
      .purchase table th {background:#eaf0f7;color:#172b4d}
      .purchase p {font-weight:bold}
      @media print {
        body {-webkit-print-color-adjust:exact;print-color-adjust:exact}
      }
    </style>
  </head>
  <body>
    <header>
      <h1>RAPPORT JOURNALIER DE LA TOURNEE COMMERCIALE</h1>
      <p>Suivi des visites et des bons d'achat</p>
    </header>

    
    <div class="meta">
      <div>
        Utilisateur :
        <strong>${escapeHtml(meta.userFullName)}</strong>
      </div>

      <div>
        Username :
        <strong>${escapeHtml(meta.username)}</strong>
      </div>

      <div>
        Téléphone :
        <strong>${escapeHtml(meta.userPhone)}</strong>
      </div>

      <div>
        Date :
        <strong>${escapeHtml(meta.reportDate)}</strong>
      </div>
    </div>


    <h2>1. Informations des visites</h2>
    <table>
      <thead>
        <tr>
          <th>Client</th><th>Type</th><th>Activité</th>
          <th>Téléphone</th><th>Wilaya</th><th>Commune</th>
          <th>Produits</th><th>Observation</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>

    <h2>2. Détail des bons d'achat</h2>
    ${purchases}
  </body>
  </html>
  `;
}


async function deleteReport(report) {
  const confirmed = window.confirm(`Supprimer le rapport du ${formatDateOnly(report.reportDate)} ?`);
  if (!confirmed) return;
  await deleteDoc(doc(db, "daily_reports", report.id));
  if (report.username) {
    await deleteDoc(doc(db, "users", report.username, "daily_reports", report.id));
  }
  await loadAllReports();
  showToast("Rapport supprime");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
    return entities[char];
  });
}

function openUserModal(user = null) {
  els.userForm.reset();
  els.editingUsername.value = user?.username ?? "";
  els.userModalTitle.textContent = user ? "Edit user" : "Create user";
  els.firstName.value = user?.Firstname ?? "";
  els.lastName.value = user?.Lastname ?? "";
  els.userPhone.value = user?.phone ?? "";
  els.username.value = user?.username ?? "";
  els.password.value = user?.password ?? "";
  els.commercialType.value = user?.commercialType ?? "terrain";
  els.userModal.showModal();
}

async function saveUser(event) {
  event.preventDefault();

  const editingUsername = els.editingUsername.value.trim();
  const username = els.username.value.trim();
  const userData = {
    Firstname: els.firstName.value.trim(),
    Lastname: els.lastName.value.trim(),
    phone: els.userPhone.value.trim(),
    username,
    password: els.password.value,
    commercialType: els.commercialType.value,
    isConnected: users.find((user) => user.username === editingUsername)?.isConnected ?? false,
    updatedAt: serverTimestamp(),
  };
  
  const userPhoneRegex = /^(0[567][0-9]{8}|02[0-9]{7})$/;

  if (!userPhoneRegex.test(userData.phone)) {
    showToast(
      "Téléphone invalide : mobile 05/06/07 (10 chiffres) ou fixe 02 (9 chiffres)"
    );
    return;
  }


  if (!userData.Firstname || !userData.Lastname || !userData.username || !userData.password) {
    showToast("Veuillez remplir tous les champs");
    return;
  }

  if (editingUsername && editingUsername !== username) {
    await deleteDoc(doc(db, "users", editingUsername));
  }

  await setDoc(doc(db, "users", username), userData, { merge: true });
  els.userModal.close();
  showToast("Utilisateur enregistre");
}

async function deleteUser(user) {
  const username = user.username ?? user.id;
  const confirmed = window.confirm(`Supprimer ${username} ?`);
  if (!confirmed) return;
  await deleteDoc(doc(db, "users", username));
  showToast("Utilisateur supprime");
}

function ensureMap() {
  if (map) return;

  map = L.map("map", { zoomControl: true }).setView([36.7538, 3.0588], 13);
  L.tileLayer(`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${GEOAPIFY_KEY}`, {
    maxZoom: 20,
    attribution: "Geoapify | OpenStreetMap contributors",
  }).addTo(map);
  healthcareLayer = L.layerGroup().addTo(map);
  pinnedPlacesLayer = L.layerGroup().addTo(map);
}

function clearRouteLayers() {
  animationTimer && window.clearInterval(animationTimer);
  animationTimer = null;
  animationPoints = [];
  animationIndex = 0;
  animationPaused = false;
  routeLine?.remove();
  animatedRouteLine?.remove();
  currentMarker?.remove();
  routePointsLayer?.remove();
  routeLine = null;
  animatedRouteLine = null;
  currentMarker = null;
  routePointsLayer = null;
  updateAnimationButton();
}

function updateAnimationButton() {
  if (!els.pauseRoute) return;
  const hasAnimation = animationPoints.length > 0 && animationIndex < animationPoints.length;
  els.pauseRoute.disabled = !hasAnimation;
  els.pauseRoute.innerHTML = `<span aria-hidden="true">${animationPaused ? "â–¶" : "â…¡"}</span>`;
  els.pauseRoute.title = animationPaused ? "Resume animation" : "Pause animation";
  els.pauseRoute.setAttribute("aria-label", animationPaused ? "Resume animation" : "Pause animation");
}

function toggleRouteAnimation() {
  if (!animationPoints.length || animationIndex >= animationPoints.length) return;
  animationPaused = !animationPaused;
  updateAnimationButton();
}

async function toggleMapFullscreen() {
  const isNativeFullscreen = document.fullscreenElement === els.mapShell;

  if (isNativeFullscreen || mapExpanded) {
    if (isNativeFullscreen) {
      await document.exitFullscreen();
    }
    setMapExpanded(false);
    return;
  }

  try {
    await els.mapShell.requestFullscreen();
  } catch (error) {
    setMapExpanded(true);
  }
  window.setTimeout(() => map?.invalidateSize(), 120);
}

function updateFullscreenButton() {
  const isFull = document.fullscreenElement === els.mapShell || mapExpanded;
  els.fullscreenMap.innerHTML = `<span aria-hidden="true">${isFull ? "Ã—" : "â›¶"}</span>`;
  els.fullscreenMap.title = isFull ? "Exit full screen" : "Full screen";
  els.fullscreenMap.setAttribute("aria-label", isFull ? "Exit full screen" : "Full screen");
  window.setTimeout(() => map?.invalidateSize(), 80);
}

function setMapExpanded(expanded) {
  mapExpanded = expanded;
  els.mapShell.classList.toggle("is-expanded", expanded);
  document.body.classList.toggle("map-expanded", expanded);
  updateFullscreenButton();
}

async function loadHealthcarePlaces(lat, lon) {
  const params = new URLSearchParams({
    categories: [
      "healthcare.dentist",
      "healthcare.clinic_or_praxis",
      "healthcare.hospital",
      "healthcare.pharmacy",
      "healthcare.laboratory",
    ].join(","),
    filter: `circle:${lon},${lat},30000`,
    bias: `proximity:${lon},${lat}`,
    limit: "100",
    apiKey: GEOAPIFY_KEY,
  });

  const response = await fetch(`https://api.geoapify.com/v2/places?${params}`);
  if (!response.ok) return;

  const data = await response.json();
  healthcareLayer.clearLayers();
  const seen = new Set();

  for (const feature of data.features ?? []) {
    const props = feature.properties ?? {};
    const placeLat = Number(props.lat);
    const placeLon = Number(props.lon);
    if (!Number.isFinite(placeLat) || !Number.isFinite(placeLon)) continue;

    const key = props.place_id ?? `${placeLat},${placeLon}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isDental = String(props.categories ?? "").includes("dentist");
    const title = props.name || (isDental ? "Cabinet dentaire" : "Etablissement medical");
    L.circleMarker([placeLat, placeLon], {
      radius: isDental ? 7 : 6,
      color: isDental ? "#7c3aed" : "#0f766e",
      fillColor: isDental ? "#a78bfa" : "#2dd4bf",
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(`<strong>${escapeHtml(title)}</strong><br>${escapeHtml(props.formatted ?? "")}`)
      .addTo(healthcareLayer);
  }
}

async function loadUserPinnedPlaces(selectedUser) {

  function getUserMarkerColor(userId) {
    const colors = [
      "#e53935", // Rouge
      "#1565c0", // Bleu
      "#2e7d32", // Vert
      "#8e24aa", // Violet
      "#ef6c00", // Orange
      "#00838f", // Turquoise
      "#d81b60", // Rose
      "#5e35b1", // Indigo
      "#827717", // Olive
      "#6d4c41", // Marron
      "#3949ab", // Bleu foncé
      "#00897b"  // Vert turquoise
    ];

    const key = String(userId || "unknown");
    let hash = 0;

    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }

    return colors[hash % colors.length];
  }

  if (!pinnedPlacesLayer) return [];

  pinnedPlacesLayer.clearLayers();
  const latLngs = [];
  const selectedClientUser = els.mapClientUserFilter.value;

  const allUserIds = users
    .map((user) => user.username ?? user.id)
    .filter(Boolean);

  const userIds = selectedClientUser
    ? allUserIds.filter((id) => id === selectedClientUser)
    : allUserIds;

  for (const userId of userIds) {
    const user = users.find((item) => (item.username ?? item.id) === userId) ?? {};
    const placesQuery = query(
      collection(db, "users", userId, "locations"),
      where("isManualPlace", "==", true),
      limit(200)
    );
    const snapshot = await getDocs(placesQuery);

    snapshot.docs
      .map((item) => item.data())
      .filter((data) => data.isDeleted !== true)
      .filter((data) => Number.isFinite(Number(data.latitude)) && Number.isFinite(Number(data.longitude)))
      .forEach((data) => {
      const lat = Number(data.latitude);
      const lon = Number(data.longitude);
      latLngs.push([lat, lon]);
      const label = data.label || "Point";
      const type = data.type || "Lieu";
      const creatorName = `${data.firstname ?? user.Firstname ?? ""} ${data.lastname ?? user.Lastname ?? ""}`.trim();
      const username = data.username ?? userId;
      const createdBy = creatorName || username;
      const popupHtml = `
        <strong>Client : ${escapeHtml(label)}</strong><br>
        Type : ${escapeHtml(type)}<br>
        Cree par : ${escapeHtml(createdBy)}<br>
        Username : ${escapeHtml(username)}<br>
        Date/time : ${escapeHtml(formatDateTime(data.createdAt ?? data.deviceRecordedAt))}<br>
        Latitude : ${lat.toFixed(6)}<br>
        Longitude : ${lon.toFixed(6)}
      `;

      const markerColor = getUserMarkerColor(userId);

      L.circleMarker([lat, lon], {
        radius: 9,
        color: markerColor,
        fillColor: markerColor,
        fillOpacity: 0.95,
        weight: 3,
      })
        .bindTooltip(escapeHtml(label), {
          permanent: true,
          direction: "top",
          offset: [0, -10],
          className: "manual-place-label",
        })
        .bindPopup(popupHtml)
        .addTo(pinnedPlacesLayer);
    });
  }

  return latLngs;
}

async function getLastPosition() {
  const selectedUser = els.mapUserSelect.value;
  if (!selectedUser) {
    showToast("Select a user");
    return null;
  }

  clearRouteLayers();
  const locationsQuery = query(
    collection(db, "users", selectedUser, "locations"),
    orderBy("sortTime", "desc"),
    limit(25)
  );
  const snapshot = await getDocs(locationsQuery);

  const gpsDocs = snapshot.docs.filter((item) => item.data().isManualPlace !== true);

  if (!gpsDocs.length) {
    const pinnedLatLngs = await loadUserPinnedPlaces(selectedUser);
    if (pinnedLatLngs.length) {
      map.fitBounds(L.latLngBounds(pinnedLatLngs), { padding: [40, 40] });
      showToast("Clients pointes charges");
      return pinnedLatLngs[pinnedLatLngs.length - 1];
    }
    showToast("No GPS position available");
    return null;
  }

  const data = gpsDocs[0].data();
  const lat = Number(data.latitude);
  const lon = Number(data.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  currentMarker = L.marker([lat, lon]).addTo(map).bindPopup(`User : ${escapeHtml(selectedUser)}`);
  map.setView([lat, lon], 16);
  await loadHealthcarePlaces(lat, lon);
  await loadUserPinnedPlaces(selectedUser);
  return [lat, lon];
}

function startTracking() {
  ensureMap();
  stopTracking();
  getLastPosition();
  liveTimer = window.setInterval(getLastPosition, 5000);
  showToast("Tracking started");
}

function stopTracking() {
  if (liveTimer) {
    window.clearInterval(liveTimer);
    liveTimer = null;
  }
}

async function showFilteredRoute() {
  ensureMap();
  stopTracking();
  clearRouteLayers();

  const selectedUser = els.mapUserSelect.value;
  if (!selectedUser) {
    showToast("Select a user");
    return;
  }

  const date = els.historyDate.value;
  const startTime = els.historyStart.value || "00:00";
  const endTime = els.historyEnd.value || "23:59";
  const start = new Date(`${date}T${startTime}:00`);
  const end = new Date(`${date}T${endTime}:00`);

  if (!date || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    showToast("End time must be after start time");
    return;
  }

  const locationsQuery = query(
    collection(db, "users", selectedUser, "locations"),
    where("sortTime", ">=", start.getTime()),
    where("sortTime", "<=", end.getTime()),
    orderBy("sortTime")
  );

  const snapshot = await getDocs(locationsQuery);
  await loadUserPinnedPlaces(selectedUser);
  const points = snapshot.docs
    .map((item) => item.data())
    .filter((data) => data.isManualPlace !== true)
    .filter((data) => Number.isFinite(Number(data.latitude)) && Number.isFinite(Number(data.longitude)))
    .filter((data) => {
      const sortTime = Number(data.sortTime);
      return Number.isFinite(sortTime) && sortTime >= start.getTime() && sortTime <= end.getTime();
    })
    .map((data) => ({
      latLng: [Number(data.latitude), Number(data.longitude)],
      label: `${data.firstname ?? ""} ${data.lastname ?? ""}`.trim(),
      username: data.username ?? selectedUser,
      time: data.deviceRecordedAt,
      sortTime: Number(data.sortTime),
    }));

  if (!points.length) {
    showToast("No GPS points in this period");
    return;
  }

  showToast(`Route from ${startTime} to ${endTime}`);
  animateRoute(points);
}

function animateRoute(points) {
  clearRouteLayers();

  const allLatLngs = points.map((point) => point.latLng);
  animatedRouteLine = L.polyline([], { color: "#2563eb", weight: 5 }).addTo(map);
  routePointsLayer = L.layerGroup().addTo(map);
  animationPoints = points;
  animationIndex = 0;
  animationPaused = false;
  updateAnimationButton();

  map.fitBounds(L.latLngBounds(allLatLngs), { padding: [40, 40] });

  animationTimer = window.setInterval(() => {
    if (animationPaused) return;

    if (animationIndex >= animationPoints.length) {
      window.clearInterval(animationTimer);
      animationTimer = null;
      updateAnimationButton();
      return;
    }

    const point = animationPoints[animationIndex];
    animatedRouteLine.addLatLng(point.latLng);
    addRoutePointMarker(point, animationIndex, animationPoints.length);
    currentMarker?.remove();
    currentMarker = L.marker(point.latLng)
      .addTo(map)
      .bindPopup(
        `<strong>${escapeHtml(point.label || point.username)}</strong><br>${escapeHtml(point.username)}<br>${escapeHtml(formatDateTime(point.time))}`
      );
    animationIndex += 1;
    updateAnimationButton();
  }, 90);
}

function addRoutePointMarker(point, pointIndex, totalPoints) {
  const isFirst = pointIndex === 0;
  const isLast = pointIndex === totalPoints - 1;
  const color = isFirst ? "#12805c" : isLast ? "#d3342f" : "#2563eb";
  const label = isFirst ? "Depart" : isLast ? "Arrivee" : `Point ${pointIndex + 1}`;
  const popupHtml = `
    <strong>${escapeHtml(label)}</strong><br>
    User : ${escapeHtml(point.label || point.username)}<br>
    Username : ${escapeHtml(point.username)}<br>
    Date/time : ${escapeHtml(formatDateTime(point.time))}<br>
    Latitude : ${point.latLng[0].toFixed(6)}<br>
    Longitude : ${point.latLng[1].toFixed(6)}
  `;

  L.circleMarker(point.latLng, {
    radius: isFirst || isLast ? 8 : 5,
    color,
    fillColor: color,
    fillOpacity: 0.92,
    weight: 2,
  })
    .bindPopup(popupHtml)
    .addTo(routePointsLayer);
}

els.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = document.querySelector("#admin-email").value.trim();
  const password = document.querySelector("#admin-password").value;

  signInWithEmailAndPassword(auth, email, password)
    .then(() => {
      els.loginForm.reset();
      els.loginError.textContent = "";
    })
    .catch((error) => {
      els.loginError.textContent = firebaseAuthErrorMessage(error.code);
    });
});

function firebaseAuthErrorMessage(code) {
  const messages = {
    "auth/invalid-email": "Email invalide.",
    "auth/user-disabled": "Ce compte est desactive.",
    "auth/user-not-found": "Compte superviseur introuvable.",
    "auth/wrong-password": "Mot de passe incorrect.",
    "auth/invalid-credential": "Email ou mot de passe incorrect.",
    "auth/too-many-requests": "Trop de tentatives. Reessayez plus tard.",
  };

  return messages[code] ?? "Connexion impossible. Verifiez les identifiants.";
}

onAuthStateChanged(auth, (user) => {
  if (user) {
    els.loginError.textContent = "";
    showDashboard();
  } else {
    showLogin();
  }
});

els.logoutButton.addEventListener("click", () => {
  logout().catch((error) => showToast(`Logout error: ${error.message}`));
});
els.refreshUsers.addEventListener("click", refreshUsersOnce);
els.openUserModal.addEventListener("click", () => openUserModal());
els.cancelUser.addEventListener("click", () => els.userModal.close());
els.userForm.addEventListener("submit", saveUser);
els.refreshClients.addEventListener("click", loadAllClients);
els.exportClients.addEventListener("click", exportClientsToExcel);
els.clientsUserFilter.addEventListener("change", loadAllClients);
els.clientsTypeFilter?.addEventListener("change", () => {
  renderClientsTable(false);
});
els.clientsNameSearch?.addEventListener("input", () => {
  renderClientsTable(false);
});
els.refreshReports.addEventListener("click", loadAllReports);
els.exportReports.addEventListener("click", () => exportReportsToExcel());
els.reportsUserFilter.addEventListener("change", loadAllReports);
els.reportsDateFilter.addEventListener("change", loadAllReports);
// VISITES JOURNALIÈRES
els.refreshDailyVisits.addEventListener("click", loadDailyVisits);

els.dailyVisitsUserFilter.addEventListener(
  "change",
  loadDailyVisits
);

els.dailyVisitsDateFilter.addEventListener(
  "change",
  loadDailyVisits
);
els.fullscreenMap.addEventListener("click", () => {
  toggleMapFullscreen().catch((error) => showToast(`Full screen error: ${error.message}`));
});
document.addEventListener("fullscreenchange", updateFullscreenButton);

els.mapClientUserFilter.addEventListener("change", () => {
  loadUserPinnedPlaces();
});

els.navButtons.forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

document.querySelectorAll("[data-view-target]").forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.viewTarget));
});

// ==========================================
// EVENEMENTS ZONING COMMERCIAL
// ==========================================

// Actualiser le zoning
els.refreshZoning?.addEventListener("click", () => {
  loadZoningData();
});

// Enregistrer les affectations des communes
els.saveZoningCommunes?.addEventListener("click", () => {
  saveZoningCommunes();
});
// Enregistrer les affectations des utilisateurs
els.saveZoningUsers?.addEventListener("click", () => {
  saveZoningUsers();
});

// Filtres commerciaux
els.applyZoningFilters?.addEventListener("click", () => {
  renderZoningResults();
});

els.zoningZoneFilter?.addEventListener("change", () => {
  renderZoningResults();
});

els.zoningUserFilter?.addEventListener("change", () => {
  renderZoningResults();
});
// Recherche dynamique par commune d'Alger
els.zoningCommuneFilter?.addEventListener("input", () => {

  updateZoningCommuneSuggestions();

  renderZoningResults();

});

els.zoningCommuneFilter?.addEventListener("change", () => {
  renderZoningResults();
});

els.zoningDateFrom?.addEventListener("change", () => {
  renderZoningResults();
});

els.zoningDateTo?.addEventListener("change", () => {
  renderZoningResults();
});

// Réinitialiser tous les filtres
els.resetZoningFilters?.addEventListener("click", () => {
  els.zoningZoneFilter.value = "";
  els.zoningUserFilter.value = "";
  els.zoningDateFrom.value = "";
  els.zoningDateTo.value = "";
  if (els.zoningCommuneFilter) {
    els.zoningCommuneFilter.value = "";
  }
  const datalist = document.getElementById(
    "zoning-communes-options"
  );
  if (datalist) {
    datalist.innerHTML = "";
  }
  renderZoningResults();
});

// ==========================================
// EVENEMENTS ANALYSE CLIENTÈLE
// ==========================================

els.analysisUserFilter?.addEventListener("change", () => {
  renderClientAnalysis();
});

els.analysisTypeFilter?.addEventListener("change", () => {
  renderClientAnalysis();
});

els.analysisDateFrom?.addEventListener("change", () => {
  renderClientAnalysis();
});

els.analysisDateTo?.addEventListener("change", () => {
  renderClientAnalysis();
});

els.refreshClientAnalysis?.addEventListener("click", () => {
  loadClientAnalysis();
});

els.resetClientAnalysis?.addEventListener("click", () => {
  els.analysisUserFilter.value = "";
  els.analysisTypeFilter.value = "";
  els.analysisDateFrom.value = "";
  els.analysisDateTo.value = "";

  renderClientAnalysis();
});
els.exportClientAnalysisPdf?.addEventListener("click", () => {
  exportClientAnalysisPdf();
});
