const state = {
  user: null,
  history: [],
  analysis: null,
  authMode: "register",
  activeHistoryId: null
};

const form = document.getElementById("analyzer-form");
const bookInput = document.getElementById("book-input");
const analyzeButton = document.getElementById("analyze-button");
const loadingState = document.getElementById("loading-state");
const errorMessage = document.getElementById("error-message");
const resultTitle = document.getElementById("result-title");
const resultMeta = document.getElementById("result-meta");
const resultSubmeta = document.getElementById("result-submeta");
const saveStatusBadge = document.getElementById("save-status-badge");
const soulContent = document.getElementById("soul-content");
const architectContent = document.getElementById("architect-content");
const pulseContent = document.getElementById("pulse-content");
const historyList = document.getElementById("history-list");
const historyEmpty = document.getElementById("history-empty");
const historyCountBadge = document.getElementById("history-count-badge");
const userChip = document.getElementById("user-chip");
const userChipText = document.getElementById("user-chip-text");
const guestPanel = document.getElementById("guest-panel");
const memberPanel = document.getElementById("member-panel");
const memberName = document.getElementById("member-name");
const memberEmail = document.getElementById("member-email");
const memberAvatar = document.getElementById("member-avatar");
const exportMdButton = document.getElementById("export-md-button");
const exportJsonButton = document.getElementById("export-json-button");
const exportTxtButton = document.getElementById("export-txt-button");
const exampleButtons = document.querySelectorAll(".example-button");

const authModal = document.getElementById("auth-modal");
const authForm = document.getElementById("auth-form");
const authTitle = document.getElementById("auth-title");
const authSubtitle = document.getElementById("auth-subtitle");
const authKicker = document.getElementById("auth-kicker");
const authSubmitButton = document.getElementById("auth-submit-button");
const authToggleButton = document.getElementById("auth-toggle-button");
const authErrorMessage = document.getElementById("auth-error-message");
const authName = document.getElementById("auth-name");
const authEmail = document.getElementById("auth-email");
const authPassword = document.getElementById("auth-password");
const nameFieldGroup = document.getElementById("name-field-group");

const openAuthButton = document.getElementById("open-auth-button");
const registerButton = document.getElementById("register-button");
const loginButton = document.getElementById("login-button");
const logoutButton = document.getElementById("logout-button");
const refreshHistoryButton = document.getElementById("refresh-history-button");

const placeholders = {
  soul: "The book's content, emotional charge, and human impact will appear here.",
  architect: "The author's biographical and philosophical fingerprint will appear here.",
  pulse: "The social proof, public discourse, and tensions around the work will appear here."
};

initializeApp();

function initializeApp() {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await analyzeBook(bookInput.value.trim());
  });

  exampleButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      const book = button.dataset.book || "";
      bookInput.value = book;
      await analyzeBook(book);
    });
  });

  openAuthButton.addEventListener("click", () => openAuthModal("login"));
  registerButton.addEventListener("click", () => openAuthModal("register"));
  loginButton.addEventListener("click", () => openAuthModal("login"));
  logoutButton.addEventListener("click", handleLogout);
  refreshHistoryButton.addEventListener("click", loadHistory);
  authToggleButton.addEventListener("click", toggleAuthMode);

  authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitAuth();
  });

  authModal.addEventListener("click", (event) => {
    const target = event.target;

    if (target instanceof HTMLElement && target.dataset.closeModal === "true") {
      closeAuthModal();
    }
  });

  historyList.addEventListener("click", async (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    const openId = target.dataset.historyOpen;
    const exportId = target.dataset.historyExport;
    const deleteId = target.dataset.historyDelete;

    if (openId) {
      await openHistoryEntry(openId);
      return;
    }

    if (exportId) {
      exportHistoryEntry(exportId);
      return;
    }

    if (deleteId) {
      await deleteHistoryEntry(deleteId);
    }
  });

  exportMdButton.addEventListener("click", () => exportCurrentAnalysis("md"));
  exportJsonButton.addEventListener("click", () => exportCurrentAnalysis("json"));
  exportTxtButton.addEventListener("click", () => exportCurrentAnalysis("txt"));

  setAuthMode("register");
  resetResults();
  void hydrateSession();
}

