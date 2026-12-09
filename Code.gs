const APP_PIN = "1234";
const SHEET_NAME = "Policies";

const HEADERS = [
  "Policy_ID",
  "Client_Name",
  "Phone",
  "Email",
  "Policy_Number",
  "Insurer",
  "Policy_Type",
  "Sum_Assured",
  "Premium",
  "Frequency",
  "Start_Date",
  "Expiry_Date",
  "Notes",
  "Last_Updated"
];

/**
 * Ensures the Policies sheet exists and has the required header row.
 */
function getOrInitSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Handles GET requests (optional health check or read with ?pin=1234).
 */
function doGet(e) {
  const pin = (e && e.parameter && e.parameter.pin) || "";
  if (pin !== APP_PIN) {
    return jsonResponse_({ success: false, message: "Unauthorized" });
  }
  return jsonResponse_({ success: true, data: readAllPolicies_() });
}

/**
 * Handles POST requests using JSON.parse(e.postData.contents) to bypass CORS preflight.
 */
function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;

    if (action === "verifyPin") {
      if (String(payload.pin) === APP_PIN) {
        return jsonResponse_({ success: true, token: APP_PIN });
      }
      return jsonResponse_({ success: false, message: "Invalid PIN" });
    }

    if (String(payload.token) !== APP_PIN) {
      return jsonResponse_({ success: false, message: "Unauthorized session" });
    }

    if (action === "read") {
      return jsonResponse_({ success: true, data: readAllPolicies_() });
    }

    if (action === "create") {
      createPolicy_(payload.policy);
      return jsonResponse_({ success: true, message: "Policy created" });
    }

    if (action === "update") {
      updatePolicy_(payload.policy);
      return jsonResponse_({ success: true, message: "Policy updated" });
    }

    if (action === "renew") {
      renewPolicy_(payload.policyId, payload.nextExpiry);
      return jsonResponse_({ success: true, message: "Policy renewed" });
    }

    if (action === "delete") {
      deletePolicy_(payload.policyId);
      return jsonResponse_({ success: true, message: "Policy deleted" });
    }

    return jsonResponse_({ success: false, message: "Unknown action" });
  } catch (err) {
    return jsonResponse_({ success: false, message: err.toString() });
  }
}

function readAllPolicies_() {
  const sheet = getOrInitSheet_();
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];

  const headers = rows[0];
  return rows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      let val = row[i];
      if (val instanceof Date) {
        val = Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      obj[h] = val;
    });
    return obj;
  });
}

function createPolicy_(policy) {
  const sheet = getOrInitSheet_();
  const row = HEADERS.map((h) => policy[h] !== undefined ? policy[h] : "");
  sheet.appendRow(row);
}

function updatePolicy_(policy) {
  const sheet = getOrInitSheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(policy.Policy_ID)) {
      const row = HEADERS.map((h) => policy[h] !== undefined ? policy[h] : "");
      sheet.getRange(i + 1, 1, 1, HEADERS.length).setValues([row]);
      return;
    }
  }
  createPolicy_(policy);
}

function renewPolicy_(policyId, nextExpiry) {
  const sheet = getOrInitSheet_();
  const data = sheet.getDataRange().getValues();
  const expiryCol = HEADERS.indexOf("Expiry_Date") + 1;
  const updatedCol = HEADERS.indexOf("Last_Updated") + 1;
  const todayStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(policyId)) {
      sheet.getRange(i + 1, expiryCol).setValue(nextExpiry);
      sheet.getRange(i + 1, updatedCol).setValue(todayStr);
      return;
    }
  }
}

function deletePolicy_(policyId) {
  const sheet = getOrInitSheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(policyId)) {
      sheet.deleteRow(i + 1);
      return;
    }
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Standalone daily trigger function.
 * Scans all policies expiring in 30, 15, 7, 3, or 0 days (or overdue)
 * and emails an HTML summary table to the script owner.
 */
function sendDailyRenewalAlerts() {
  const policies = readAllPolicies_();
  if (!policies.length) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const alertMilestones = [30, 15, 7, 3, 0];

  const flagged = policies.filter((p) => {
    if (!p.Expiry_Date) return false;
    const exp = new Date(p.Expiry_Date);
    exp.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
    return diffDays < 0 || alertMilestones.indexOf(diffDays) !== -1;
  });

  if (!flagged.length) return;

  const rowsHtml = flagged.map((p) => `
    <tr>
      <td style="padding:8px;border:1px solid #E2E8F0;">${p.Client_Name}</td>
      <td style="padding:8px;border:1px solid #E2E8F0;">${p.Phone}</td>
      <td style="padding:8px;border:1px solid #E2E8F0;">${p.Insurer} (${p.Policy_Type})</td>
      <td style="padding:8px;border:1px solid #E2E8F0;">${p.Policy_Number}</td>
      <td style="padding:8px;border:1px solid #E2E8F0;">₹${p.Premium}</td>
      <td style="padding:8px;border:1px solid #E2E8F0;font-weight:bold;color:#B91C1C;">${p.Expiry_Date}</td>
    </tr>
  `).join("");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;color:#0F172A;">
      <h2>PolicyPulse Daily Renewal Alerts</h2>
      <p>The following ${flagged.length} policy/policies require your attention today:</p>
      <table style="border-collapse:collapse;width:100%;font-size:13px;">
        <thead>
          <tr style="background:#0F172A;color:#FFFFFF;">
            <th style="padding:8px;text-align:left;">Client</th>
            <th style="padding:8px;text-align:left;">Phone</th>
            <th style="padding:8px;text-align:left;">Insurer / Type</th>
            <th style="padding:8px;text-align:left;">Policy No</th>
            <th style="padding:8px;text-align:left;">Premium</th>
            <th style="padding:8px;text-align:left;">Expiry Date</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  MailApp.sendEmail({
    to: Session.getActiveUser().getEmail(),
    subject: `PolicyPulse: ${flagged.length} Policy Renewal Alert(s)`,
    htmlBody: htmlBody
  });
}
