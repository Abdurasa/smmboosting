
const { createClient } = supabase;

const db = createClient(
  SMM_CONFIG.SUPABASE_URL,
  SMM_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentProfile = null;
let customerServices = [];
let adminUsers = [];
let adminOrders = [];
let adminServices = [];
let adminCategories = [];
let adminProviders = [];
let adminTickets = [];

function showMessage(id, message, isError = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = message || "";
  el.style.color = isError ? "#dc2626" : "#16a34a";
}

function showSection(id, visible) {
  const el = $(id);
  if (el) el.style.display = visible ? "" : "none";
}

function makeElement(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null) {
    el.textContent = String(text);
  }
  if (className) el.className = className;
  return el;
}

function addText(parent, tag, text) {
  const el = makeElement(tag, text);
  parent.appendChild(el);
  return el;
}

function addButton(parent, text, callback) {
  const button = makeElement("button", text);
  button.type = "button";
  button.addEventListener("click", callback);
  parent.appendChild(button);
  return button;
}

function money(value) {
  return "₱" + Number(value || 0).toFixed(2);
}

function dateText(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function setBusy(button, busy, originalText) {
  if (!button) return;
  button.disabled = busy;
  if (busy) button.textContent = "Please wait...";
  else button.textContent = originalText;
}

function showError(id, error) {
  console.error(error);
  showMessage(id, error?.message || "May naganap na error. Subukan ulit.", true);
}

// -------------------------
// AUTHENTICATION
// -------------------------

async function loadApp() {
  const { data, error } = await db.auth.getUser();

  if (error || !data.user) {
    showSection("auth", true);
    showSection("dashboard", false);
    showSection("adminDashboard", false);
    return;
  }

  currentUser = data.user;
  await loadProfile();
}

async function loadProfile() {
  showMessage("dashboardMessage", "Loading account...");

  const { data: profile, error } = await db
    .from("profiles")
    .select("id, username, role, status")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    showError("dashboardMessage", error);
    return;
  }

  if (!profile) {
    showMessage(
      "dashboardMessage",
      "Walang profile ang account na ito. Kailangan munang gumawa ng profile record sa Supabase.",
      true
    );
    return;
  }

  if (profile.status !== "active") {
    showMessage(
      "dashboardMessage",
      "Hindi active ang account mo. Makipag-ugnayan sa administrator.",
      true
    );
    await db.auth.signOut();
    showSection("auth", true);
    showSection("dashboard", false);
    showSection("adminDashboard", false);
    return;
  }

  currentProfile = profile;

  showSection("auth", false);
  showSection("dashboard", true);
  showSection("adminDashboard", profile.role === "admin");

  if ($("username")) $("username").textContent = profile.username || "User";
  if ($("roleText")) $("roleText").textContent = profile.role || "customer";
  if ($("accountStatus")) $("accountStatus").textContent = profile.status || "active";

  try {
  await loadCustomerDashboard();
} catch (error) {
  console.error("Customer dashboard error:", error);
}

if (profile.role === "admin") {
  await loadAdminDashboard();
}
}

// -------------------------
// REGISTER AND LOGIN
// -------------------------

if ($("registerBtn")) {
  $("registerBtn").addEventListener("click", async () => {
    const username = $("regUsername")?.value.trim();
    const email = $("regEmail")?.value.trim();
    const password = $("regPassword")?.value;

    if (!username || !email || !password) {
      showMessage("message", "Punan ang lahat ng registration fields.", true);
      return;
    }

    if (password.length < 6) {
      showMessage("message", "Dapat hindi bababa sa 6 characters ang password.", true);
      return;
    }

    const button = $("registerBtn");
    setBusy(button, true, "Register");

    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: {
        data: { username }
      }
    });

    setBusy(button, false, "Register");

    if (error) {
      showError("message", error);
      return;
    }

    if (data.session) {
      currentUser = data.user;
      showMessage("message", "Registration successful. Loading account...");
      await loadProfile();
    } else {
      showMessage(
        "message",
        "Registration submitted! Kung naka-enable ang email confirmation, i-confirm muna ang email bago mag-login."
      );
    }
  });
}