async function hydrateSession() {
  try {
    const response = await fetch("/auth/session");
    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload) {
      throw new Error("Unable to restore the user session.");
    }

    state.user = payload.user;
    updateAuthUi();

    if (state.user) {
      await loadHistory();
    } else {
      renderHistory([]);
    }
  } catch (error) {
    state.user = null;
    updateAuthUi();
    renderHistory([]);
  }
}

async function analyzeBook(bookTitle) {
  if (!bookTitle) {
    showError("Please enter a book title before requesting an analysis.");
    resetResults();
    return;
  }

  showError("");
  setLoading(true);
  resultTitle.textContent = "Preparing analysis";
  resultMeta.textContent = "The response usually arrives in a few seconds.";
  resultSubmeta.textContent = state.user
    ? "If generation succeeds, this entry will be saved in your vault."
    : "Sign in if you want this result to be saved to your account.";

  try {
    const response = await fetch("/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ bookTitle })
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload) {
      throw new Error((payload && payload.error) || "Unable to generate the analysis right now.");
    }

    renderAnalysis(payload, { source: "live" });

    if (state.user) {
      await loadHistory();
    }
  } catch (error) {
    resetResults();
    showError(error.message || "Something went wrong while generating the analysis.");
  } finally {
    setLoading(false);
  }
}

function renderAnalysis(payload, options = {}) {
  const sections = payload.sections || {};

  state.analysis = {
    title: payload.title || "Deep Book Analysis",
    analysis: payload.analysis || "",
    sections: {
      soul: sections.soul || "",
      architect: sections.architect || "",
      pulse: sections.pulse || ""
    },
    generatedAt: payload.generatedAt || new Date().toISOString(),
    model: payload.model || "the configured AI model",
    provider: payload.provider || "unknown",
    historyId: payload.historyId || null
  };

  state.activeHistoryId = payload.historyId || null;

  resultTitle.textContent = state.analysis.title;
  resultMeta.textContent = `Generated ${formatDate(state.analysis.generatedAt)} using ${state.analysis.model}.`;

  if (options.source === "history") {
    resultSubmeta.textContent =
      state.analysis.provider === "demo"
        ? "Loaded from your saved vault. This entry was created in demo mode."
        : "Loaded from your saved vault.";
  } else if (payload.provider === "demo") {
    resultSubmeta.textContent = payload.savedToHistory
      ? "Demo mode is active. This sample-style analysis was also saved to your vault."
      : "Demo mode is active. This sample-style analysis is designed for product showcasing.";
  } else if (payload.savedToHistory) {
    resultSubmeta.textContent = "Saved automatically to your account vault.";
  } else {
    resultSubmeta.textContent = "Guest result. Sign in to save future analyses.";
  }

  setPanelContent(soulContent, state.analysis.sections.soul || "No content was generated for this section.");
  setPanelContent(
    architectContent,
    state.analysis.sections.architect || "No content was generated for this section."
  );
  setPanelContent(
    pulseContent,
    state.analysis.sections.pulse || "No content was generated for this section."
  );

  if (payload.provider === "demo") {
    saveStatusBadge.textContent = payload.savedToHistory ? "Demo saved" : "Demo mode";
  } else {
    saveStatusBadge.textContent = payload.savedToHistory ? "Saved to vault" : "Guest session";
  }
  enableExportButtons(true);
  renderHistory(state.history);
}

function resetResults() {
  state.analysis = null;
  state.activeHistoryId = null;
  resultTitle.textContent = "Awaiting your next book";
  resultMeta.textContent = "The analysis will appear here.";
  resultSubmeta.textContent = state.user
    ? "Saved analyses will appear in your vault."
    : "Sign in to save every entry automatically.";
  saveStatusBadge.textContent = state.user ? "Vault ready" : "Guest session";
  restorePlaceholder(soulContent, placeholders.soul);
  restorePlaceholder(architectContent, placeholders.architect);
  restorePlaceholder(pulseContent, placeholders.pulse);
  enableExportButtons(false);
  renderHistory(state.history);
}

function setPanelContent(element, markdown) {
  element.classList.remove("placeholder-content");
  element.innerHTML = markdownToHtml(markdown);
}

function restorePlaceholder(element, text) {
  element.classList.add("placeholder-content");
  element.textContent = text;
}

