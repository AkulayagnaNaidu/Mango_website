const CORP_PACKAGES = [
  {
    id: "essential",
    name: "Essential Box",
    price: 1499,
    features: [
      "4 premium mangoes (approx. 2 kg)",
      "Elegant gift packaging",
      "Greeting card included",
      "Pan-India delivery",
    ],
    productId: "gift-box",
  },
  {
    id: "premium",
    name: "Premium Box",
    price: 2499,
    featured: true,
    features: [
      "6 handpicked premium mangoes (5 kg)",
      "Luxury gift box with ribbon",
      "Custom branding option",
      "Greeting card & message",
      "Express delivery",
      "Freshness guarantee",
    ],
    productId: "gift-box",
  },
  {
    id: "deluxe",
    name: "Deluxe Hamper",
    price: 3999,
    features: [
      "10 premium mangoes (10 kg)",
      "Premium wooden hamper",
      "Full custom branding",
      "Personalized message cards",
      "Priority express delivery",
      "Dedicated account support",
    ],
    productId: "gift-box",
  },
];

function formatInr(n) {
  return "₹" + n.toLocaleString("en-IN");
}

function renderPackages() {
  const grid = document.getElementById("corp-packages-grid");
  if (!grid) return;

  grid.innerHTML = CORP_PACKAGES.map((pkg) => {
    const featured = pkg.featured
      ? `<span class="corp-package__badge">MOST POPULAR</span>`
      : "";
    const btnClass = pkg.featured ? "btn btn--dark" : "btn btn--outline";
    return `
      <article class="corp-package${pkg.featured ? " corp-package--featured reveal" : " reveal"}" data-package="${pkg.id}">
        ${featured}
        <h3>${pkg.name}</h3>
        <p class="corp-package__price">${formatInr(pkg.price)} <span>/ box</span></p>
        <ul class="corp-package__features">
          ${pkg.features.map((f) => `<li>${f}</li>`).join("")}
        </ul>
        <button type="button" class="${btnClass}" data-select-package="${pkg.id}">Select Package</button>
      </article>
    `;
  }).join("");
}

function selectPackage(id) {
  const select = document.getElementById("corp-package-select");
  if (select) select.value = id;

  const form = document.getElementById("corp-quote-form");
  if (form) {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    history.pushState(null, "", "#quote");
    const company = form.querySelector('[name="company"]');
    if (company) company.focus();
  }

  showToast(`Selected ${CORP_PACKAGES.find((p) => p.id === id)?.name || "package"} — complete the quote form below.`);
}

function initPackageButtons() {
  document.querySelectorAll("[data-select-package]").forEach((btn) => {
    btn.addEventListener("click", () => selectPackage(btn.dataset.selectPackage));
  });
}

function initQuoteForm() {
  const form = document.getElementById("corp-quote-form");
  if (!form) return;

  const params = new URLSearchParams(window.location.search);
  const preselect = params.get("package");
  if (preselect) {
    const select = document.getElementById("corp-package-select");
    if (select && [...select.options].some((o) => o.value === preselect)) {
      select.value = preselect;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFormErrors(form);

    const data = Object.fromEntries(new FormData(form));
    let valid = true;

    if (!data.company?.trim()) {
      markFieldError(form.querySelector('[name="company"]'), "Company name is required");
      valid = false;
    }
    if (!data.contact?.trim()) {
      markFieldError(form.querySelector('[name="contact"]'), "Contact person is required");
      valid = false;
    }
    if (!data.email?.trim() || !form.querySelector('[name="email"]').checkValidity()) {
      markFieldError(form.querySelector('[name="email"]'), "Valid email is required");
      valid = false;
    }
    if (!isValidIndianPhone(data.phone)) {
      markFieldError(form.querySelector('[name="phone"]'), "Enter a valid 10-digit mobile number");
      valid = false;
    }
    if (!data.quantity || Number(data.quantity) < 1) {
      markFieldError(form.querySelector('[name="quantity"]'), "Enter number of gift boxes");
      valid = false;
    }
    if (!data.occasion) {
      markFieldError(form.querySelector('[name="occasion"]'), "Please select an occasion");
      valid = false;
    }

    if (!valid) {
      scrollToFirstInvalid(form);
      return;
    }

    const submitBtn = document.getElementById("corp-quote-submit");
    setButtonLoading(submitBtn, true);

    const quote = {
      id: `CQ-${Date.now().toString(36).toUpperCase()}`,
      ...data,
      submittedAt: new Date().toISOString(),
    };

    const quotes = JSON.parse(localStorage.getItem("vm_corp_quotes") || "[]");
    quotes.push(quote);
    localStorage.setItem("vm_corp_quotes", JSON.stringify(quotes));

    setTimeout(() => {
      setButtonLoading(submitBtn, false);
      showToast("Quote request received! We'll contact you within 24 hours.", "success", 5000);
      form.reset();
    }, 800);
  });

  form.querySelectorAll("input, select, textarea").forEach((el) => {
    el.addEventListener("input", () => el.closest(".field")?.classList.remove("field--error"));
  });
}

function initCorpWhatsApp() {
  const phone = "919876543210";
  document.querySelectorAll("[data-whatsapp-msg]").forEach((el) => {
    const msg = el.getAttribute("data-whatsapp-msg") || "Hi Village Mangoes!";
    el.href = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  });
}

function initScrollReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-visible");
      });
    },
    { threshold: 0.1, rootMargin: "0px 0px -30px 0px" }
  );

  document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
}

document.addEventListener("DOMContentLoaded", () => {
  renderPackages();
  initPackageButtons();
  initQuoteForm();
  initCorpWhatsApp();
  requestAnimationFrame(() => initScrollReveal());
});
