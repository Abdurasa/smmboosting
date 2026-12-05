
const { createClient } = supabase;
const db = createClient(
  SMM_CONFIG.SUPABASE_URL,
  SMM_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = id => document.getElementById(id);

let currentUser = null;
let currentProfile = null;
let customerServices = [];
let adminUsers = [];
let adminOrders = [];
let adminCategories = [];
let adminProviders = [];
let adminTickets = [];

function msg(id, text, error = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = text || "";
  el.style.color = error ? "#dc2626" : "#16a34a";
}

function section(id, visible) {
  if ($(id)) $(id).style.display = visible ? "" : "none";
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function add(parent, tag, text) {
  const node = el(tag, text);
  parent.appendChild(node);
  return node;
}

function button(parent, text, callback) {
  const node = el("button", text);
  node.type = "button";
  node.addEventListener("click", callback);
  parent.appendChild(node);
  return node;
}

function money(value) {
  return "₱" + Number(value || 0).toFixed(2);
}

function dateText(value) {
  return value ? new Date(value).toLocaleString() : "—";
}

function errorMsg(id, error) {
  console.error(error);
  msg(id, error?.message || "May error. Subukan ulit.", true);
}

async function loadApp() {
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    section("auth", true);
    section("dashboard", false);
    section("adminDashboard", false);
    return;
  }
  currentUser = data.user;
  await loadProfile();
}

async function loadProfile() {
  if (!currentUser) return;
  msg("dashboardMessage", "Loading account...");

  const { data: profile, error } = await db
    .from("profiles")
    .select("id, username, role, status")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) return errorMsg("dashboardMessage", error);

  if (!profile) {
    msg("dashboardMessage", "Walang profile record para sa account na ito.", true);
    return;
  }

  if (profile.status !== "active") {
    msg("dashboardMessage", "Hindi active ang account mo.", true);
    await db.auth.signOut();
    section("auth", true);
    section("dashboard", false);
    section("adminDashboard", false);
    return;
  }

  currentProfile = profile;
  section("auth", false);
  section("dashboard", true);
  section("adminDashboard", profile.role === "admin");

  if ($("username")) $("username").textContent = profile.username || "User";
  if ($("roleText")) $("roleText").textContent = profile.role || "customer";
  if ($("accountStatus")) $("accountStatus").textContent = profile.status;

  await loadCustomerDashboard();
  if (profile.role === "admin") await loadAdminDashboard();
}

// REGISTER
if ($("registerBtn")) {
  $("registerBtn").addEventListener("click", async () => {
    const username = $("regUsername")?.value.trim();
    const email = $("regEmail")?.value.trim();
    const password = $("regPassword")?.value;

    if (!username || !email || !password) {
      return msg("message", "Punan ang lahat ng fields.", true);
    }
    if (password.length < 6) {
      return msg("message", "Minimum 6 characters ang password.", true);
    }

    const btn = $("registerBtn");
    btn.disabled = true;
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { username } }
    });
    btn.disabled = false;

    if (error) return errorMsg("message", error);

    if (data.session) {
      currentUser = data.user;
      await loadProfile();
    } else {
      msg("message", "Registration submitted. I-confirm ang email kung hinihingi.");
    }
  });
}

// LOGIN
if ($("loginBtn")) {
  $("loginBtn").addEventListener("click", async () => {
    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;
    if (!email || !password) return msg("message", "Ilagay ang email at password.", true);

    const btn = $("loginBtn");
    btn.disabled = true;
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    btn.disabled = false;

    if (error) return errorMsg("message", error);
    currentUser = data.user;
    await loadProfile();
  });
}

// LOGOUT
if ($("logoutBtn")) {
  $("logoutBtn").addEventListener("click", async () => {
    await db.auth.signOut();
    currentUser = null;
    currentProfile = null;
    section("auth", true);
    section("dashboard", false);
    section("adminDashboard", false);
    msg("message", "Logged out.");
  });
}

// CUSTOMER DASHBOARD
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

  if (error) return errorMsg("dashboardMessage", error);
  if ($("balance")) $("balance").textContent = money(data?.balance || 0);
}