if ($("loginBtn")) {
  $("loginBtn").addEventListener("click", async () => {
    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;

    if (!email || !password) {
      showMessage("message", "Ilagay ang email at password.", true);
      return;
    }

    const button = $("loginBtn");
    setBusy(button, true, "Login");

    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    setBusy(button, false, "Login");

    if (error) {
      showError("message", error);
      return;
    }

    currentUser = data.user;
    await loadProfile();
  });
}

if ($("logoutBtn")) {
  $("logoutBtn").addEventListener("click", async () => {
    await db.auth.signOut();
    currentUser = null;
    currentProfile = null;
    showSection("auth", true);
    showSection("dashboard", false);
    showSection("adminDashboard", false);
    showMessage("message", "Successfully logged out.");
  });
}

// -------------------------
// CUSTOMER DASHBOARD
// -------------------------

async function loadCustomerDashboard() {
  await Promise.all([
    loadWallet(),
    loadCustomerServices(),
    loadCustomerOrders()
  ]);
}

async function loadWallet() {
  const { data, error } = await db
    .from("wallets")
    .select("balance")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) {
    showError("dashboardMessage", error);
    return;
  }

  if ($("balance")) {
    $("balance").textContent = money(data?.balance || 0);
  }
}

async function loadCustomerServices() {
  const { data, error } = await db
    .from("services")
    .select("id, name, description, price, min_quantity, max_quantity, speed, category_id")
    .eq("active", true)
    .order("name");

  if (error) {
    showError("dashboardMessage", error);
    return;
  }

  customerServices = data || [];
  renderCustomerServices();
}

function renderCustomerServices() {
  const container = $("servicesList");
  if (!container) return;

  container.replaceChildren();

  const search = ($("serviceSearch")?.value || "").toLowerCase();

  const filtered = customerServices.filter(service =>
    (service.name || "").toLowerCase().includes(search) ||
    (service.description || "").toLowerCase().includes(search)
  );

  if (!filtered.length) {
    addText(container, "p", "Walang available na services.");
    return;
  }

  filtered.forEach(service => {
    const card = makeElement("div", undefined, "service-card");

    addText(card, "h3", service.name);
    addText(card, "p", service.description || "No description");
    addText(card, "p", "Price: " + money(service.price));
    addText(card, "p", "Minimum: " + service.min_quantity);
    addText(card, "p", "Maximum: " + service.max_quantity);
    addText(card, "p", "Speed: " + (service.speed || "Not specified"));

    container.appendChild(card);
  });
}

if ($("serviceSearch")) {
  $("serviceSearch").addEventListener("input", renderCustomerServices);
}

async function loadCustomerOrders() {
  const container = $("ordersList");
  if (!container) return;

  const { data, error } = await db
    .from("orders")
    .select("id, service_id, quantity, charge, status, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    showError("dashboardMessage", error);
    return;
  }

  container.replaceChildren();

  if (!data?.length) {
    addText(container, "p", "Wala ka pang orders.");
    return;
  }

  const serviceMap = new Map(
    customerServices.map(service => [service.id, service.name])
  );

  data.forEach(order => {
    const card = makeElement("div", undefined, "order-card");

    addText(card, "h3", serviceMap.get(order.service_id) || "Service");
    addText(card, "p", "Order ID: " + order.id);
    addText(card, "p", "Quantity: " + order.quantity);
    addText(card, "p", "Charge: " + money(order.charge));
    addText(card, "p", "Status: " + order.status);
    addText(card, "small", dateText(order.created_at));

    container.appendChild(card);
  });
}

// -------------------------
// ADMIN DASHBOARD
// -------------------------

async function loadAdminDashboard() {
  if (currentProfile?.role !== "admin") return;

  showMessage("adminMessage", "Loading admin dashboard...");

  await Promise.all([
    loadAdminOverview(),
    loadAdminUsers(),
    loadAdminCategories(),
    loadAdminProviders(),
    loadAdminServices(),
    loadAdminOrders(),
    loadAdminTickets()
  ]);

  showMessage("adminMessage", "Admin dashboard loaded.");
}

if ($("refreshAdminBtn")) {
  $("refreshAdminBtn").addEventListener("click", loadAdminDashboard);
}

async function getCount(table) {
  const { count, error } = await db
    .from(table)
    .select("*", { count: "exact", head: true });

  if (error) throw error;
  return count || 0;
}

