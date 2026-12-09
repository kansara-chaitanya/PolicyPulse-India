/**
 * ============================================================================
 * CONFIGURATION
 * Paste your deployed Google Apps Script Web App (/exec) URL below.
 * See setup.md for step-by-step instructions.
 * ============================================================================
 */
const API_URL = "https://script.google.com/macros/s/AKfycbzIY4gbiCe90-F9Qe7MVGi2nAQ5myglAyWe4ohldvDFPNQ79xI4_tqqdvBcDzlWtAbzzw/exec";

const CACHE_KEY = "policypulse_policies_v1";
const SESSION_KEY = "policypulse_session_token";

// Application State
let policies = [];
let currentView = "dashboard";
let statusFilter = "ALL";
let categoryChartInstance = null;
let pipelineChartInstance = null;
let pendingDeleteId = null;

// DOM Elements
const pinOverlay = document.getElementById("pin-overlay");
const appShell = document.getElementById("app-shell");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin-input");
const pinError = document.getElementById("pin-error");
const pinSpinner = document.getElementById("pin-spinner");

// ============================================================================
// INITIALIZATION & PWA REGISTRATION
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { });
  }

  bindEvents();

  const savedToken = sessionStorage.getItem(SESSION_KEY);
  if (savedToken) {
    unlockApp(savedToken);
  }
});

function bindEvents() {
  // PIN Form
  pinForm.addEventListener("submit", handlePinSubmit);

  // Navigation
  document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Lock Buttons
  document.getElementById("lock-app-btn").addEventListener("click", lockApp);
  document.getElementById("mobile-lock-btn").addEventListener("click", lockApp);

  // Sync Button
  document.getElementById("sync-btn").addEventListener("click", () => fetchPolicies(true));

  // Add Policy Buttons
  document.getElementById("sidebar-add-btn").addEventListener("click", () => openDrawer());
  document.getElementById("header-add-btn").addEventListener("click", () => openDrawer());

  // Drawer Controls
  document.getElementById("close-drawer-btn").addEventListener("click", closeDrawer);
  document.getElementById("cancel-drawer-btn").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.getElementById("policy-form").addEventListener("submit", handleSavePolicy);

  // Search, Filters & Sort (0ms local filtering)
  document.getElementById("search-input").addEventListener("input", renderPoliciesView);
  document.getElementById("filter-type").addEventListener("change", renderPoliciesView);
  document.getElementById("filter-insurer").addEventListener("change", renderPoliciesView);
  document.getElementById("sort-select").addEventListener("change", renderPoliciesView);

  document.querySelectorAll(".status-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".status-pill").forEach((p) => {
        p.classList.remove("active-pill");
        p.classList.add("bg-slate-100", "text-slate-600");
      });
      pill.classList.add("active-pill");
      pill.classList.remove("bg-slate-100", "text-slate-600");
      statusFilter = pill.dataset.status;
      renderPoliciesView();
    });
  });

  // Delete Modal
  document.getElementById("cancel-delete-btn").addEventListener("click", closeDeleteModal);
  document.getElementById("confirm-delete-btn").addEventListener("click", confirmDeletePolicy);
}

// ============================================================================
// AUTHENTICATION / PIN LOCK
// ============================================================================
async function handlePinSubmit(e) {
  e.preventDefault();
  const pin = pinInput.value.trim();
  if (!pin) return;

  pinError.classList.add("hidden");
  pinSpinner.classList.remove("hidden");

  try {
    const res = await apiPost({ action: "verifyPin", pin });
    if (res.success) {
      sessionStorage.setItem(SESSION_KEY, res.token || pin);
      unlockApp(res.token || pin);
    } else {
      showPinError(res.message || "Incorrect PIN. Please try again.");
    }
  } catch (err) {
    showPinError("Connection failed. Check API_URL in app.js.");
  } finally {
    pinSpinner.classList.add("hidden");
  }
}

