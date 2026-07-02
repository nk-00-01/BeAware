/* ============================================================
   ScamAware — script.js
   ============================================================
   HOW TO CONNECT GOOGLE SHEETS:
   ─────────────────────────────
   1. Create a Google Sheet with two tabs:
      - Tab 1 "Reports":  columns → Timestamp | Company | URL | Platform | Description
      - Tab 2 "Survey":   columns → Label | Percentage

   2. Go to Extensions → Apps Script → paste the code from
      the comment block at the bottom of this file.
      Deploy as a Web App (anyone can access).

   3. Copy the deployed Web App URL and paste it below.
   ============================================================ */

/* ============================================================
   CONFIGURATION — EDIT THESE
   ============================================================ */
const SHEET_CONFIG = {
  // Paste your Google Apps Script Web App URL here:
  webAppUrl: "https://script.google.com/macros/s/AKfycby2Fz9Ww0E7YUKDhnXw4dOXLtgJrtmFhNqhNusLHdfjel-0Wv0Q98HbGNjmadWi3PKYKQ/exec",

  // Set to true once you've connected your Sheet:
  connected: true,
};

/* ============================================================
   SCAM FLAGS
   weight: 1 = minor, 2 = moderate, 3 = major red flag
   ============================================================ */
const SCAM_FLAGS = [
  { id: "fee",       label: "Asked for registration/training fee",  weight: 3 },
  { id: "nointv",    label: "No interview — immediate offer",        weight: 2 },
  { id: "salary",    label: "Unrealistically high salary",          weight: 2 },
  { id: "email",     label: "Recruiter used Gmail/Yahoo email",     weight: 2 },
  { id: "vague",     label: "Vague or generic job description",     weight: 1 },
  { id: "urgent",    label: "Urgent pressure to respond quickly",   weight: 2 },
  { id: "noweb",     label: "Company has no online presence",       weight: 2 },
  { id: "personal",  label: "Asked for personal/bank details early",weight: 3 },
];

const MAX_SCORE = SCAM_FLAGS.reduce((s, f) => s + f.weight, 0);

/* ============================================================
   SCAM SIGNS (for the Signs section)
   ============================================================ */
const SCAM_SIGNS = [
  { icon: "ti-cash",           title: "Upfront fees",          desc: "Asking for registration, training, or equipment fees before you even start work." },
  { icon: "ti-mail",           title: "Unofficial email",       desc: "Recruiters using Gmail or Yahoo instead of an official company domain email." },
  { icon: "ti-trending-up",    title: "Unrealistic salary",     desc: "Extremely high pay for minimal or no experience, with no proper interview process." },
  { icon: "ti-user-question",  title: "No interview",           desc: "Getting an instant job offer with zero screening, interview, or skill assessment." },
  { icon: "ti-file-x",         title: "Vague job description",  desc: "Role and responsibilities are very generic, unclear, or copy-pasted from elsewhere." },
  { icon: "ti-lock-open",      title: "Asks personal info early",desc: "Requesting Aadhaar, bank details, or PAN before issuing a formal offer letter." },
  { icon: "ti-world-off",      title: "No web presence",        desc: "The company has no LinkedIn page, website, or verifiable presence online." },
  { icon: "ti-clock-exclamation", title: "Urgency pressure",   desc: "Phrases like 'respond in 24 hours or lose the offer' to push quick decisions." },
];

/* ============================================================
   SAFETY TIPS
   ============================================================ */
const SAFETY_TIPS = [
  { title: "Verify the company on LinkedIn",    desc: "Search the company name on LinkedIn. Check that real employees and an official page exist." },
  { title: "Never pay money to get a job",       desc: "Legitimate companies never charge candidates for registration, training, uniforms, or ID cards." },
  { title: "Check the email domain",            desc: "A real company will email you from @companyname.com — not a Gmail or Yahoo address." },
  { title: "Look up company registration",       desc: "In India, check the MCA21 portal to verify the company is legally registered." },
  { title: "Cross-check on Glassdoor / Indeed", desc: "Search for reviews of the company on Glassdoor or Indeed. Scams rarely have any presence there." },
  { title: "Trust your instincts",               desc: "If an offer feels too good to be true or creates unusual urgency, it almost certainly is a scam." },
];

