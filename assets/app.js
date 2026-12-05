
const { createClient } = supabase;

const db = createClient(
  SMM_CONFIG.SUPABASE_URL,
  SMM_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = id => document.getElementById(id);

function message(text) {
  $("message").textContent = text;
}

async function loadDashboard() {
  const { data: { user } } = await db.auth.getUser();

  if (!user) {
    $("auth").hidden = false;
    $("dashboard").hidden = true;
    $("logoutBtn").hidden = true;
    return;
  }

  const { data: profile, error } = await db
    .from("profiles")
    .select("username,role,status")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    message("Unable to load your profile.");
    return;
  }

  if (profile.status !== "active") {
    await db.auth.signOut();
    message("Your account is suspended or banned.");
    return;
  }

  const { data: wallet } = await db
    .from("wallets")
    .select("balance")
    .eq("user_id", user.id)
    .single();

  $("auth").hidden = true;
  $("dashboard").hidden = false;
  $("logoutBtn").hidden = false;

  $("username").textContent = profile.username;
  $("accountStatus").textContent = profile.status;
  $("balance").textContent =
    Number(wallet?.balance || 0).toFixed(2);

  $("roleText").textContent =
    profile.role === "admin"
      ? "Administrator account"
      : "Customer account";
}

$("registerBtn").onclick = async () => {
  const username = $("regUsername").value.trim();
  const email = $("regEmail").value.trim();
  const password = $("regPassword").value;

  if (!username || !email || password.length < 8) {
    return message("Enter username, valid email and password (8+ characters).");
  }

  const { error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: { username }
    }
  });

  if (error) return message(error.message);

  message("Registration submitted. Check your email for confirmation.");
};

$("loginBtn").onclick = async () => {
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) return message(error.message);

  await loadDashboard();
};

$("logoutBtn").onclick = async () => {
  await db.auth.signOut();
  await loadDashboard();
};

db.auth.onAuthStateChange(() => {
  setTimeout(loadDashboard, 0);
});

loadDashboard();