function showPinError(msg) {
  pinError.textContent = msg;
  pinError.classList.remove("hidden");
  pinInput.value = "";
  pinInput.focus();
}

function unlockApp() {
  pinOverlay.classList.add("opacity-0", "pointer-events-none");
  setTimeout(() => pinOverlay.classList.add("hidden"), 300);
  appShell.classList.remove("hidden");

  // Load cached data immediately for 0ms startup, then sync in background
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    try {
      policies = JSON.parse(cached);
      refreshAllViews();
    } catch (_) { }
  }
  fetchPolicies(false);
}

function lockApp() {
  sessionStorage.removeItem(SESSION_KEY);
  pinInput.value = "";
  pinOverlay.classList.remove("hidden", "opacity-0", "pointer-events-none");
  appShell.classList.add("hidden");
}

// ============================================================================
// API LAYER (text/plain POST to avoid CORS preflight with Google Apps Script)
// ============================================================================
async function apiPost(payload) {
  if (!API_URL || API_URL === "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL") {
    throw new Error("API_URL is not configured in app.js");
  }
  const token = sessionStorage.getItem(SESSION_KEY) || "";
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...payload, token })
  });
  return response.json();
}

async function fetchPolicies(showToastOnSuccess = false) {
  const syncIcon = document.getElementById("sync-icon");
  syncIcon.classList.add("spin-sync");

  try {
    const res = await apiPost({ action: "read" });
    if (res.success && Array.isArray(res.data)) {
      policies = res.data;
      localStorage.setItem(CACHE_KEY, JSON.stringify(policies));
      document.getElementById("last-synced-text").textContent =
        `Synced at ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
      refreshAllViews();
      if (showToastOnSuccess) showToast("Synced with Google Sheets", "success");
    } else {
      showToast(res.message || "Failed to load policies", "error");
    }
  } catch (err) {
    showToast("Offline or API_URL not configured", "warning");
  } finally {
    syncIcon.classList.remove("spin-sync");
  }
}

// ============================================================================
// VIEW NAVIGATION
// ============================================================================
function switchView(view) {
  currentView = view;
  document.getElementById("view-dashboard").classList.toggle("hidden", view !== "dashboard");
  document.getElementById("view-policies").classList.toggle("hidden", view !== "policies");
  document.getElementById("page-title").textContent =
    view === "dashboard" ? "Executive Dashboard" : "Policy Management";

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle("active-nav", active);
    btn.classList.toggle("text-slate-300", !active);
  });

  document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle("active-mobile-nav", active);
    btn.classList.toggle("text-slate-500", !active);
  });

  if (view === "dashboard") renderDashboard();
  else renderPoliciesView();
}

function refreshAllViews() {
  populateInsurerDropdown();
  renderDashboard();
  renderPoliciesView();
}

// ============================================================================
// HELPERS & FORMATTERS
// ============================================================================
function formatINR(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(num);
}

function getDaysUntilExpiry(expiryStr) {
  if (!expiryStr) return 9999;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryStr);
  exp.setHours(0, 0, 0, 0);
  return Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
}

function getPolicyStatus(expiryStr) {
  const days = getDaysUntilExpiry(expiryStr);
  if (days < 0) return { key: "EXPIRED", label: `Expired (${Math.abs(days)}d ago)`, badge: "badge-expired" };
  if (days === 0) return { key: "EXPIRING", label: "Expires Today", badge: "badge-expiring" };
  if (days <= 30) return { key: "EXPIRING", label: `In ${days}d`, badge: "badge-expiring" };
  return { key: "ACTIVE", label: "Active", badge: "badge-active" };
}

function buildWhatsAppLink(policy) {
  const phone = String(policy.Phone || "").replace(/\D/g, "");
  const days = getDaysUntilExpiry(policy.Expiry_Date);
  const statusText = days < 0 ? `expired on ${policy.Expiry_Date}` : `is due for renewal on ${policy.Expiry_Date}`;
  const msg = `Hello ${policy.Client_Name}, this is a gentle reminder that your ${policy.Insurer} ${policy.Policy_Type} policy (${policy.Policy_Number}) ${statusText}. Premium: ${formatINR(policy.Premium)}. Please let me know if you'd like me to process the renewal.`;
  return `https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`;
}

function populateInsurerDropdown() {
  const select = document.getElementById("filter-insurer");
  const current = select.value;
  const insurers = [...new Set(policies.map((p) => p.Insurer).filter(Boolean))].sort();
  select.innerHTML = `<option value="ALL">All Insurers</option>` +
    insurers.map((ins) => `<option value="${escapeHtml(ins)}">${escapeHtml(ins)}</option>`).join("");
  if (insurers.includes(current)) select.value = current;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ============================================================================
// DASHBOARD RENDERING & CHARTS
// ============================================================================
function renderDashboard() {
  let activeCount = 0;
  let totalPremium = 0;
  let expiringCount = 0;
  let overdueCount = 0;

  policies.forEach((p) => {
    const days = getDaysUntilExpiry(p.Expiry_Date);
    if (days < 0) {
      overdueCount++;
    } else {
      activeCount++;
      totalPremium += Number(p.Premium) || 0;
      if (days <= 30) expiringCount++;
    }
  });

  document.getElementById("kpi-active").textContent = activeCount;
  document.getElementById("kpi-premium").textContent = formatINR(totalPremium);
  document.getElementById("kpi-expiring").textContent = expiringCount;
  document.getElementById("kpi-overdue").textContent = overdueCount;

  renderCharts();
  renderUrgentList();
}

function renderCharts() {
  // 1. Policy Mix Doughnut Chart
  const categories = { Health: 0, "Life / Term": 0, Motor: 0, "Commercial / Other": 0 };
  policies.forEach((p) => {
    if (getDaysUntilExpiry(p.Expiry_Date) < 0) return;
    const t = p.Policy_Type;
    if (t === "Health") categories.Health++;
    else if (t === "Life" || t === "Term") categories["Life / Term"]++;
    else if (t === "Motor") categories.Motor++;
    else categories["Commercial / Other"]++;
  });

  const catCtx = document.getElementById("categoryChart").getContext("2d");
  if (categoryChartInstance) categoryChartInstance.destroy();
  categoryChartInstance = new Chart(catCtx, {
    type: "doughnut",
    data: {
      labels: Object.keys(categories),
      datasets: [{
        data: Object.values(categories),
        backgroundColor: ["#10B981", "#0F172A", "#F59E0B", "#64748B"],
        borderWidth: 0,
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 10, padding: 14, font: { size: 11, family: "Inter" } } }
      }
    }
  });

  // 2. Monthly Renewal Pipeline (Next 6 Months)
  const months = [];
  const counts = [];
  const now = new Date();
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const label = d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    months.push(label);
    const count = policies.filter((p) => {
      if (!p.Expiry_Date) return false;
      const exp = new Date(p.Expiry_Date);
      return exp.getMonth() === d.getMonth() && exp.getFullYear() === d.getFullYear();
    }).length;
    counts.push(count);
  }

  const pipeCtx = document.getElementById("pipelineChart").getContext("2d");
  if (pipelineChartInstance) pipelineChartInstance.destroy();
  pipelineChartInstance = new Chart(pipeCtx, {
    type: "bar",
    data: {
      labels: months,
      datasets: [{
        label: "Renewals Due",
        data: counts,
        backgroundColor: "#10B981",
        borderRadius: 8,
        barThickness: 28
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 11 } }, grid: { color: "#F1F5F9" } },
        x: { grid: { display: false }, ticks: { font: { size: 11 } } }
      }
    }
  });
}

