const DELIVERY_LOCATIONS = [
  {
    id: "hyderabad",
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "visakhapatnam",
    city: "Visakhapatnam",
    state: "Andhra Pradesh",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "tirupati",
    city: "Tirupati",
    state: "Andhra Pradesh",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "vijayawada",
    city: "Vijayawada",
    state: "Andhra Pradesh",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "guntur",
    city: "Guntur",
    state: "Andhra Pradesh",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "machilipatnam",
    city: "Machilipatnam",
    state: "Andhra Pradesh",
    country: "India",
    region: "india",
    group: "Andhra Pradesh & Telangana",
  },
  {
    id: "us",
    city: "United States",
    state: "USA",
    country: "United States",
    region: "international",
    group: "International",
    pinLabel: "ZIP Code",
  },
  {
    id: "uk",
    city: "United Kingdom",
    state: "UK",
    country: "United Kingdom",
    region: "international",
    group: "International",
    pinLabel: "Postcode",
  },
];

function getDeliveryLocationById(id) {
  return DELIVERY_LOCATIONS.find((loc) => loc.id === id) || null;
}

function renderDeliveryLocationChips(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const groups = [...new Set(DELIVERY_LOCATIONS.map((l) => l.group))];

  el.innerHTML = groups
    .map((group) => {
      const items = DELIVERY_LOCATIONS.filter((l) => l.group === group);
      const chips = items
        .map(
          (loc) => `
        <li class="delivery-locations__chip delivery-locations__chip--${loc.region}">
          <span class="delivery-locations__icon" aria-hidden="true">${loc.region === "international" ? "✈️" : "📍"}</span>
          ${loc.city}${loc.region === "india" ? `, ${loc.state}` : ""}
        </li>
      `
        )
        .join("");

      return `
        <div class="delivery-locations__group">
          <h3>${group}</h3>
          <ul class="delivery-locations__chips">${chips}</ul>
        </div>
      `;
    })
    .join("");
}

function buildDeliveryLocationSelect(selectEl) {
  if (!selectEl) return;

  const groups = [...new Set(DELIVERY_LOCATIONS.map((l) => l.group))];
  let html = '<option value="">Select delivery location</option>';

  groups.forEach((group) => {
    html += `<optgroup label="${group}">`;
    DELIVERY_LOCATIONS.filter((l) => l.group === group).forEach((loc) => {
      const label =
        loc.region === "india" ? `${loc.city} (${loc.state})` : `${loc.city} — ${loc.country}`;
      html += `<option value="${loc.id}">${label}</option>`;
    });
    html += "</optgroup>";
  });

  selectEl.innerHTML = html;
}

function initCheckoutDeliveryLocations() {
  const select = document.getElementById("delivery-location");
  const cityInput = document.getElementById("checkout-city");
  const stateInput = document.getElementById("checkout-state");
  const countryInput = document.getElementById("checkout-country");
  const pinLabel = document.getElementById("pincode-label");
  const pinInput = document.getElementById("checkout-pincode");

  if (!select || !cityInput) return;

  buildDeliveryLocationSelect(select);

  const applyLocation = (loc) => {
    if (!loc) {
      cityInput.value = "";
      stateInput.value = "";
      if (countryInput) countryInput.value = "";
      cityInput.readOnly = false;
      stateInput.readOnly = false;
      if (pinLabel) pinLabel.textContent = "PIN / ZIP / Postcode";
      if (pinInput) {
        pinInput.placeholder = "Enter PIN / ZIP / Postcode";
        pinInput.removeAttribute("pattern");
        pinInput.setAttribute("minlength", "4");
        pinInput.removeAttribute("maxlength");
      }
      return;
    }

    cityInput.value = loc.city;
    stateInput.value = loc.state;
    if (countryInput) countryInput.value = loc.country;
    cityInput.readOnly = true;
    stateInput.readOnly = true;

    if (loc.region === "india") {
      if (pinLabel) pinLabel.textContent = "PIN Code";
      if (pinInput) {
        pinInput.placeholder = "e.g. 530001";
        pinInput.setAttribute("pattern", "[0-9]{6}");
        pinInput.setAttribute("maxlength", "6");
        pinInput.removeAttribute("minlength");
      }
    } else {
      if (pinLabel) pinLabel.textContent = loc.pinLabel || "Postcode";
      if (pinInput) {
        pinInput.placeholder = loc.id === "us" ? "e.g. 10001" : "e.g. SW1A 1AA";
        pinInput.removeAttribute("pattern");
        pinInput.setAttribute("minlength", "4");
        pinInput.removeAttribute("maxlength");
      }
    }
  };

  const updatePreview = (loc) => {
    const preview = document.getElementById("delivery-location-preview");
    const title = document.getElementById("delivery-preview-title");
    const sub = document.getElementById("delivery-preview-sub");
    if (!preview || !title || !sub) return;
    if (!loc) {
      preview.hidden = true;
      return;
    }
    preview.hidden = false;
    title.textContent = loc.city;
    const region =
      loc.region === "international"
        ? `${loc.country} · International delivery`
        : `${loc.state}, India`;
    sub.textContent = region;
  };

  select.addEventListener("change", () => {
    const loc = getDeliveryLocationById(select.value);
    applyLocation(loc);
    updatePreview(loc);
    select.closest(".field")?.classList.remove("field--error");
    select.closest(".field")?.querySelector(".field__error")?.remove();
  });

  const form = document.getElementById("checkout-form");
  if (form?.elements?.city?.value) {
    const match = DELIVERY_LOCATIONS.find((l) => l.city === form.elements.city.value);
    if (match) {
      select.value = match.id;
      applyLocation(match);
      updatePreview(match);
    }
  }

  if (select.value) {
    updatePreview(getDeliveryLocationById(select.value));
  }
}

function isValidDeliveryPincode(pin, location) {
  const value = String(pin || "").trim();
  if (!value) return false;
  if (!location) return value.length >= 4;
  if (location.region === "india") return /^[1-9][0-9]{5}$/.test(value);
  return value.length >= 4;
}