async function loadCustomerServices() {
  const { data, error } = await db
    .from("services")
    .select("id, name, description, price, min_quantity, max_quantity, speed, category_id")
    .eq("active", true)
    .order("name");

  if (error) return errorMsg("dashboardMessage", error);
  customerServices = data || [];
  renderCustomerServices();
}

function renderCustomerServices() {
  const box = $("servicesList");
  if (!box) return;
  box.replaceChildren();

  const query = ($("serviceSearch")?.value || "").toLowerCase();
  const items = customerServices.filter(s =>
    (s.name || "").toLowerCase().includes(query) ||
    (s.description || "").toLowerCase().includes(query)
  );

  if (!items.length) return add(box, "p", "Walang available na services.");

  items.forEach(s => {
    const card = el("div", undefined, "service-card");
    add(card, "h3", s.name);
    add(card, "p", s.description || "No description");
    add(card, "p", "Price: " + money(s.price));
    add(card, "p", "Minimum: " + s.min_quantity);
    add(card, "p", "Maximum: " + s.max_quantity);
    add(card, "p", "Speed: " + (s.speed || "Not specified"));
    box.appendChild(card);
  });
}

if ($("serviceSearch")) {
  $("serviceSearch").addEventListener("input", renderCustomerServices);
}

async function loadCustomerOrders() {
  const box = $("ordersList");
  if (!box) return;

  const { data, error } = await db
    .from("orders")
    .select("id, service_id, quantity, charge, status, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) return errorMsg("dashboardMessage", error);
  box.replaceChildren();

  if (!data?.length) return add(box, "p", "Wala ka pang orders.");

  const names = new Map(customerServices.map(s => [s.id, s.name]));
  data.forEach(order => {
    const card = el("div", undefined, "order-card");
    add(card, "h3", names.get(order.service_id) || "Service");
    add(card, "p", "Order ID: " + order.id);
    add(card, "p", "Quantity: " + order.quantity);
    add(card, "p", "Charge: " + money(order.charge));
    add(card, "p", "Status: " + order.status);
    add(card, "small", dateText(order.created_at));
    box.appendChild(card);
  });
}

// ADMIN DASHBOARD
async function loadAdminDashboard() {
  if (currentProfile?.role !== "admin") return;
  msg("adminMessage", "Loading admin dashboard...");

  await Promise.all([
    loadAdminOverview(),
    loadAdminUsers(),
    loadAdminCategories(),
    loadAdminProviders(),
    loadAdminServices(),
    loadAdminOrders(),
    loadAdminTickets()
  ]);

  msg("adminMessage", "Admin dashboard loaded.");
}

if ($("refreshAdminBtn")) {
  $("refreshAdminBtn").addEventListener("click", loadAdminDashboard);
}

async function countRows(table) {
  const { count, error } = await db
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count || 0;
}

async function loadAdminOverview() {
  try {
    const [users, orders, services, tickets] = await Promise.all([
      countRows("profiles"),
      countRows("orders"),
      countRows("services"),
      countRows("tickets")
    ]);
    if ($("totalUsers")) $("totalUsers").textContent = users;
    if ($("totalOrders")) $("totalOrders").textContent = orders;
    if ($("totalServices")) $("totalServices").textContent = services;
    if ($("totalTickets")) $("totalTickets").textContent = tickets;
  } catch (error) {
    errorMsg("adminMessage", error);
  }
}

// ADMIN USERS
async function loadAdminUsers() {
  const { data, error } = await db
    .from("profiles")
    .select("id, username, role, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return errorMsg("adminMessage", error);
  adminUsers = data || [];
  renderAdminUsers();
}

function renderAdminUsers() {
  const box = $("usersList");
  if (!box) return;
  box.replaceChildren();

  const query = ($("userSearch")?.value || "").toLowerCase();
  const users = adminUsers.filter(u =>
    (u.username || "").toLowerCase().includes(query) ||
    u.id.toLowerCase().includes(query)
  );

  if (!users.length) return add(box, "p", "Walang users na nakita.");

  users.forEach(user => {
    const card = el("div", undefined, "admin-item");
    add(card, "strong", user.username || "No username");
    add(card, "p", "User ID: " + user.id);
    add(card, "p", "Role: " + user.role);
    add(card, "p", "Status: " + user.status);

    button(card, "Select user", () => {
      if ($("statusUserId")) $("statusUserId").value = user.id;
      if ($("walletUserId")) $("walletUserId").value = user.id;
      loadWalletHistory(user.id);
      msg("adminMessage", "Selected user: " + (user.username || user.id));
    });
    box.appendChild(card);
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
      return msg("adminMessage", "Pumili ng user at status.", true);
    }
    if (userId === currentUser.id && status !== "active") {
      return msg("adminMessage", "Hindi puwedeng i-disable ang sarili mong admin account.", true);
    }

    const { error } = await db.from("profiles")
      .update({ status }).eq("id", userId);

    if (error) return errorMsg("adminMessage", error);
    msg("adminMessage", "User status updated.");
    await loadAdminUsers();
  });
}

// ADMIN WALLET
if ($("adjustWalletBtn")) {
  $("adjustWalletBtn").addEventListener("click", async () => {
    const userId = $("walletUserId")?.value.trim();
    const action = $("walletAction")?.value;
    const amount = Number($("walletAmount")?.value);
    const description = $("walletDescription")?.value.trim() || "";

    if (!userId || !["credit", "debit"].includes(action) ||
        !Number.isFinite(amount) || amount <= 0) {
      return msg("adminMessage", "Ilagay ang valid user ID, action at amount.", true);
    }

    const btn = $("adjustWalletBtn");
    btn.disabled = true;

    const { data, error } = await db.rpc("smm_adjust_wallet", {
      p_user_id: userId,
      p_amount: amount,
      p_type: action,
      p_description: description
    });

    btn.disabled = false;
    if (error) return errorMsg("adminMessage", error);

    msg("adminMessage", "Wallet updated. New balance: " + money(data));
    if ($("walletAmount")) $("walletAmount").value = "";
    await loadWalletHistory(userId);
    await loadAdminOverview();
  });
}

async function loadWalletHistory(userId) {
  const box = $("walletHistory");
  if (!box || !userId) return;

  const { data, error } = await db
    .from("wallet_transactions")
    .select("id, type, amount, reference, description, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return errorMsg("adminMessage", error);
  box.replaceChildren();

  if (!data?.length) return add(box, "p", "Wala pang wallet transactions.");

  data.forEach(item => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", item.type + " — " + money(item.amount));
    add(row, "p", item.description || "No description");
    add(row, "small", dateText(item.created_at));
    box.appendChild(row);
  });
}

// ADMIN CATEGORIES
async function loadAdminCategories() {
  const { data, error } = await db
    .from("categories")
    .select("id, name, sort_order, active")
    .order("sort_order");

  if (error) return errorMsg("adminMessage", error);
  adminCategories = data || [];
  renderAdminCategories();
  populateServiceSelects();
}

function renderAdminCategories() {
  const box = $("categoriesList");
  if (!box) return;
  box.replaceChildren();

  if (!adminCategories.length) return add(box, "p", "Wala pang categories.");

  adminCategories.forEach(category => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", category.name);
    add(row, "p", "Sort: " + category.sort_order);
    add(row, "p", "Status: " + (category.active ? "Active" : "Inactive"));
    box.appendChild(row);
  });
}

