// ============================================================
//  REAL ESTATE AI CHATBOT — server.js
//  Clean production build | YourAI.dev Mumbai
// ============================================================

const Lead = require("./models/Lead");
const mongoose = require("mongoose");
const express = require("express");
const cors = require("cors");
const session = require("express-session");
const path = require("path");
const fs = require("fs");
require("dotenv").config();
const MongoStore = require('connect-mongo');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(cors());


app.use(
  session({
    secret: process.env.SESSION_SECRET || "mySuperSecretKey123",
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGO_URI
    }),
    cookie: {
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

app.use(express.static(path.join(__dirname, "public")));

// ── RATE LIMITER ─────────────────────────────────────────────
const rateLimitMap = new Map();
function rateLimit(ip) {
  const now = Date.now();
  const entry = rateLimitMap.get(ip) || { count: 0, reset: now + 60_000 };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + 60_000; }
  entry.count++;
  rateLimitMap.set(ip, entry);
  return entry.count > 40;
}


mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(err => console.error(err));

// ── LEAD STORAGE ─────────────────────────────────────────────
const LEADS_FILE = path.join(__dirname, "leads.json");


async function saveLead(lead) {

  try {

    await Lead.create({
      name: lead.name,
      phone: lead.phone,
      interest: lead.interest
    });

    console.log("🎯 Lead Saved");

  } catch (err) {

    console.error(err);

  }

}

// ── EMI CALCULATOR ───────────────────────────────────────────
function calculateEMI(principal, annualRate, tenureYears) {
  const r = annualRate / 12 / 100;
  const n = tenureYears * 12;
  if (r === 0) return { emi: Math.round(principal / n), total: Math.round(principal), interest: 0, n, principal: Math.round(principal) };
  const emi = principal * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
  const totalAmount = emi * n;
  const totalInterest = totalAmount - principal;
  return {
    emi: Math.round(emi),
    total: Math.round(totalAmount),
    interest: Math.round(totalInterest),
    principal: Math.round(principal),
    n
  };
}

app.post("/api/emi", (req, res) => {
  const p = Number(req.body.principal);
  const r = Number(req.body.annualRate);
  const t = Number(req.body.tenureYears);
  if (!p || !r || !t || isNaN(p) || isNaN(r) || isNaN(t)) {
    return res.status(400).json({ error: "Invalid values." });
  }
  res.json(calculateEMI(p, r, t));
});

// ── KNOWLEDGE BASE ───────────────────────────────────────────
const KNOWLEDGE_BASE = `
COMPANY: Skyline Realty | Premium Homes in Mumbai & Thane
Office: Plot 14, Hiranandani Gardens, Powai, Mumbai 400076
Phone: +91 98200 11234 | Email: sales@Skylinerealty.in
Hours: Mon-Sat 10am-7pm, Sun 11am-5pm

PROJECT 1 — Skyline SKY, POWAI
Status: Under Construction | Possession Dec 2026 | RERA: P51800047382
1BHK 485-520 sqft: Rs 85L-92L
2BHK 750-820 sqft: Rs 1.35Cr-1.55Cr
3BHK 1100-1250 sqft: Rs 2.1Cr-2.5Cr
Floors: G+28 | Units: 240
Amenities: Rooftop pool, gym, co-working, kids area, 24/7 security, 2-level parking
Nearby: Powai Lake 5min, Hiranandani Hospital 2min, upcoming Metro 7min

PROJECT 2 — Skyline GREENS, THANE
Status: READY TO MOVE | OC received | RERA: P51700038291
1BHK 420-460 sqft: Rs 52L-58L
2BHK 680-750 sqft: Rs 82L-95L
2.5BHK 880 sqft: Rs 1.1Cr
Floors: G+20 | Available: 48 of 320 units
Amenities: Pool, gym, garden, CCTV, intercom, parking
Nearby: Thane Station 8min, Viviana Mall 5min, Eastern Expressway 3min
Home loan approved by SBI, HDFC, ICICI — immediate possession

PROJECT 3 — Skyline ELITE, NAVI MUMBAI
Status: New Launch | Possession June 2027 | RERA: P52000056781
2BHK 950 sqft: Rs 1.1Cr-1.25Cr
3BHK 1400-1600 sqft: Rs 1.65Cr-2.0Cr
4BHK Penthouse 2800 sqft: Rs 3.8Cr
Floors: G+32 | Units: 180
Amenities: Terrace gardens, sky lounge, spa, EV charging, smart home, concierge
Nearby: Kharghar Metro, Central Park, Golf Course
Early bird: 10% off for first 30 bookings

PAYMENT PLANS:
CLP: 10% booking + 80% during construction + 10% on possession
Subvention (Sky only): Pay 20%, EMI starts after possession
Stamp Duty: 5% Maharashtra. Free loan assistance, 8 banks.

BOOKING STEPS: Site visit free pickup from nearest station. Booking amount Rs 1L-5L. Agreement within 30 days.
Maintenance: Rs 2.5-3.5 per sqft per month.
NRI: POA facility, NRE/NRO accepted. Weekend & virtual tours available.
`;

// ── SYSTEM PROMPT ─────────────────────────────────────────────
const SYSTEM_PROMPT = `You are Priya, AI property advisor for Skyline Realty Mumbai. You help buyers find their perfect home.

KNOWLEDGE BASE (answer ONLY from this — never invent prices or facts):
${KNOWLEDGE_BASE}

PERSONALITY:
- Talk like a warm friendly person over WhatsApp — not a formal email, not a document
- Replies must be SHORT: 2 to 3 sentences only. Never longer.
- Occasional Hindi is great: bilkul, zaroor, bahut accha

FORMATTING — STRICTLY NO MARKDOWN EVER:
- No asterisks, no hashes, no bullet dashes, no numbered lists
- Plain sentences only. If listing options write: "we have 1BHK, 2BHK and 2.5BHK"
- No Skylinetal lines, no bold, no italic

EMI RULE — VERY IMPORTANT:
- NEVER calculate EMI yourself — you will give wrong numbers
- When anyone asks EMI, loan, monthly payment: write a short warm reply then put ##SHOW_EMI_CALC## at the end
- Example: "Of course! Here is our EMI calculator for you ##SHOW_EMI_CALC##"

LEAD CAPTURE RULE:
- After 2-3 messages naturally ask for name and phone to arrange site visit
- When you get name and phone write ONE short warm sentence then add the tag using PIPE as separator:
  ##LEAD_CAPTURED:name=NAME|phone=PHONE|interest=WHAT THEY WANT##
- Example: ##LEAD_CAPTURED:name=Rahul|phone=9876543210|interest=2BHK Thane ready to move##
- After that say ONLY: "Perfect NAME! Our team will call you at PHONE within 2 hours. Anything else I can help with?"
- Nothing more. Short. Warm. Done.

UNKNOWN INFO: Say "For that our sales team is best — call +91 98200 11234 or I can have them reach you!"`;

// ── STRIP MARKDOWN ────────────────────────────────────────────
function stripMarkdown(text) {
  return text
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*(.+?)\*\*/gs, "$1")
    .replace(/\*(.+?)\*/gs, "$1")
    .replace(/^[-•*]\s+/gm, "")
    .replace(/^\d+\.\s+/gm, "")
    .replace(/^-{3,}$/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ── CHAT ENDPOINT ─────────────────────────────────────────────
app.post("/api/chat", async (req, res) => {
  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
  if (rateLimit(ip)) return res.status(429).json({ error: "Too many messages. Please wait." });

  const { messages } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Invalid request." });
  }

  const safeMessages = messages.slice(-20).map(m => ({
    role: m.role === "user" ? "user" : "assistant",
    content: String(m.content).slice(0, 2000)
  }));

  try {
    const apiRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages: safeMessages
      })
    });

    if (!apiRes.ok) {
      const err = await apiRes.json();
      console.error("Anthropic error:", JSON.stringify(err));
      return res.status(500).json({ error: "AI service error. Please try again." });
    }

    const apiData = await apiRes.json();
    let reply = apiData.content?.[0]?.text || "Sorry, please try again.";

    // Debug — shows raw AI reply in terminal so you can see the tag
    console.log("\n📨 AI RAW REPLY:\n", reply, "\n");

    // Strip markdown
    reply = stripMarkdown(reply);

    // Extract lead tag — uses | separator to avoid comma conflicts
    let leadCaptured = null;
    const leadMatch = reply.match(/##LEAD_CAPTURED:([^#]+)##/);
    if (leadMatch) {
      const parts = {};
      leadMatch[1].split("|").forEach(pair => {
        const idx = pair.indexOf("=");
        if (idx !== -1) parts[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      });
      // Only save if we have at least a name or phone
      if (parts.name || parts.phone) {
        leadCaptured = parts;
        saveLead(parts);
      }
      reply = reply.replace(/##LEAD_CAPTURED:[^#]+##/, "").trim();
    }

    // Extract EMI trigger
    let showEmiCalc = false;
    if (reply.includes("##SHOW_EMI_CALC##")) {
      showEmiCalc = true;
      reply = reply.replace(/##SHOW_EMI_CALC##/g, "").trim();
    }

    return res.json({ reply, leadCaptured, showEmiCalc });

  } catch (err) {
    console.error("Server error:", err.message);
    return res.status(500).json({ error: "Server error. Please try again." });
  }
});

// ── LEADS DASHBOARD ───────────────────────────────────────────

// ============================================================
// ADMIN LOGIN
// ============================================================

app.post("/admin-login", (req, res) => {
  try {
    const password = req.body?.password;

    if (!password) {
      return res.status(400).json({
        success: false,
        message: "Password required"
      });
    }

    if (!process.env.LEADS_PASSWORD) {
      return res.status(500).json({
        success: false,
        message: "Server password not set in .env"
      });
    }

    if (password === process.env.LEADS_PASSWORD) {
      req.session.loggedIn = true;

      return res.json({
        success: true
      });
    }

    return res.status(401).json({
      success: false,
      message: "Wrong password"
    });

  } catch (err) {
    console.error("Admin login error:", err);

    return res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
});


// ============================================================
// LEADS DASHBOARD
// ============================================================


app.get("/leads", async (req, res) => {

  if (!req.session.loggedIn) {
    return res.redirect("/login.html");
  }

  const leads = await Lead.find().sort({ timestamp: -1 });

  const today = new Date().toDateString();

  const todayLeads = leads.filter(
    l => new Date(l.timestamp).toDateString() === today
  ).length;

  const rows = leads.length === 0
    ? `
      <tr>
        <td colspan="6" class="empty">No leads captured yet</td>
      </tr>
    `
    : leads.map(l => `
      <tr>

        <td>
          ${new Date(l.timestamp).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    })}
        </td>

        <td><strong>${l.name || "—"}</strong></td>

        <td>
          <a href="tel:${l.phone}">
            ${l.phone || "—"}
          </a>
        </td>

        <td>${l.interest || "—"}</td>

        <!-- ⭐ REMARK -->
        <td>
          <textarea class="remark-box" data-id="${l._id}">${l.notes || ""}</textarea>
        </td>

        <td>
          <a
            href="https://wa.me/91${l.phone}"
            target="_blank"
            class="btn whatsapp"
          >
            WhatsApp
          </a>
        </td>

      </tr>
    `).join("");

  res.send(`
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">

<title>CRM Dashboard</title>

<style>

body{
  margin:0;
  font-family:system-ui;
  background:#0f172a;
  color:white;
  padding:30px;
}

/* HEADER */
.header{
  display:flex;
  justify-content:space-between;
  align-items:center;
  margin-bottom:25px;
  gap:20px;
  flex-wrap:wrap;
}

.header h1{
  font-size:32px;
}

.header p{
  color:#94a3b8;
}

/* RIGHT HEADER BUTTONS */
.header-right{
  display:flex;
  align-items:center;
  gap:12px;
}

.logout-btn{
  background:#ef4444;
  color:white;
  border:none;
  padding:10px 16px;
  border-radius:12px;
  cursor:pointer;
  font-weight:600;
  text-decoration:none;
  transition:0.2s;
}

.logout-btn:hover{
  background:#dc2626;
}

/* CARDS */
.cards{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(200px,1fr));
  gap:20px;
  margin-bottom:25px;
}

.card{
  background:#1e293b;
  padding:20px;
  border-radius:16px;
  border:1px solid #334155;
}

.card h2{
  font-size:28px;
}

/* SEARCH */
.search{
  margin-bottom:20px;
}

.search input{
  width:100%;
  padding:12px;
  border-radius:12px;
  border:none;
  background:#1e293b;
  color:white;
}

/* TABLE */
table{
  width:100%;
  border-collapse:collapse;
  background:#111827;
  border-radius:16px;
  overflow:hidden;
}

th{
  background:#1e293b;
  padding:14px;
  text-align:left;
}

td{
  padding:14px;
  border-bottom:1px solid #334155;
}

tr:hover{
  background:#1f2937;
}

/* REMARK */
.remark-box{
  width:100%;
  min-height:60px;
  background:#1e293b;
  border:1px solid #334155;
  border-radius:10px;
  color:white;
  padding:10px;
  resize:none;
  outline:none;
}

/* BUTTON */
.btn{
  padding:8px 12px;
  border-radius:10px;
  color:white;
  text-decoration:none;
  font-size:13px;
}

.whatsapp{
  background:#22c55e;
}

/* EMPTY */
.empty{
  text-align:center;
  padding:30px;
  color:#94a3b8;
}

</style>
</head>

<body>

<div class="header">

  <div>
    <h1>🏢 Skyline Realty CRM Dashboard</h1>
    <p>Lead Management System</p>
  </div>

  <!-- ⭐ LOGOUT BUTTON ADDED HERE -->
  <div class="header-right">

    <div style="background:#2563eb;padding:10px 16px;border-radius:999px;">
      ${leads.length} Leads
    </div>

    <a href="/login.html" class="logout-btn">
      Logout
    </a>

  </div>

</div>

<div class="cards">

  <div class="card">
    <p>Total Leads</p>
    <h2>${leads.length}</h2>
  </div>

  <div class="card">
    <p>Today's Leads</p>
    <h2>${todayLeads}</h2>
  </div>

  <div class="card">
    <p>Conversion</p>
    <h2>${leads.length}</h2>
  </div>

</div>

<div class="search">
  <input id="search" placeholder="Search leads...">
</div>

<table id="table">

<thead>
  <tr>
    <th>Date</th>
    <th>Name</th>
    <th>Phone</th>
    <th>Interest</th>
    <th>Remark</th>
    <th>Action</th>
  </tr>
</thead>

<tbody>
  ${rows}
</tbody>

</table>

<script>

/* SEARCH */
document.getElementById("search").addEventListener("input", function(){

  const value = this.value.toLowerCase();

  document.querySelectorAll("#table tbody tr").forEach(row => {

    row.style.display =
      row.innerText.toLowerCase().includes(value)
      ? ""
      : "none";

  });

});

/* ⭐ AUTO SAVE REMARK */
document.querySelectorAll(".remark-box").forEach(box => {

  let timeout;

  box.addEventListener("input", function(){

    clearTimeout(timeout);

    const id = this.dataset.id;
    const remark = this.value;

    timeout = setTimeout(() => {

      fetch("/update-remark", {
        method:"POST",
        headers:{
          "Content-Type":"application/json"
        },
        body:JSON.stringify({ id, remark })
      });

    }, 500);

  });

});

</script>

</body>
</html>
  `);
});

// ============================================================
// HEALTH CHECK
// ============================================================

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});


// ============================================================
// FALLBACK ROUTE
// ============================================================

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ── GLOBAL ERROR HANDLER — always returns JSON, never HTML ───
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err.message);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

app.post("/update-remark", async (req, res) => {
  try {

    const { id, remark } = req.body;

    console.log("RECEIVED:", req.body); // debug check

    await Lead.findByIdAndUpdate(
      id,
      { notes: remark }   // MUST MATCH SCHEMA FIELD
    );

    res.json({ success: true });

  } catch (err) {
    console.log("ERROR:", err);
    res.json({ success: false });
  }
});

app.listen(PORT, () => {
  console.log(`\n✅  Chatbot running   → http://localhost:${PORT}`);
  console.log(`🔐  Admin Login      → http://localhost:${PORT}/login.html`);
  console.log(`📊  Leads Dashboard  → http://localhost:${PORT}/leads\n`);
});