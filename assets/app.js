
const { createClient } = supabase;

const db = createClient(
  SMM_CONFIG.SUPABASE_URL,
  SMM_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = id => document.getElementById(id);

let allServices = [];
let serviceNames = {};

function message(text) {
  $("message").textContent = text;
}

function dashboardMessage(text) {
  $("dashboardMessage").textContent = text;
}

function showAuth() {
  $("auth").hidden = false;
  $("dashboard").hidden = true;
  $("logoutBtn").hidden = true;
}

function showDashboard() {
  $("auth").hidden = true;
  $("dashboard").hidden = false;
  $("logoutBtn").hidden = false;
}

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

async function loadServices() {
  const list = $("servicesList");
  list.replaceChildren(makeElement("p", "Loading services..."));

  const [servicesResult, categoriesResult] = await Promise.all([
    db.from("services")
      .select("id, category_id, name, description, price, min_quantity, max_quantity, speed")
      .eq("active", true)
      .order("name"),

    db.from("categories")
      .select("id, name")
      .eq("active", true)
  ]);

  if (servicesResult.error) {
    list.replaceChildren(
      makeElement("p", "Unable to load services. Please try again.")
    );
    return;
  }

  const categories = {};
  (categoriesResult.data || []).forEach(category => {
    categories[category.id] = category.name;
  });

  allServices = servicesResult.data || [];
  serviceNames = {};

  allServices.forEach(service => {
    serviceNames[service.id] = service.name;
  });

  renderServices(categories);
}

function renderServices(categories = {}) {
  const list = $("servicesList");
  const search = $("serviceSearch").value.trim().toLowerCase();

  list.replaceChildren();

  const filtered = allServices.filter(service =>
    service.name.toLowerCase().includes(search) ||
    (service.description || "").toLowerCase().includes(search) ||
    (categories[service.category_id] || "").toLowerCase().includes(search)
  );

  if (!filtered.length) {
    list.append(makeElement("p", "No services found."));
    return;
  }

  filtered.forEach(service => {
    const card = document.createElement("div");
    card.className = "service-card";

    card.append(
      makeElement("h3", service.name),
      makeElement("p", categories[service.category_id] || "Other category"),
      makeElement("p", service.description || "No description available."),
      makeElement("p", "Price: ₱" + formatMoney(service.price)),
      makeElement(
        "p",
        "Quantity: " + service.min_quantity + " - " + service.max_quantity
      ),
      makeElement("p", "Speed: " + (service.speed || "Not specified"))
    );

    list.append(card);
  });
}

async function loadOrders(userId) {
  const list = $("ordersList");
  list.replaceChildren(makeElement("p", "Loading orders..."));

  const { data, error } = await db
    .from("orders")
    .select("id, service_id, quantity, charge, status, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    list.replaceChildren(
      makeElement("p", "Unable to load order history.")
    );
    return;
  }

  list.replaceChildren();

  if (!data || data.length === 0) {
    list.append(makeElement("p", "You don't have any orders yet."));
    return;
  }

  data.forEach(order => {
    const card = document.createElement("div");
    card.className = "order-card";

    const serviceName =
      serviceNames[order.service_id] || "Service";

    const date = order.created_at
      ? new Date(order.created_at).toLocaleString()
      : "Date unavailable";

    card.append(
      makeElement("h3", serviceName),
      makeElement("p", "Order ID: " + order.id),
      makeElement("p", "Quantity: " + order.quantity),
      makeElement("p", "Charge: ₱" + formatMoney(order.charge)),
      makeElement("p", "Status: " + order.status),
      makeElement("small", date)
    );

    list.append(card);
  });
}

async function loadDashboard() {
  const { data: { user }, error: authError } = await db.auth.getUser();

  if (authError || !user) {
    showAuth();
    return;
  }

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("username, role, status")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    showAuth();
    message("Profile not found. Please contact the administrator.");
    return;
  }

  if (profile.status !== "active") {
    await db.auth.signOut();
    showAuth();
    message("Your account is suspended or banned.");
    return;
  }

  const { data: wallet, error: walletError } = await db
    .from("wallets")
    .select("balance")
    .eq("user_id", user.id)
    .maybeSingle();

  showDashboard();

  $("username").textContent = profile.username || "User";
  $("accountStatus").textContent = profile.status;
  $("balance").textContent = formatMoney(wallet?.balance || 0);

  $("roleText").textContent =
    profile.role === "admin"
      ? "Administrator account"
      : "Customer account";

  if (walletError) {
    dashboardMessage("Wallet balance could not be loaded.");
  } else {
    dashboardMessage("");
  }

  await loadServices();
  await loadOrders(user.id);
}

$("registerBtn").onclick = async () => {
  const username = $("regUsername").value.trim();
  const email = $("regEmail").value.trim();
  const password = $("regPassword").value;

  if (!username || !email || password.length < 8) {
    message("Enter a username, valid email and password with at least 8 characters.");
    return;
  }

  $("registerBtn").disabled = true;

  const { error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: { username },
      emailRedirectTo: window.location.origin + window.location.pathname
    }
  });

  $("registerBtn").disabled = false;

  if (error) {
    message(error.message);
    return;
  }

  message("Registration submitted. Check your email to confirm your account.");
};

$("loginBtn").onclick = async () => {
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  if (!email || !password) {
    message("Enter your email and password.");
    return;
  }

  $("loginBtn").disabled = true;

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  $("loginBtn").disabled = false;

  if (error) {
    message(error.message);
    return;
  }

  message("");
  await loadDashboard();
};

$("logoutBtn").onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    dashboardMessage("Unable to log out. Please try again.");
    return;
  }

  showAuth();
  message("You have logged out.");
};

$("serviceSearch").addEventListener("input", () => {
  loadServicesForSearch();
});

function loadServicesForSearch() {
  const categories = {};
  // Category names are loaded again from the available service data.
  // Search by service name and description.
  const search = $("serviceSearch").value.trim().toLowerCase();
  const list = $("servicesList");

  list.replaceChildren();

  const filtered = allServices.filter(service =>
    service.name.toLowerCase().includes(search) ||
    (service.description || "").toLowerCase().includes(search)
  );

  if (!filtered.length) {
    list.append(makeElement("p", "No services found."));
    return;
  }

  filtered.forEach(service => {
    const card = document.createElement("div");
    card.className = "service-card";

    card.append(
      makeElement("h3", service.name),
      makeElement("p", service.description || "No description available."),
      makeElement("p", "Price: ₱" + formatMoney(service.price)),
      makeElement("p", "Quantity: " + service.min_quantity + " - " + service.max_quantity)
    );

    list.append(card);
  });
}

db.auth.onAuthStateChange(() => {
  setTimeout(loadDashboard, 0);
});

loadDashboard();
    