if ($("addCategoryBtn")) {
  $("addCategoryBtn").addEventListener("click", async () => {
    const name = $("categoryName")?.value.trim();
    const sortOrder = Number($("categorySort")?.value || 0);

    if (!name) return msg("adminMessage", "Ilagay ang category name.", true);

    const { error } = await db.from("categories").insert({
      name,
      sort_order: sortOrder,
      active: true
    });

    if (error) return errorMsg("adminMessage", error);
    if ($("categoryName")) $("categoryName").value = "";
    msg("adminMessage", "Category added.");
    await loadAdminCategories();
  });
}

// ADMIN PROVIDERS
async function loadAdminProviders() {
  const { data, error } = await db
    .from("providers")
    .select("id, name, base_url, enabled, created_at")
    .order("name");

  if (error) return errorMsg("adminMessage", error);
  adminProviders = data || [];
  renderAdminProviders();
  populateServiceSelects();
}

function renderAdminProviders() {
  const box = $("providersList");
  if (!box) return;
  box.replaceChildren();

  if (!adminProviders.length) return add(box, "p", "Wala pang providers.");

  adminProviders.forEach(provider => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", provider.name);
    add(row, "p", "URL: " + provider.base_url);
    add(row, "p", "Enabled: " + (provider.enabled ? "Yes" : "No"));
    box.appendChild(row);
  });
}

