const DEFAULT_API_BASE_URL = "http://localhost:3001";

const form = document.getElementById("capture-form");
const saveButton = document.getElementById("save-button");
const statusMessage = document.getElementById("status-message");
const apiBaseUrlInput = document.getElementById("apiBaseUrl");
const companyInput = document.getElementById("company");
const roleInput = document.getElementById("role");
const statusInput = document.getElementById("status");
const jobLinkInput = document.getElementById("jobLink");
const notesInput = document.getElementById("notes");

initialize().catch((error) => {
  setStatus(error.message || "Could not initialize the popup.", "error");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const apiBaseUrl = apiBaseUrlInput.value.trim() || DEFAULT_API_BASE_URL;
  const payload = {
    company: companyInput.value.trim(),
    role: roleInput.value.trim(),
    status: statusInput.value,
    notes: notesInput.value.trim() || undefined,
    jobLink: jobLinkInput.value.trim() || undefined,
  };

  if (!payload.company || !payload.role) {
    setStatus("Company and role are required.", "error");
    return;
  }

  saveButton.disabled = true;
  setStatus("Saving application...", "");

  try {
    await chrome.storage.local.set({ apiBaseUrl });

    const response = await fetch(`${apiBaseUrl}/applications`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    setStatus(`Saved ${payload.company} - ${payload.role}.`, "success");
  } catch (error) {
    setStatus(error.message || "Could not save the application.", "error");
  } finally {
    saveButton.disabled = false;
  }
});

async function initialize() {
  const storage = await chrome.storage.local.get(["apiBaseUrl"]);
  apiBaseUrlInput.value = storage.apiBaseUrl || DEFAULT_API_BASE_URL;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab) {
    return;
  }

  const title = tab.title || "";
  const url = tab.url || "";
  const { company, role } = deriveFields(title, url);

  if (!companyInput.value) {
    companyInput.value = company;
  }

  if (!roleInput.value) {
    roleInput.value = role;
  }

  jobLinkInput.value = url;
}

function deriveFields(title, url) {
  const sanitizedTitle = title.replace(/\s*[|:-]\s*LinkedIn.*$/i, "").trim();
  const normalizedTitle = sanitizedTitle || url;
  const segments = normalizedTitle.split(/\s+[|@-]\s+/).map((segment) => segment.trim()).filter(Boolean);

  if (segments.length >= 2) {
    return {
      role: segments[0],
      company: segments[1],
    };
  }

  return {
    role: normalizedTitle,
    company: "",
  };
}

async function readError(response) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const data = await response.json();

    if (Array.isArray(data.message)) {
      return data.message.join(", ");
    }

    if (typeof data.message === "string") {
      return data.message;
    }
  }

  const text = await response.text();
  return text || `Request failed with status ${response.status}`;
}

function setStatus(message, variant) {
  statusMessage.textContent = message;
  statusMessage.className = variant ? `status ${variant}` : "status";
}