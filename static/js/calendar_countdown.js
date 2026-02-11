const SCOPES = "https://www.googleapis.com/auth/calendar.readonly";
const DISCOVERY_DOCS = ["https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest"];

const els = {
  clientId: document.getElementById("google-client-id"),
  apiKey: document.getElementById("google-api-key"),
  calendarId: document.getElementById("calendar-id"),
  btnConnect: document.getElementById("btn-connect"),
  btnRefresh: document.getElementById("btn-refresh"),
  btnDisconnect: document.getElementById("btn-disconnect"),
  authStatusPill: document.getElementById("auth-status-pill"),
  meetingMessage: document.getElementById("meeting-message"),
  meetingTitle: document.getElementById("meeting-title"),
  meetingMeta: document.getElementById("meeting-meta"),
  meetingStatePill: document.getElementById("meeting-state-pill"),
  countDays: document.getElementById("count-days"),
  countHours: document.getElementById("count-hours"),
  countMinutes: document.getElementById("count-minutes"),
};

const state = {
  gapiReady: false,
  gisReady: false,
  tokenClient: null,
  nextMeeting: null,
  timerId: null,
};

function saveConfig() {
  localStorage.setItem("calendar_client_id", els.clientId.value.trim());
  localStorage.setItem("calendar_api_key", els.apiKey.value.trim());
  localStorage.setItem("calendar_id", els.calendarId.value.trim() || "primary");
}

function loadConfig() {
  els.clientId.value = localStorage.getItem("calendar_client_id") || "";
  els.apiKey.value = localStorage.getItem("calendar_api_key") || "";
  els.calendarId.value = localStorage.getItem("calendar_id") || "primary";
}

function setMessage(text, kind = "") {
  els.meetingMessage.textContent = text;
  els.meetingMessage.className = kind ? `alert ${kind}` : "alert";
}

function setPill(pill, label, type = "neutral") {
  pill.textContent = label;
  pill.className = `pill ${type}`;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function resetCountdown() {
  els.countDays.textContent = "0";
  els.countHours.textContent = "0";
  els.countMinutes.textContent = "0";
}

function clearTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
}

function renderCountdown() {
  if (!state.nextMeeting) {
    resetCountdown();
    return;
  }

  const now = new Date();
  const diffMs = state.nextMeeting.startAt.getTime() - now.getTime();

  if (diffMs <= 0) {
    clearTimer();
    els.countDays.textContent = "0";
    els.countHours.textContent = "00";
    els.countMinutes.textContent = "00";
    setPill(els.meetingStatePill, "En curso", "success");
    setMessage("Tu reunion esta comenzando ahora.", "success");
    return;
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  els.countDays.textContent = String(days);
  els.countHours.textContent = pad(hours);
  els.countMinutes.textContent = pad(minutes);
}

function startTimer() {
  clearTimer();
  renderCountdown();
  state.timerId = window.setInterval(renderCountdown, 1000);
}

function parseEventDate(eventStart) {
  if (eventStart.dateTime) {
    return new Date(eventStart.dateTime);
  }

  if (eventStart.date) {
    return new Date(`${eventStart.date}T00:00:00`);
  }

  return null;
}

async function fetchNextMeeting() {
  const calendarId = els.calendarId.value.trim() || "primary";

  saveConfig();
  setMessage("Buscando tu proxima reunion...");
  setPill(els.meetingStatePill, "Buscando", "accent");

  const response = await gapi.client.calendar.events.list({
    calendarId,
    timeMin: new Date().toISOString(),
    showDeleted: false,
    singleEvents: true,
    maxResults: 10,
    orderBy: "startTime",
  });

  const nowMs = Date.now();
  const nextEvent = (response.result.items || []).find((item) => {
    if (!item.start) {
      return false;
    }

    const start = parseEventDate(item.start);
    return start && start.getTime() > nowMs;
  });

  if (!nextEvent) {
    state.nextMeeting = null;
    clearTimer();
    resetCountdown();
    els.meetingTitle.textContent = "No hay reuniones proximas";
    els.meetingMeta.textContent = "No se encontro ningun evento futuro en el calendario seleccionado.";
    setPill(els.meetingStatePill, "Sin eventos", "warning");
    setMessage("No tienes reuniones futuras en este calendario.", "success");
    return;
  }

  const startAt = parseEventDate(nextEvent.start);
  const startLabel = startAt
    ? startAt.toLocaleString("es-ES", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Fecha invalida";

  state.nextMeeting = {
    title: nextEvent.summary || "Reunion sin titulo",
    startAt,
    link: nextEvent.htmlLink || "",
  };

  els.meetingTitle.textContent = state.nextMeeting.title;
  els.meetingMeta.textContent = `Empieza: ${startLabel}`;

  if (state.nextMeeting.link) {
    els.meetingMeta.innerHTML = `Empieza: ${startLabel} · <a href="${state.nextMeeting.link}" target="_blank" rel="noreferrer">Abrir en Calendar</a>`;
  }

  setPill(els.meetingStatePill, "Confirmada", "success");
  setMessage("Sincronizacion completada.", "success");
  startTimer();
}

function initializeGisClient() {
  const clientId = els.clientId.value.trim();

  state.tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: async (tokenResponse) => {
      if (tokenResponse.error) {
        setMessage("Google rechazo la autenticacion. Revisa Client ID y permisos.", "error");
        return;
      }

      setPill(els.authStatusPill, "Conectado", "success");
      els.btnRefresh.disabled = false;
      els.btnDisconnect.disabled = false;

      await fetchNextMeeting();
    },
  });

  state.gisReady = true;
}