function setLoading(isLoading) {
  loadingState.classList.toggle("hidden", !isLoading);
  analyzeButton.disabled = isLoading;
  analyzeButton.textContent = isLoading ? "Analyzing..." : "Analyze Book";
}

function showError(message) {
  errorMessage.textContent = message;
}

function openAuthModal(mode) {
  setAuthMode(mode);
  authErrorMessage.textContent = "";
  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
  authForm.reset();
  authErrorMessage.textContent = "";
}

function toggleAuthMode() {
  setAuthMode(state.authMode === "register" ? "login" : "register");
}

function setAuthMode(mode) {
  state.authMode = mode;
  const isRegister = mode === "register";

  authKicker.textContent = isRegister ? "Account Access" : "Welcome Back";
  authTitle.textContent = isRegister ? "Create your reading vault" : "Sign in to your vault";
  authSubtitle.textContent = isRegister
    ? "Save analyses to a private archive and export them when you need them."
    : "Return to your saved analyses and continue building your library.";
  authSubmitButton.textContent = isRegister ? "Create Account" : "Log In";
  authToggleButton.textContent = isRegister
    ? "Already have an account? Log in"
    : "Need a new account? Create one";
  nameFieldGroup.classList.toggle("hidden", !isRegister);
  authName.required = isRegister;
  authPassword.autocomplete = isRegister ? "new-password" : "current-password";
}

async function submitAuth() {
  const endpoint = state.authMode === "register" ? "/auth/register" : "/auth/login";
  const payload = {
    name: authName.value.trim(),
    email: authEmail.value.trim(),
    password: authPassword.value
  };

  authErrorMessage.textContent = "";
  authSubmitButton.disabled = true;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data) {
      throw new Error((data && data.error) || "Authentication failed.");
    }

    state.user = data.user;
    updateAuthUi();
    closeAuthModal();
    await loadHistory();
    saveStatusBadge.textContent = "Vault ready";
    resultSubmeta.textContent = state.analysis
      ? "Future analyses will now save automatically to your account."
      : "Your account is ready. New analyses will save automatically.";
  } catch (error) {
    authErrorMessage.textContent = error.message || "Authentication failed.";
  } finally {
    authSubmitButton.disabled = false;
  }
}

async function handleLogout() {
  try {
    await fetch("/auth/logout", { method: "POST" });
  } finally {
    state.user = null;
    state.history = [];
    updateAuthUi();
    renderHistory([]);
    saveStatusBadge.textContent = "Guest session";
    if (!state.analysis) {
      resultSubmeta.textContent = "Sign in to save every entry automatically.";
    }
  }
}

function updateAuthUi() {
  const hasUser = Boolean(state.user);

  guestPanel.classList.toggle("hidden", hasUser);
  memberPanel.classList.toggle("hidden", !hasUser);
  openAuthButton.classList.toggle("hidden", hasUser);
  userChip.classList.toggle("user-chip-member", hasUser);
  userChip.classList.toggle("user-chip-guest", !hasUser);
  userChipText.textContent = hasUser ? `Signed in as ${state.user.name}` : "Guest mode";

  if (hasUser) {
    memberName.textContent = state.user.name;
    memberEmail.textContent = state.user.email;
    memberAvatar.textContent = getInitials(state.user.name);
  }
}

async function loadHistory() {
  if (!state.user) {
    renderHistory([]);
    return;
  }

  try {
    const response = await fetch("/history");
    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload) {
      throw new Error((payload && payload.error) || "Unable to load saved history.");
    }

    state.history = payload.items || [];
    renderHistory(state.history);
  } catch (error) {
    renderHistory([]);
  }
}

function renderHistory(items) {
  historyCountBadge.textContent = `${items.length} saved`;

  if (!state.user) {
    historyEmpty.classList.remove("hidden");
    historyEmpty.textContent = "Sign in to start building a searchable archive of your book analyses.";
    historyList.innerHTML = "";
    return;
  }

  if (!items.length) {
    historyEmpty.classList.remove("hidden");
    historyEmpty.textContent = "No saved analyses yet. Generate one to start your vault.";
    historyList.innerHTML = "";
    return;
  }

  historyEmpty.classList.add("hidden");
  historyList.innerHTML = items
    .map((item) => {
      const isActive = item.id === state.activeHistoryId ? " active" : "";

      return `
        <article class="history-item${isActive}">
          <div class="history-topline">
            <div>
              <p class="history-book">${escapeHtml(item.title)}</p>
              <p class="history-meta">${formatDate(item.createdAt)}</p>
            </div>
            <span class="mini-badge">${escapeHtml(item.model || "AI")}</span>
          </div>
          <p class="history-preview">${escapeHtml(item.excerpt || "Saved deep-dive analysis.")}</p>
          <div class="history-actions">
            <button class="history-action" data-history-open="${item.id}" type="button">Open</button>
            <button class="history-action" data-history-export="${item.id}" type="button">Export</button>
            <button class="history-action" data-history-delete="${item.id}" type="button">Delete</button>
          </div>
        </article>
      `;
    })
    .join("");
}