function renderUrgentList() {
  const container = document.getElementById("urgent-list");
  const urgent = [...policies]
    .sort((a, b) => getDaysUntilExpiry(a.Expiry_Date) - getDaysUntilExpiry(b.Expiry_Date))
    .slice(0, 5);

  if (urgent.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-sm text-slate-400">No policies found. Click "Add New Policy" to get started.</div>`;
    return;
  }

  container.innerHTML = urgent.map((p) => {
    const st = getPolicyStatus(p.Expiry_Date);
    return `
      <div class="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-sm text-navy truncate">${escapeHtml(p.Client_Name)}</span>
            <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${st.badge}">${st.label}</span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(p.Insurer)} • ${escapeHtml(p.Policy_Type)} • ${formatINR(p.Premium)}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <a href="${buildWhatsAppLink(p)}" target="_blank" rel="noopener"
            class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition">
            WhatsApp Reminder
          </a>
          <button onclick="quickRenew('${escapeHtml(p.Policy_ID)}')"
            class="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition">
            Quick Renew (+1Y)
          </button>
        </div>
      </div>
    `;
  }).join("");
}

// ============================================================================
// POLICIES TABLE & MOBILE CARDS
// ============================================================================
function renderPoliciesView() {
  const query = document.getElementById("search-input").value.trim().toLowerCase();
  const typeFilter = document.getElementById("filter-type").value;
  const insurerFilter = document.getElementById("filter-insurer").value;
  const sortBy = document.getElementById("sort-select").value;

  let filtered = policies.filter((p) => {
    const matchesQuery = !query ||
      (p.Client_Name || "").toLowerCase().includes(query) ||
      (p.Phone || "").toLowerCase().includes(query) ||
      (p.Policy_Number || "").toLowerCase().includes(query) ||
      (p.Insurer || "").toLowerCase().includes(query);

    const matchesType = typeFilter === "ALL" || p.Policy_Type === typeFilter;
    const matchesInsurer = insurerFilter === "ALL" || p.Insurer === insurerFilter;
    const st = getPolicyStatus(p.Expiry_Date);
    const matchesStatus = statusFilter === "ALL" || st.key === statusFilter;

    return matchesQuery && matchesType && matchesInsurer && matchesStatus;
  });

  filtered.sort((a, b) => {
    if (sortBy === "expiry-asc") return getDaysUntilExpiry(a.Expiry_Date) - getDaysUntilExpiry(b.Expiry_Date);
    if (sortBy === "premium-desc") return (Number(b.Premium) || 0) - (Number(a.Premium) || 0);
    if (sortBy === "premium-asc") return (Number(a.Premium) || 0) - (Number(b.Premium) || 0);
    if (sortBy === "name-asc") return (a.Client_Name || "").localeCompare(b.Client_Name || "");
    return 0;
  });

  document.getElementById("results-count").textContent = `${filtered.length} ${filtered.length === 1 ? "policy" : "policies"}`;

  const tbody = document.getElementById("policies-table-body");
  const mobileGrid = document.getElementById("policies-mobile-grid");

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="px-6 py-10 text-center text-sm text-slate-400">No matching policies found.</td></tr>`;
    mobileGrid.innerHTML = `<div class="bg-white rounded-2xl p-8 text-center text-sm text-slate-400 border border-slate-200">No matching policies found.</div>`;
    return;
  }

  tbody.innerHTML = filtered.map((p) => {
    const st = getPolicyStatus(p.Expiry_Date);
    return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="px-5 py-3.5">
          <div class="font-semibold text-navy">${escapeHtml(p.Client_Name)}</div>
          <a href="tel:+91${escapeHtml(p.Phone)}" class="text-xs text-slate-500 hover:text-emerald-600">+91 ${escapeHtml(p.Phone)}</a>
        </td>
        <td class="px-4 py-3.5">
          <div class="font-medium text-slate-800">${escapeHtml(p.Policy_Number)}</div>
          <div class="text-xs text-slate-500">${escapeHtml(p.Insurer)}</div>
        </td>
        <td class="px-4 py-3.5 text-xs font-medium text-slate-600">${escapeHtml(p.Policy_Type)}</td>
        <td class="px-4 py-3.5 font-semibold text-navy">${formatINR(p.Premium)}</td>
        <td class="px-4 py-3.5 text-xs text-slate-600">${escapeHtml(p.Expiry_Date)}</td>
        <td class="px-4 py-3.5"><span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold ${st.badge}">${st.label}</span></td>
        <td class="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
          <a href="${buildWhatsAppLink(p)}" target="_blank" rel="noopener" class="inline-block rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">WA</a>
          <button onclick="openDrawer('${escapeHtml(p.Policy_ID)}')" class="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">Edit</button>
          <button onclick="openDeleteModal('${escapeHtml(p.Policy_ID)}')" class="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100">Del</button>
        </td>
      </tr>
    `;
  }).join("");

  mobileGrid.innerHTML = filtered.map((p) => {
    const st = getPolicyStatus(p.Expiry_Date);
    return `
      <div class="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="font-bold text-navy text-sm">${escapeHtml(p.Client_Name)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(p.Insurer)} • ${escapeHtml(p.Policy_Type)}</div>
          </div>
          <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${st.badge}">${st.label}</span>
        </div>
        <div class="flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
          <span>Pol: <strong>${escapeHtml(p.Policy_Number)}</strong></span>
          <span>Prem: <strong class="text-navy">${formatINR(p.Premium)}</strong></span>
        </div>
        <div class="flex items-center justify-between gap-2 pt-1">
          <div class="flex gap-2">
            <a href="tel:+91${escapeHtml(p.Phone)}" class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">Call</a>
            <a href="${buildWhatsAppLink(p)}" target="_blank" rel="noopener" class="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">WhatsApp</a>
          </div>
          <div class="flex gap-2">
            <button onclick="openDrawer('${escapeHtml(p.Policy_ID)}')" class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">Edit</button>
            <button onclick="openDeleteModal('${escapeHtml(p.Policy_ID)}')" class="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600">Delete</button>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

// ============================================================================
// CRUD OPERATIONS (OPTIMISTIC UI + BACKGROUND SYNC)
// ============================================================================
function openDrawer(policyId = null) {
  const form = document.getElementById("policy-form");
  form.reset();
  document.getElementById("field-id").value = "";
  document.getElementById("drawer-title").textContent = policyId ? "Edit Policy" : "Add New Policy";

  if (policyId) {
    const p = policies.find((item) => item.Policy_ID === policyId);
    if (p) {
      document.getElementById("field-id").value = p.Policy_ID;
      document.getElementById("field-client").value = p.Client_Name || "";
      document.getElementById("field-phone").value = p.Phone || "";
      document.getElementById("field-email").value = p.Email || "";
      document.getElementById("field-policy-no").value = p.Policy_Number || "";
      document.getElementById("field-insurer").value = p.Insurer || "";
      document.getElementById("field-type").value = p.Policy_Type || "Health";
      document.getElementById("field-frequency").value = p.Frequency || "Annual";
      document.getElementById("field-sum-assured").value = p.Sum_Assured || "";
      document.getElementById("field-premium").value = p.Premium || "";
      document.getElementById("field-start-date").value = p.Start_Date || "";
      document.getElementById("field-expiry-date").value = p.Expiry_Date || "";
      document.getElementById("field-notes").value = p.Notes || "";
    }
  }

  document.getElementById("drawer-backdrop").classList.remove("hidden");
  document.getElementById("policy-drawer").classList.remove("translate-x-full");
}

function closeDrawer() {
  document.getElementById("drawer-backdrop").classList.add("hidden");
  document.getElementById("policy-drawer").classList.add("translate-x-full");
}

async function handleSavePolicy(e) {
  e.preventDefault();
  const existingId = document.getElementById("field-id").value;
  const isEdit = Boolean(existingId);

  const policyData = {
    Policy_ID: existingId || `POL-${Date.now()}`,
    Client_Name: document.getElementById("field-client").value.trim(),
    Phone: document.getElementById("field-phone").value.trim(),
    Email: document.getElementById("field-email").value.trim(),
    Policy_Number: document.getElementById("field-policy-no").value.trim(),
    Insurer: document.getElementById("field-insurer").value.trim(),
    Policy_Type: document.getElementById("field-type").value,
    Frequency: document.getElementById("field-frequency").value,
    Sum_Assured: document.getElementById("field-sum-assured").value || 0,
    Premium: document.getElementById("field-premium").value || 0,
    Start_Date: document.getElementById("field-start-date").value,
    Expiry_Date: document.getElementById("field-expiry-date").value,
    Notes: document.getElementById("field-notes").value.trim(),
    Last_Updated: new Date().toISOString().split("T")[0]
  };

  // Optimistic UI update
  if (isEdit) {
    policies = policies.map((p) => (p.Policy_ID === existingId ? policyData : p));
  } else {
    policies.unshift(policyData);
  }
  localStorage.setItem(CACHE_KEY, JSON.stringify(policies));
  refreshAllViews();
  closeDrawer();
  showToast(isEdit ? "Policy updated" : "Policy added", "success");

  try {
    await apiPost({ action: isEdit ? "update" : "create", policy: policyData });
  } catch (_) {
    showToast("Saved locally. Will sync when online.", "warning");
  }
}

async function quickRenew(policyId) {
  const p = policies.find((item) => item.Policy_ID === policyId);
  if (!p) return;

  const currentExp = new Date(p.Expiry_Date || Date.now());
  currentExp.setFullYear(currentExp.getFullYear() + 1);
  const nextExpiry = currentExp.toISOString().split("T")[0];

  p.Expiry_Date = nextExpiry;
  p.Last_Updated = new Date().toISOString().split("T")[0];
  localStorage.setItem(CACHE_KEY, JSON.stringify(policies));
  refreshAllViews();
  showToast(`Renewed ${p.Client_Name} until ${nextExpiry}`, "success");

  try {
    await apiPost({ action: "renew", policyId, nextExpiry });
  } catch (_) {
    showToast("Renewed locally. Sync pending.", "warning");
  }
}

function openDeleteModal(policyId) {
  pendingDeleteId = policyId;
  const p = policies.find((item) => item.Policy_ID === policyId);
  document.getElementById("delete-modal-text").textContent =
    `Remove ${p ? p.Client_Name + "'s" : "this"} policy (${p ? p.Policy_Number : ""}) from Google Sheets?`;
  document.getElementById("delete-modal").classList.remove("hidden");
}

function closeDeleteModal() {
  pendingDeleteId = null;
  document.getElementById("delete-modal").classList.add("hidden");
}

async function confirmDeletePolicy() {
  if (!pendingDeleteId) return;
  const idToDelete = pendingDeleteId;
  closeDeleteModal();

  policies = policies.filter((p) => p.Policy_ID !== idToDelete);
  localStorage.setItem(CACHE_KEY, JSON.stringify(policies));
  refreshAllViews();
  showToast("Policy deleted", "success");

  try {
    await apiPost({ action: "delete", policyId: idToDelete });
  } catch (_) {
    showToast("Deleted locally. Sync pending.", "warning");
  }
}

// ============================================================================
// TOAST NOTIFICATIONS
// ============================================================================
function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  const colors = {
    success: "bg-navy text-white border-emerald-500",
    warning: "bg-amber-50 text-amber-900 border-amber-400",
    error: "bg-rose-50 text-rose-900 border-rose-400"
  };

  const toast = document.createElement("div");
  toast.className = `pointer-events-auto rounded-xl border-l-4 px-4 py-3 text-xs font-semibold shadow-lg animate-fade-up ${colors[type] || colors.success}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("opacity-0", "transition-opacity", "duration-300");
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}