async function loadAdminOverview() {
  try {
    const [users, orders, services, tickets] = await Promise.all([
      getCount("profiles"),
      getCount("orders"),
      getCount("services"),
      getCount("tickets")
    ]);

    if ($("totalUsers")) $("totalUsers").textContent = users;
    if ($("totalOrders")) $("totalOrders").textContent = orders;
    if ($("totalServices")) $("totalServices").textContent = services;
    if ($("totalTickets")) $("totalTickets").textContent = tickets;
  } catch (error) {
    showError("adminMessage", error);
  }
}

// -------------------------
// ADMIN: USERS
// -------------------------

async function loadAdminUsers() {
  const { data, error } = await db
    .from("profiles")
    .select("id, username, role, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminUsers = data || [];
  renderAdminUsers();
}

function renderAdminUsers() {
  const container = $("usersList");
  if (!container) return;

  container.replaceChildren();

  const search = ($("userSearch")?.value || "").toLowerCase();

  const filtered = adminUsers.filter(user =>
    (user.username || "").toLowerCase().includes(search) ||
    user.id.toLowerCase().includes(search)
  );

  if (!filtered.length) {
    addText(container, "p", "Walang users na nakita.");
    return;
  }

  filtered.forEach(user => {
    const card = makeElement("div", undefined, "admin-item");

    addText(card, "strong", user.username || "No username");
    addText(card, "p", "User ID: " + user.id);
    addText(card, "p", "Role: " + user.role);
    addText(card, "p", "Status: " + user.status);

    addButton(card, "Select user", () => {
      if ($("statusUserId")) $("statusUserId").value = user.id;
      if ($("walletUserId")) $("walletUserId").value = user.id;
      loadWalletHistory(user.id);
      showMessage("adminMessage", "Selected user: " + (user.username || user.id));
    });

    container.appendChild(card);
  });
}

if ($("userSearch")) {
  $("userSearch").addEventListener("input", renderAdminUsers);
}

if ($("updateUserStatusBtn")) {
  $("updateUserStatusBtn").addEventListener("click", async () => {
    const userId = $("statusUserId")?.value.trim();
    const status = $("newUserStatus")?.value;

    if (!userId || !status) {
      showMessage("adminMessage", "Pumili muna ng user at status.", true);
      return;
    }

    if (userId === currentUser.id && status !== "active") {
      showMessage("adminMessage", "Hindi puwedeng i-disable ang sarili mong admin account.", true);
      return;
    }

    const { error } = await db
      .from("profiles")
      .update({ status })
      .eq("id", userId);

    if (error) {
      showError("adminMessage", error);
      return;
    }

    showMessage("adminMessage", "User status updated.");
    await loadAdminUsers();
  });
}

// -------------------------
// ADMIN: WALLET
// -------------------------

if ($("adjustWalletBtn")) {
  $("adjustWalletBtn").addEventListener("click", async () => {
    const userId = $("walletUserId")?.value.trim();
    const action = $("walletAction")?.value;
    const amount = Number($("walletAmount")?.value);
    const description = $("walletDescription")?.value.trim() || "";

    if (!userId || !action || !Number.isFinite(amount) || amount <= 0) {
      showMessage("adminMessage", "Ilagay ang valid user ID, action at amount.", true);
      return;
    }

    const button = $("adjustWalletBtn");
    setBusy(button, true, "Adjust Wallet");

    const { data, error } = await db.rpc("smm_adjust_wallet", {
      p_user_id: userId,
      p_amount: amount,
      p_type: action,
      p_description: description
    });

    setBusy(button, false, "Adjust Wallet");

    if (error) {
      showError("adminMessage", error);
      return;
    }

    showMessage("adminMessage", "Wallet updated. New balance: " + money(data));

    if ($("walletAmount")) $("walletAmount").value = "";
    await loadWalletHistory(userId);
    await loadAdminOverview();
  });
}

async function loadWalletHistory(userId) {
  const container = $("walletHistory");
  if (!container || !userId) return;

  const { data, error } = await db
    .from("wallet_transactions")
    .select("id, type, amount, reference, description, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    showError("adminMessage", error);
    return;
  }

  container.replaceChildren();

  if (!data?.length) {
    addText(container, "p", "Wala pang wallet transactions.");
    return;
  }

  data.forEach(item => {
    const row = makeElement("div", undefined, "admin-item");
    addText(row, "strong", item.type + " — " + money(item.amount));
    addText(row, "p", item.description || "No description");
    addText(row, "small", dateText(item.created_at));
    container.appendChild(row);
  });
}

// -------------------------
// ADMIN: CATEGORIES
// -------------------------

async function loadAdminCategories() {
  const { data, error } = await db
    .from("categories")
    .select("id, name, sort_order, active")
    .order("sort_order");

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminCategories = data || [];
  renderAdminCategories();
  populateServiceSelects();
}

function renderAdminCategories() {
  const container = $("categoriesList");
  if (!container) return;

  container.replaceChildren();

  if (!adminCategories.length) {
    addText(container, "p", "Wala pang categories.");
    return;
  }

  adminCategories.forEach(category => {
    const row = makeElement("div", undefined, "admin-item");
    addText(row, "strong", category.name);
    addText(row, "p", "Sort: " + category.sort_order);
    addText(row, "p", "Status: " + (category.active ? "Active" : "Inactive"));
    container.appendChild(row);
  });
}

if ($("addCategoryBtn")) {
  $("addCategoryBtn").addEventListener("click", async () => {
    const name = $("categoryName")?.value.trim();
    const sortOrder = Number($("categorySort")?.value || 0);

    if (!name) {
      showMessage("adminMessage", "Ilagay ang category name.", true);
      return;
    }

    const { error } = await db.from("categories").insert({
      name,
      sort_order: sortOrder,
      active: true
    });

    if (error) {
      showError("adminMessage", error);
      return;
    }

    if ($("categoryName")) $("categoryName").value = "";
    showMessage("adminMessage", "Category added.");
    await loadAdminCategories();
  });
}

// -------------------------
// ADMIN: PROVIDERS
// -------------------------

async function loadAdminProviders() {
  const { data, error } = await db
    .from("providers")
    .select("id, name, base_url, enabled, created_at")
    .order("name");

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminProviders = data || [];
  renderAdminProviders();
  populateServiceSelects();
}

function renderAdminProviders() {
  const container = $("providersList");
  if (!container) return;

  container.replaceChildren();

  if (!adminProviders.length) {
    addText(container, "p", "Wala pang providers.");
    return;
  }

  adminProviders.forEach(provider => {
    const row = makeElement("div", undefined, "admin-item");
    addText(row, "strong", provider.name);
    addText(row, "p", "URL: " + provider.base_url);
    addText(row, "p", "Enabled: " + (provider.enabled ? "Yes" : "No"));
    container.appendChild(row);
  });
}

if ($("addProviderBtn")) {
  $("addProviderBtn").addEventListener("click", async () => {
    const name = $("providerName")?.value.trim();
    const baseUrl = $("providerUrl")?.value.trim();
    const enabled = $("providerEnabled")?.value === "true";

    if (!name || !baseUrl) {
      showMessage("adminMessage", "Ilagay ang provider name at URL.", true);
      return;
    }

    try {
      new URL(baseUrl);
    } catch {
      showMessage("adminMessage", "Hindi valid ang provider URL.", true);
      return;
    }

    const { error } = await db.from("providers").insert({
      name,
      base_url: baseUrl,
      enabled
    });

    if (error) {
      showError("adminMessage", error);
      return;
    }

    if ($("providerName")) $("providerName").value = "";
    if ($("providerUrl")) $("providerUrl").value = "";

    showMessage("adminMessage", "Provider added.");
    await loadAdminProviders();
  });
}

// -------------------------
// ADMIN: SERVICES
// -------------------------

function populateServiceSelects() {
  const categorySelect = $("serviceCategory");
  const providerSelect = $("serviceProvider");

  if (categorySelect) {
    const previous = categorySelect.value;
    categorySelect.replaceChildren();

    const empty = makeElement("option", "Select category");
    empty.value = "";
    categorySelect.appendChild(empty);

    adminCategories.forEach(category => {
      const option = makeElement("option", category.name);
      option.value = category.id;
      categorySelect.appendChild(option);
    });

    categorySelect.value = previous;
  }

  if (providerSelect) {
    const previous = providerSelect.value;
    providerSelect.replaceChildren();

    const empty = makeElement("option", "Select provider");
    empty.value = "";
    providerSelect.appendChild(empty);

    adminProviders.forEach(provider => {
      const option = makeElement("option", provider.name);
      option.value = provider.id;
      providerSelect.appendChild(option);
    });

    providerSelect.value = previous;
  }
}

async function loadAdminServices() {
  const { data, error } = await db
    .from("services")
    .select("id, provider_id, provider_service_id, category_id, name, description, price, min_quantity, max_quantity, speed, active, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminServices = data || [];
  renderAdminServices();
  populateServiceSelects();
}

function renderAdminServices() {
  const container = $("adminServicesList");
  if (!container) return;

  container.replaceChildren();

  if (!adminServices.length) {
    addText(container, "p", "Wala pang services.");
    return;
  }

  adminServices.forEach(service => {
    const row = makeElement("div", undefined, "admin-item");

    addText(row, "strong", service.name);
    addText(row, "p", "Price: " + money(service.price));
    addText(row, "p", "Quantity: " + service.min_quantity + "–" + service.max_quantity);
    addText(row, "p", "Status: " + (service.active ? "Active" : "Inactive"));

    addButton(row, "Edit service", () => {
      if ($("serviceId")) $("serviceId").value = service.id;
      if ($("serviceName")) $("serviceName").value = service.name || "";
      if ($("serviceDescription")) $("serviceDescription").value = service.description || "";
      if ($("serviceCategory")) $("serviceCategory").value = service.category_id || "";
      if ($("serviceProvider")) $("serviceProvider").value = service.provider_id || "";
      if ($("providerServiceId")) $("providerServiceId").value = service.provider_service_id || "";
      if ($("servicePrice")) $("servicePrice").value = service.price ?? "";
      if ($("serviceMin")) $("serviceMin").value = service.min_quantity ?? "";
      if ($("serviceMax")) $("serviceMax").value = service.max_quantity ?? "";
      if ($("serviceSpeed")) $("serviceSpeed").value = service.speed || "";
      if ($("serviceActive")) $("serviceActive").value = String(service.active);

      showMessage("adminMessage", "Editing service: " + service.name);
    });

    container.appendChild(row);
  });
}

if ($("saveServiceBtn")) {
  $("saveServiceBtn").addEventListener("click", async () => {
    const id = $("serviceId")?.value.trim();
    const name = $("serviceName")?.value.trim();
    const description = $("serviceDescription")?.value.trim() || "";
    const categoryId = $("serviceCategory")?.value || null;
    const providerId = $("serviceProvider")?.value || null;
    const providerServiceId = $("providerServiceId")?.value.trim() || "";
    const price = Number($("servicePrice")?.value);
    const min = Number($("serviceMin")?.value);
    const max = Number($("serviceMax")?.value);
    const speed = $("serviceSpeed")?.value.trim() || "";
    const active = $("serviceActive")?.value === "true";

    if (!name || !Number.isFinite(price) || price < 0 ||
        !Number.isInteger(min) || !Number.isInteger(max) ||
        min < 1 || max < min) {
      showMessage("adminMessage", "Check service name, price, minimum at maximum quantity.", true);
      return;
      }

    if (!providerId || !categoryId) {
      showMessage("adminMessage", "Pumili ng category at provider.", true);
      return;
    }

    const payload = {
      name,
      description,
      category_id: categoryId,
      provider_id: providerId,
      provider_service_id: providerServiceId,
      price,
      min_quantity: min,
      max_quantity: max,
      speed,
      active
    };

    const button = $("saveServiceBtn");
    setBusy(button, true, "Save Service");

    let result;

    if (id) {
      result = await db.from("services").update(payload).eq("id", id);
    } else {
      result = await db.from("services").insert(payload);
    }

    setBusy(button, false, "Save Service");

    if (result.error) {
      showError("adminMessage", result.error);
      return;
    }

    showMessage("adminMessage", id ? "Service updated." : "Service added.");
    clearServiceForm();
    await loadAdminServices();
    await loadCustomerServices();
    await loadAdminOverview();
  });
}

function clearServiceForm() {
  [
    "serviceId",
    "serviceName",
    "serviceDescription",
    "providerServiceId",
    "servicePrice",
    "serviceMin",
    "serviceMax",
    "serviceSpeed"
  ].forEach(id => {
    if ($(id)) $(id).value = "";
  });

  if ($("serviceCategory")) $("serviceCategory").value = "";
  if ($("serviceProvider")) $("serviceProvider").value = "";
  if ($("serviceActive")) $("serviceActive").value = "true";
}

if ($("clearServiceBtn")) {
  $("clearServiceBtn").addEventListener("click", clearServiceForm);
}

// -------------------------
// ADMIN: ORDERS
// -------------------------

async function loadAdminOrders() {
  const { data, error } = await db
    .from("orders")
    .select("id, user_id, service_id, provider_order_id, link, quantity, charge, status, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminOrders = data || [];
  renderAdminOrders();
}

function renderAdminOrders() {
  const container = $("adminOrdersList");
  if (!container) return;

  container.replaceChildren();

  const search = ($("orderSearch")?.value || "").toLowerCase();

  const filtered = adminOrders.filter(order =>
    order.id.toLowerCase().includes(search) ||
    order.user_id.toLowerCase().includes(search) ||
    (order.status || "").toLowerCase().includes(search)
  );

  if (!filtered.length) {
    addText(container, "p", "Walang orders na nakita.");
    return;
  }

  filtered.forEach(order => {
    const row = makeElement("div", undefined, "admin-item");

    addText(row, "strong", "Order: " + order.id);
    addText(row, "p", "User ID: " + order.user_id);
    addText(row, "p", "Service ID: " + order.service_id);
    addText(row, "p", "Quantity: " + order.quantity);
    addText(row, "p", "Charge: " + money(order.charge));
    addText(row, "p", "Status: " + order.status);
    addText(row, "small", dateText(order.created_at));

    container.appendChild(row);
  });
}

if ($("orderSearch")) {
  $("orderSearch").addEventListener("input", renderAdminOrders);
}

// -------------------------
// ADMIN: SUPPORT TICKETS
// -------------------------

async function loadAdminTickets() {
  const { data, error } = await db
    .from("tickets")
    .select("id, user_id, subject, message, status, admin_reply, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    showError("adminMessage", error);
    return;
  }

  adminTickets = data || [];
  renderAdminTickets();
}

function renderAdminTickets() {
  const container = $("ticketsList");
  if (!container) return;

  container.replaceChildren();

  if (!adminTickets.length) {
    addText(container, "p", "Walang support tickets.");
    return;
  }

  adminTickets.forEach(ticket => {
    const row = makeElement("div", undefined, "admin-item");

    addText(row, "strong", ticket.subject || "Support ticket");
    addText(row, "p", "Ticket ID: " + ticket.id);
    addText(row, "p", "User ID: " + ticket.user_id);
    addText(row, "p", "Message: " + ticket.message);
    addText(row, "p", "Status: " + ticket.status);
    addText(row, "p", "Admin reply: " + (ticket.admin_reply || "No reply yet"));

    addButton(row, "Reply to ticket", () => {
      if ($("ticketId")) $("ticketId").value = ticket.id;
      if ($("ticketReply")) $("ticketReply").value = ticket.admin_reply || "";
      if ($("ticketStatus")) $("ticketStatus").value = ticket.status || "open";
      showMessage("adminMessage", "Selected ticket: " + ticket.id);
    });

    container.appendChild(row);
  });
}

if ($("replyTicketBtn")) {
  $("replyTicketBtn").addEventListener("click", async () => {
    const ticketId = $("ticketId")?.value.trim();
    const reply = $("ticketReply")?.value.trim();
    const status = $("ticketStatus")?.value;

    if (!ticketId || !reply || !status) {
      showMessage("adminMessage", "Ilagay ang ticket ID, reply at status.", true);
      return;
    }

    const { error } = await db
      .from("tickets")
      .update({
        admin_reply: reply,
        status
      })
      .eq("id", ticketId);

    if (error) {
      showError("adminMessage", error);
      return;
    }

    showMessage("adminMessage", "Ticket reply saved.");
    await loadAdminTickets();
    await loadAdminOverview();
  });
}

// -------------------------
// AUTH STATE
// -------------------------

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    showSection("auth", true);
    showSection("dashboard", false);
    showSection("adminDashboard", false);
  }

  if (event === "SIGNED_IN" && session?.user) {
    currentUser = session.user;
    setTimeout(() => loadProfile(), 0);
  }
});

// START APP
loadApp();
