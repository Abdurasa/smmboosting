
const { createClient } = supabase;

const db = createClient(
  SMM_CONFIG.SUPABASE_URL,
  SMM_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = id => document.getElementById(id);

let allServices = [];
let categoryNames = {};

function showMessage(text) {
  $("message").textContent = text;
}

function showDashboardMessage(text) {
  $("dashboardMessage").textContent = text;
}

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;

  if (className) {
    element.className = className;
  }

  return element;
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

// LOAD PROFILE AND DASHBOARD
async function loadDashboard() {
  const { data: { user }, error: authError } =
    await db.auth.getUser();

  if (authError) {
    showAuth();
    showMessage("Authentication error: " + authError.message);
    return;
  }

  if (!user) {
    showAuth();
    return;
  }

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("id, username, role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    showAuth();
    showMessage(
      "Profile error: " + profileError.message
    );
    return;
  }

  if (!profile) {
    showAuth();
    showMessage(
      "Your profile record is missing. Contact the administrator."
    );
    return;
  }

  if (profile.status !== "active") {
    await db.auth.signOut();
    showAuth();
    showMessage("Your account is suspended or banned.");
    return;
  }

  showDashboard();
  showMessage("");

  $("username").textContent = profile.username || "User";
  $("accountStatus").textContent = profile.status || "Unknown";

  $("roleText").textContent =
    profile.role === "admin"
      ? "Administrator account"
      : "Customer account";

  await loadWallet(user.id);
  await loadServices();
  await loadOrders(user.id);
}

// LOAD WALLET
async function loadWallet(userId) {
  const { data, error } = await db
    .from("wallets")
    .select("balance")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    $("balance").textContent = "Unavailable";
    showDashboardMessage("Wallet error: " + error.message);
    return;
  }

  $("balance").textContent = formatMoney(data?.balance || 0);
}

// LOAD CATEGORIES AND SERVICES
async function loadServices() {
  const list = $("servicesList");
  list.replaceChildren(
    makeElement("p", "Loading services...")
  );

  const [serviceResult, categoryResult] = await Promise.all([
    db.from("services")
      .select("id, category_id, name, description, price, min_quantity, max_quantity, speed")
      .eq("active", true)
      .order("name"),

    db.from("categories")
      .select("id, name")
      .eq("active", true)
  ]);

  if (serviceResult.error) {
    list.replaceChildren(
      makeElement("p", "Services error: " + serviceResult.error.message)
    );
    return;
  }

  if (categoryResult.error) {
    list.replaceChildren(
      makeElement("p", "Categories error: " + categoryResult.error.message)
    );
    return;
  }

  allServices = serviceResult.data || [];
  categoryNames = {};

  (categoryResult.data || []).forEach(category => {
    categoryNames[category.id] = category.name;
  });

  renderServices();
}

function renderServices() {
  const list = $("servicesList");
  const search = $("serviceSearch").value.trim().toLowerCase();

  list.replaceChildren();

  const filtered = allServices.filter(service => {
    const name = (service.name || "").toLowerCase();
    const description = (service.description || "").toLowerCase();
    const category = (
      categoryNames[service.category_id] || ""
    ).toLowerCase();

    return (
      name.includes(search) ||
      description.includes(search) ||
      category.includes(search)
    );
  });

  if (!filtered.length) {
    list.append(
      makeElement("p", "No active services found.")
    );
    return;
  }

  filtered.forEach(service => {
    const card = document.createElement("div");
    card.className = "service-card";

    card.append(
      makeElement("h3", service.name || "Unnamed service"),
      makeElement(
        "p",
        "Category: " +
        (categoryNames[service.category_id] || "Other")
      ),
      makeElement(
        "p",
        service.description || "No description available."
      ),
      makeElement(
        "p",
        "Price: ₱" + formatMoney(service.price)
      ),
      makeElement(
        "p",
        "Minimum: " + service.min_quantity
      ),
      makeElement(
        "p",
        "Maximum: " + service.max_quantity
      ),
      makeElement(
        "p",
        "Speed: " + (service.speed || "Not specified")
      )
    );

    list.append(card);
  });
}

// LOAD ORDER HISTORY
async function loadOrders(userId) {
  const list = $("ordersList");

  list.replaceChildren(
    makeElement("p", "Loading orders...")
  );

  const { data, error } = await db
    .from("orders")
    .select("id, service_id, quantity, charge, status, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    list.replaceChildren(
      makeElement("p", "Orders error: " + error.message)
    );
    return;
  }

  list.replaceChildren();

  if (!data || data.length === 0) {
    list.append(
      makeElement("p", "You don't have any orders yet.")
    );
    return;
  }

  const serviceMap = {};

  allServices.forEach(service => {
    serviceMap[service.id] = service.name;
  });

  data.forEach(order => {
    const card = document.createElement("div");
    card.className = "order-card";

    const date = order.created_at
      ? new Date(order.created_at).toLocaleString()
      : "Unknown date";

    card.append(
      makeElement(
        "h3",
        serviceMap[order.service_id] || "Service"
      ),
      makeElement("p", "Order ID: " + order.id),
      makeElement("p", "Quantity: " + order.quantity),
      makeElement(
        "p",
        "Charge: ₱" + formatMoney(order.charge)
      ),
      makeElement(
        "p",
        "Status: " + (order.status || "Pending")
      ),
      makeElement("small", date)
    );

    list.append(card);
  });
}

// REGISTER
$("registerBtn").onclick = async () => {
  const username = $("regUsername").value.trim();
  const email = $("regEmail").value.trim();
  const password = $("regPassword").value;

  if (!username || !email || password.length < 8) {
    showMessage(
      "Enter username, email and password with at least 8 characters."
    );
    return;
  }

  $("registerBtn").disabled = true;
  showMessage("Creating account...");

  const { error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: { username },
      emailRedirectTo:
        window.location.origin + window.location.pathname
    }
  });

  $("registerBtn").disabled = false;

  if (error) {
    showMessage("Registration error: " + error.message);
    return;
  }

  showMessage(
    "Registration submitted. Check your email to confirm your account."
  );
};

// LOGIN
$("loginBtn").onclick = async () => {
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  $("loginBtn").disabled = true;
  showMessage("Logging in...");

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  $("loginBtn").disabled = false;

  if (error) {
    showMessage("Login error: " + error.message);
    return;
  }

  await loadDashboard();
};

// LOGOUT
$("logoutBtn").onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    showDashboardMessage("Logout error: " + error.message);
    return;
  }

  showAuth();
  showMessage("You have logged out.");
};

// SEARCH SERVICES
$("serviceSearch").addEventListener("input", renderServices);

// AUTH STATE
db.auth.onAuthStateChange(() => {
  setTimeout(() => {
    loadDashboard();
  }, 0);
});

// START APP
loadDashboard();
    