if ($("addProviderBtn")) {
  $("addProviderBtn").addEventListener("click", async () => {
    const name = $("providerName")?.value.trim();
    const baseUrl = $("providerUrl")?.value.trim();
    const enabled = $("providerEnabled")?.value === "true";

    if (!name || !baseUrl) {
      return msg("adminMessage", "Ilagay ang provider name at URL.", true);
    }

    try {
      new URL(baseUrl);
    } catch {
      return msg("adminMessage", "Hindi valid ang provider URL.", true);
    }

    const { error } = await db.from("providers").insert({
      name, base_url: baseUrl, enabled
    });

    if (error) return errorMsg("adminMessage", error);
    if ($("providerName")) $("providerName").value = "";
    if ($("providerUrl")) $("providerUrl").value = "";
    msg("adminMessage", "Provider added.");
    await loadAdminProviders();
  });
}

// ADMIN SERVICE DROPDOWNS
function populateServiceSelects() {
  const categorySelect = $("serviceCategory");
  const providerSelect = $("serviceProvider");

  if (categorySelect) {
    const previous = categorySelect.value;
    categorySelect.replaceChildren();
    const empty = el("option", "Select category");
    empty.value = "";
    categorySelect.appendChild(empty);

    adminCategories.forEach(category => {
      const option = el("option", category.name);
      option.value = category.id;
      categorySelect.appendChild(option);
    });
    categorySelect.value = previous;
  }

  if (providerSelect) {
    const previous = providerSelect.value;
    providerSelect.replaceChildren();
    const empty = el("option", "Select provider");
    empty.value = "";
    providerSelect.appendChild(empty);

    adminProviders.forEach(provider => {
      const option = el("option", provider.name);
      option.value = provider.id;
      providerSelect.appendChild(option);
    });
    providerSelect.value = previous;
  }
}

// ADMIN SERVICES
async function loadAdminServices() {
  const { data, error } = await db
    .from("services")
    .select("id, provider_id, provider_service_id, category_id, name, description, price, min_quantity, max_quantity, speed, active, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return errorMsg("adminMessage", error);
  adminServices = data || [];
  renderAdminServices();
  populateServiceSelects();
}

function renderAdminServices() {
  const box = $("adminServicesList");
  if (!box) return;
  box.replaceChildren();

  if (!adminServices.length) return add(box, "p", "Wala pang services.");

  adminServices.forEach(service => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", service.name);
    add(row, "p", "Price: " + money(service.price));
    add(row, "p", "Quantity: " + service.min_quantity + "–" + service.max_quantity);
    add(row, "p", "Status: " + (service.active ? "Active" : "Inactive"));

    button(row, "Edit service", () => {
      $("serviceId").value = service.id;
      $("serviceName").value = service.name || "";
      $("serviceDescription").value = service.description || "";
      $("serviceCategory").value = service.category_id || "";
      $("serviceProvider").value = service.provider_id || "";
      $("providerServiceId").value = service.provider_service_id || "";
      $("servicePrice").value = service.price ?? "";
      $("serviceMin").value = service.min_quantity ?? "";
      $("serviceMax").value = service.max_quantity ?? "";
      $("serviceSpeed").value = service.speed || "";
      $("serviceActive").value = String(service.active);
      msg("adminMessage", "Editing: " + service.name);
    });

    box.appendChild(row);
  });
}