async function initializeGoogleClient() {
  const apiKey = els.apiKey.value.trim();

  await gapi.client.init({
    apiKey,
    discoveryDocs: DISCOVERY_DOCS,
  });

  state.gapiReady = true;
}

function ensureGoogleScriptsLoaded() {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();

    const intervalId = window.setInterval(() => {
      const hasGapi = typeof window.gapi !== "undefined";
      const hasGoogleAccounts = typeof window.google !== "undefined" && window.google.accounts;

      if (hasGapi && hasGoogleAccounts) {
        window.clearInterval(intervalId);
        resolve();
      }

      if (Date.now() - startedAt > 15000) {
        window.clearInterval(intervalId);
        reject(new Error("No se pudieron cargar los scripts de Google."));
      }
    }, 150);
  });
}

async function connectGoogle() {
  const clientId = els.clientId.value.trim();
  const apiKey = els.apiKey.value.trim();

  if (!clientId || !apiKey) {
    setMessage("Completa Client ID y API key para continuar.", "error");
    return;
  }

  try {
    setMessage("Inicializando Google API...");
    setPill(els.authStatusPill, "Conectando", "accent");

    saveConfig();
    await ensureGoogleScriptsLoaded();

    await new Promise((resolve) => gapi.load("client", resolve));
    await initializeGoogleClient();
    initializeGisClient();

    const hasToken = Boolean(gapi.client.getToken());
    state.tokenClient.requestAccessToken({ prompt: hasToken ? "" : "consent" });
  } catch (error) {
    setPill(els.authStatusPill, "Error", "warning");
    setMessage(error.message || "No se pudo conectar con Google.", "error");
  }
}

function disconnectGoogle() {
  const token = gapi.client.getToken();
  if (token && window.google && window.google.accounts) {
    google.accounts.oauth2.revoke(token.access_token);
  }

  gapi.client.setToken("");
  state.nextMeeting = null;
  clearTimer();
  resetCountdown();
  els.meetingTitle.textContent = "Esperando conexion...";
  els.meetingMeta.textContent = "Conecta tu cuenta para ver tu proxima reunion.";

  els.btnRefresh.disabled = true;
  els.btnDisconnect.disabled = true;

  setPill(els.authStatusPill, "Sin conectar", "neutral");
  setPill(els.meetingStatePill, "Idle", "neutral");
  setMessage("Sesion cerrada.");
}

function bindEvents() {
  els.btnConnect.addEventListener("click", connectGoogle);
  els.btnRefresh.addEventListener("click", async () => {
    try {
      await fetchNextMeeting();
    } catch (error) {
      setMessage(error.message || "No se pudo actualizar el evento.", "error");
    }
  });

  els.btnDisconnect.addEventListener("click", disconnectGoogle);
}

function bootstrap() {
  loadConfig();
  bindEvents();
  resetCountdown();
}

bootstrap();