/* ============================================================
   SURVEY BAR CHART DATA
   Replace these with live data from your Google Sheet
   (see loadSurveyData below)
   ============================================================ */
const DEFAULT_BAR_DATA = [
  { label: "Asked for fees",            pct: 71 },
  { label: "Unrealistic salary offer",  pct: 58 },
  { label: "No proper interview",       pct: 54 },
  { label: "Gmail/unofficial email",    pct: 49 },
  { label: "Urgency/pressure tactics",  pct: 37 },
  { label: "No company website",        pct: 29 },
];

/* ============================================================
   HERO COUNTER ANIMATION
   ============================================================ */
function animateCounter(id, target, duration = 1800, prefix = "", suffix = "") {
  const el = document.getElementById(id);
  if (!el) return;
  const start = performance.now();
  function step(now) {
    const progress = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = prefix + Math.round(eased * target).toLocaleString() + suffix;
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

/* ============================================================
   BUILD SCAM FLAGS GRID
   ============================================================ */
function buildFlagsGrid() {
  const grid = document.getElementById("flagsGrid");
  if (!grid) return;

  SCAM_FLAGS.forEach((flag, i) => {
    const item = document.createElement("div");
    item.className = "flag-item";
    item.innerHTML = `
      <input type="checkbox" id="flag_${i}" />
      <label class="flag-label" for="flag_${i}">${flag.label}</label>
      <span class="flag-weight">${flag.weight === 3 ? "High" : flag.weight === 2 ? "Med" : "Low"}</span>
    `;

    // Toggle on click anywhere in the row
    item.addEventListener("click", (e) => {
      if (e.target.tagName !== "INPUT") {
        const cb = item.querySelector("input");
        cb.checked = !cb.checked;
      }
      item.classList.toggle("checked", item.querySelector("input").checked);
    });

    grid.appendChild(item);
  });
}

/* ============================================================
   SCAM CHECKER LOGIC
   ============================================================ */
function runCheck() {
  const checkboxes = document.querySelectorAll("#flagsGrid input[type='checkbox']");
  const resultCard  = document.getElementById("resultCard");
  const placeholder = document.getElementById("resultPlaceholder");
  const content     = document.getElementById("resultContent");
  const iconWrap    = document.getElementById("resultIconWrap");
  const icon        = document.getElementById("resultIcon");
  const verdict     = document.getElementById("resultVerdict");
  const scoreFill   = document.getElementById("scoreFill");
  const scorePct    = document.getElementById("scorePct");
  const detail      = document.getElementById("resultDetail");
  const flagsWrap   = document.getElementById("resultFlags");

  let score = 0;
  const triggeredFlags = [];

  checkboxes.forEach((cb, i) => {
    if (cb.checked) {
      score += SCAM_FLAGS[i].weight;
      triggeredFlags.push(SCAM_FLAGS[i].label);
    }
  });

  const pct = Math.round((score / MAX_SCORE) * 100);

  placeholder.style.display = "none";
  content.style.display      = "block";

  // Clear old classes
  iconWrap.className = "result-icon-wrap";
  icon.className     = "";
  verdict.className  = "result-verdict";
  scoreFill.className = "result-score-fill";

  setTimeout(() => {
    scoreFill.style.width = pct + "%";
    scorePct.textContent   = pct + "%";
  }, 50);

  if (score === 0) {
    iconWrap.classList.add("safe");
    icon.className  = "ti ti-shield-check";
    verdict.textContent = "Looks Safe";
    verdict.classList.add("safe");
    scoreFill.classList.add("safe");
    detail.textContent  = "No red flags selected. Good sign — but still verify the company independently before sharing any personal details.";
  } else if (pct < 45) {
    iconWrap.classList.add("warn");
    icon.className  = "ti ti-alert-triangle";
    verdict.textContent = "Suspicious — Verify Carefully";
    verdict.classList.add("warn");
    scoreFill.classList.add("warn");
    detail.textContent  = `${score} risk point${score > 1 ? "s" : ""} detected. Do thorough research on the company before proceeding.`;
  } else {
    iconWrap.classList.add("danger");
    icon.className  = "ti ti-alert-octagon";
    verdict.textContent = "High Scam Risk — Do Not Proceed";
    verdict.classList.add("danger");
    scoreFill.classList.add("danger");
    detail.textContent  = `${score} risk points (${pct}% danger score). Multiple major red flags detected. Do not share personal info or pay any money.`;
  }

  // Show triggered flags as tags
  flagsWrap.innerHTML = "";
  triggeredFlags.forEach((label) => {
    const tag = document.createElement("span");
    tag.className = "result-flag-tag";
    tag.textContent = label;
    flagsWrap.appendChild(tag);
  });
}

/* ============================================================
   BUILD SCAM SIGNS SECTION
   ============================================================ */
function buildSignsGrid() {
  const grid = document.getElementById("signsGrid");
  if (!grid) return;

  SCAM_SIGNS.forEach((sign) => {
    const card = document.createElement("div");
    card.className = "sign-card";
    card.innerHTML = `
      <div class="sign-icon"><i class="ti ${sign.icon}" aria-hidden="true"></i></div>
      <h3>${sign.title}</h3>
      <p>${sign.desc}</p>
    `;
    grid.appendChild(card);
  });
}

/* ============================================================
   BUILD TIPS SECTION
   ============================================================ */
function buildTips() {
  const list = document.getElementById("tipsList");
  if (!list) return;

  SAFETY_TIPS.forEach((tip, i) => {
    const item = document.createElement("div");
    item.className = "tip-item";
    item.innerHTML = `
      <div class="tip-num">${i + 1}</div>
      <div class="tip-content">
        <h4>${tip.title}</h4>
        <p>${tip.desc}</p>
      </div>
    `;
    list.appendChild(item);
  });
}

/* ============================================================
   BUILD BAR CHART
   ============================================================ */
function buildBarChart(data) {
  const container = document.getElementById("barChart");
  if (!container) return;
  container.innerHTML = "";

  data.forEach((row) => {
    const div = document.createElement("div");
    div.className = "bar-row";
    div.innerHTML = `
      <div class="bar-label">${row.label}</div>
      <div class="bar-track"><div class="bar-fill" style="width:0%"></div></div>
      <div class="bar-pct">${row.pct}%</div>
    `;
    container.appendChild(div);
  });

  // Animate bars in
  setTimeout(() => {
    container.querySelectorAll(".bar-fill").forEach((fill, i) => {
      fill.style.width = data[i].pct + "%";
    });
  }, 200);
}

/* ============================================================
   GOOGLE SHEETS — LOAD SURVEY DATA
   ─────────────────────────────────
   This fetches the "Survey" tab from your Google Sheet
   via your Apps Script Web App. Each row should have:
     Column A: Label (e.g. "Asked for fees")
     Column B: Percentage (e.g. 71)
   ============================================================ */
async function loadSurveyData() {
  if (!SHEET_CONFIG.connected || !SHEET_CONFIG.webAppUrl || SHEET_CONFIG.webAppUrl === "YOUR_GOOGLE_APPS_SCRIPT_URL_HERE") {
    buildBarChart(DEFAULT_BAR_DATA);
    return;
  }

  try {
    const url = `${SHEET_CONFIG.webAppUrl}?action=getSurvey`;
    const res  = await fetch(url);
    const data = await res.json();

    if (data && Array.isArray(data) && data.length > 0) {
      buildBarChart(data);
      document.getElementById("sheetStatus").innerHTML =
        '<i class="ti ti-circle-check" style="color:var(--safe)"></i> Live data loaded from Google Sheet.';
    } else {
      buildBarChart(DEFAULT_BAR_DATA);
    }
  } catch (err) {
    console.warn("Could not load survey data from Sheet:", err);
    buildBarChart(DEFAULT_BAR_DATA);
  }
}

/* ============================================================
   GOOGLE SHEETS — SUBMIT REPORT
   ─────────────────────────────
   Sends form data to your Apps Script Web App which appends
   a row to the "Reports" tab of your Google Sheet.
   ============================================================ */
async function submitReport(e) {
  e.preventDefault();

  const company  = document.getElementById("rCompany").value.trim();
  const url      = document.getElementById("rUrl").value.trim();
  const platform = document.getElementById("rPlatform").value;
  const desc     = document.getElementById("rDesc").value.trim();
  const btn      = document.getElementById("submitBtn");
  const success  = document.getElementById("formSuccess");
  const error    = document.getElementById("formError");

  success.style.display = "none";
  error.style.display   = "none";

  // Loading state
  btn.disabled   = true;
  btn.innerHTML  = '<span class="spinner"></span> Submitting...';

  const payload = {
    action:    "addReport",
    timestamp: new Date().toISOString(),
    company,
    url,
    platform,
    description: desc,
  };

  // If Sheet is connected, POST to Apps Script
  if (SHEET_CONFIG.connected && SHEET_CONFIG.webAppUrl !== "YOUR_GOOGLE_APPS_SCRIPT_URL_HERE") {
    try {
      await fetch(SHEET_CONFIG.webAppUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        mode: "no-cors", // Apps Script requires no-cors
      });

      // no-cors means we can't read the response — assume success if no exception
      showSuccess();
    } catch (err) {
      console.error("Sheet submission error:", err);
      showError();
    }
  } else {
    // Sheet not connected: just log and show success (for testing)
    console.log("Report (Sheet not connected):", payload);
    showSuccess();
  }

  function showSuccess() {
    success.style.display = "flex";
    document.getElementById("reportForm").reset();
    btn.disabled  = false;
    btn.innerHTML = '<i class="ti ti-send"></i> Submit Report';
    setTimeout(() => { success.style.display = "none"; }, 5000);
  }
  function showError() {
    error.style.display = "flex";
    btn.disabled  = false;
    btn.innerHTML = '<i class="ti ti-send"></i> Submit Report';
  }
}

/* ============================================================
   MOBILE MENU
   ============================================================ */
function closeMobile() {
  document.getElementById("mobileMenu").classList.remove("open");
}

document.addEventListener("DOMContentLoaded", () => {
  const hamburger = document.getElementById("hamburger");
  const mobileMenu = document.getElementById("mobileMenu");
  if (hamburger) {
    hamburger.addEventListener("click", () => mobileMenu.classList.toggle("open"));
  }
});

/* ============================================================
   INITIALISE
   ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  buildFlagsGrid();
  buildSignsGrid();
  buildTips();
  loadSurveyData();

  // Counter animations
  animateCounter("stat1", 142);
  animateCounter("stat2", 248);
  animateCounter("stat3", 8);
});

/* ============================================================
   GOOGLE APPS SCRIPT — PASTE THIS INTO YOUR APPS SCRIPT EDITOR
   ============================================================

   Steps:
   1. Open your Google Sheet
   2. Extensions → Apps Script
   3. Delete all existing code, paste the code below
   4. Click Deploy → New Deployment → Web App
      - Execute as: Me
      - Who has access: Anyone
   5. Click Deploy, copy the URL, paste it into SHEET_CONFIG.webAppUrl above
   6. Set SHEET_CONFIG.connected = true

   ─────────────────────────────────────────────────────────────

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss   = SpreadsheetApp.getActiveSpreadsheet();

    if (data.action === "addReport") {
      var sheet = ss.getSheetByName("Reports") || ss.insertSheet("Reports");
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(["Timestamp","Company","URL","Platform","Description"]);
      }
      sheet.appendRow([data.timestamp, data.company, data.url, data.platform, data.description]);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  var params = e.parameter;
  var ss     = SpreadsheetApp.getActiveSpreadsheet();

  if (params.action === "getSurvey") {
    var sheet = ss.getSheetByName("Survey");
    if (!sheet) return ContentService.createTextOutput("[]").setMimeType(ContentService.MimeType.JSON);

    var rows = sheet.getDataRange().getValues();
    var result = rows.slice(1).map(function(row) {
      return { label: row[0], pct: Number(row[1]) };
    });

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON)
      .setHeaders({ "Access-Control-Allow-Origin": "*" });
  }

  return ContentService.createTextOutput("{}").setMimeType(ContentService.MimeType.JSON);
}

   ─────────────────────────────────────────────────────────────
   END OF APPS SCRIPT CODE
   ============================================================ */