function clearServiceForm() {
  [
    "serviceId", "serviceName", "serviceDescription",
    "providerServiceId", "servicePrice", "serviceMin",
    "serviceMax", "serviceSpeed"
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
      return msg("adminMessage", "Check service name, price, minimum at maximum quantity.", true);
    }

    if (!categoryId || !providerId) {
      return msg("adminMessage", "Pumili ng category at provider.", true);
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

    const btn = $("saveServiceBtn");
    btn.disabled = true;

    const result = id
      ? await db.from("services").update(payload).eq("id", id)
      : await db.from("services").insert(payload);

    btn.disabled = false;

    if (result.error) return errorMsg("adminMessage", result.error);

    msg("adminMessage", id ? "Service updated." : "Service added.");
    clearServiceForm();
    await loadAdminServices();
    await loadCustomerServices();
    await loadAdminOverview();
  });
}

// ADMIN ORDERS
async function loadAdminOrders() {
  const { data, error } = await db
    .from("orders")
    .select("id, user_id, service_id, provider_order_id, link, quantity, charge, status, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return errorMsg("adminMessage", error);
  adminOrders = data || [];
  renderAdminOrders();
}

function renderAdminOrders() {
  const box = $("adminOrdersList");
  if (!box) return;
  box.replaceChildren();

  const query = ($("orderSearch")?.value || "").toLowerCase();
  const orders = adminOrders.filter(order =>
    order.id.toLowerCase().includes(query) ||
    order.user_id.toLowerCase().includes(query) ||
    (order.status || "").toLowerCase().includes(query)
  );

  if (!orders.length) return add(box, "p", "Walang orders na nakita.");

  orders.forEach(order => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", "Order: " + order.id);
    add(row, "p", "User ID: " + order.user_id);
    add(row, "p", "Service ID: " + order.service_id);
    add(row, "p", "Quantity: " + order.quantity);
    add(row, "p", "Charge: " + money(order.charge));
    add(row, "p", "Status: " + order.status);
    add(row, "small", dateText(order.created_at));
    box.appendChild(row);
  });
}

if ($("orderSearch")) {
  $("orderSearch").addEventListener("input", renderAdminOrders);
}

// ADMIN TICKETS
async function loadAdminTickets() {
  const { data, error } = await db
    .from("tickets")
    .select("id, user_id, subject, message, status, admin_reply, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return errorMsg("adminMessage", error);
  adminTickets = data || [];
  renderAdminTickets();
}

function renderAdminTickets() {
  const box = $("ticketsList");
  if (!box) return;
  box.replaceChildren();

  if (!adminTickets.length) return add(box, "p", "Walang support tickets.");

  adminTickets.forEach(ticket => {
    const row = el("div", undefined, "admin-item");
    add(row, "strong", ticket.subject || "Support ticket");
    add(row, "p", "Ticket ID: " + ticket.id);
    add(row, "p", "User ID: " + ticket.user_id);
    add(row, "p", "Message: " + ticket.message);
    add(row, "p", "Status: " + ticket.status);
    add(row, "p", "Admin reply: " + (ticket.admin_reply || "No reply yet"));

    button(row, "Reply to ticket", () => {
      $("ticketId").value = ticket.id;
      $("ticketReply").value = ticket.admin_reply || "";
      $("ticketStatus").value = ticket.status || "open";
      msg("adminMessage", "Selected ticket: " + ticket.id);
    });

    box.appendChild(row);
  });
}

if ($("replyTicketBtn")) {
  $("replyTicketBtn").addEventListener("click", async () => {
    const ticketId = $("ticketId")?.value.trim();
    const reply = $("ticketReply")?.value.trim();
    const status = $("ticketStatus")?.value;

    if (!ticketId || !reply || !status) {
      return msg("adminMessage", "Ilagay ang ticket ID, reply at status.", true);
    }

    const { error } = await db.from("tickets")
      .update({ admin_reply: reply, status })
      .eq("id", ticketId);

    if (error) return errorMsg("adminMessage", error);

    msg("adminMessage", "Ticket reply saved.");
    await loadAdminTickets();
    await loadAdminOverview();
  });
}

// AUTH STATE
db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    section("auth", true);
    section("dashboard", false);
    section("adminDashboard", false);
  }

  if (event === "SIGNED_IN" && session?.user) {
    currentUser = session.user;
    setTimeout(() => loadProfile(), 0);
  }
});

// START APP
loadApp();
  