async function openHistoryEntry(id) {
  try {
    const response = await fetch(`/history/${encodeURIComponent(id)}`);
    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload) {
      throw new Error((payload && payload.error) || "Unable to load that saved analysis.");
    }

    renderAnalysis(payload, { source: "history" });
  } catch (error) {
    showError(error.message || "Unable to load that saved analysis.");
  }
}

function exportHistoryEntry(id) {
  window.location.href = `/history/${encodeURIComponent(id)}/export?format=md`;
}

async function deleteHistoryEntry(id) {
  const shouldDelete = window.confirm("Delete this saved analysis from your vault?");

  if (!shouldDelete) {
    return;
  }

  try {
    const response = await fetch(`/history/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload) {
      throw new Error((payload && payload.error) || "Unable to delete this saved analysis.");
    }

    state.history = state.history.filter((item) => item.id !== id);

    if (state.activeHistoryId === id) {
      state.activeHistoryId = null;
      if (state.analysis && state.analysis.historyId === id) {
        saveStatusBadge.textContent = state.user ? "Vault ready" : "Guest session";
      }
    }

    renderHistory(state.history);
  } catch (error) {
    showError(error.message || "Unable to delete this saved analysis.");
  }
}

function exportCurrentAnalysis(format) {
  if (!state.analysis) {
    return;
  }

  const fileSafeTitle = slugify(state.analysis.title || "deep-book-analysis");
  let mimeType = "text/plain;charset=utf-8";
  let content = state.analysis.analysis;
  let extension = "md";

  if (format === "json") {
    mimeType = "application/json;charset=utf-8";
    extension = "json";
    content = JSON.stringify(
      {
        title: state.analysis.title,
        generatedAt: state.analysis.generatedAt,
        model: state.analysis.model,
        sections: state.analysis.sections,
        analysis: state.analysis.analysis
      },
      null,
      2
    );
  } else if (format === "txt") {
    extension = "txt";
    content = [
      state.analysis.title,
      "",
      "Soul of the Book",
      stripMarkdown(state.analysis.sections.soul),
      "",
      "The Architect",
      stripMarkdown(state.analysis.sections.architect),
      "",
      "The Pulse",
      stripMarkdown(state.analysis.sections.pulse)
    ].join("\n");
  }

  downloadFile(`${fileSafeTitle}.${extension}`, content, mimeType);
}

function enableExportButtons(enabled) {
  exportMdButton.disabled = !enabled;
  exportJsonButton.disabled = !enabled;
  exportTxtButton.disabled = !enabled;
}

function markdownToHtml(markdown) {
  if (!markdown) {
    return "<p>No content available.</p>";
  }

  const lines = markdown.split(/\r?\n/);
  const htmlParts = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length) {
      htmlParts.push(`<ul>${listItems.join("")}</ul>`);
      listItems = [];
    }
  };

  lines.forEach((line) => {
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      return;
    }

    if (trimmed.startsWith("### ")) {
      flushList();
      htmlParts.push(`<h4>${formatInline(trimmed.slice(4))}</h4>`);
      return;
    }

    if (trimmed.startsWith("- ")) {
      listItems.push(`<li>${formatInline(trimmed.slice(2))}</li>`);
      return;
    }

    flushList();
    htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
  });

  flushList();

  return htmlParts.join("");
}

function formatInline(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function stripMarkdown(text) {
  return (text || "")
    .replace(/^###\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^- /gm, "• ")
    .trim();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(dateString) {
  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return "just now";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "deep-book-analysis";
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function getInitials(name) {
  const parts = String(name).trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "DB";
}
