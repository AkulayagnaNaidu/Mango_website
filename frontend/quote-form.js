function initBulkQuoteForm() {
  const form = document.getElementById("bulk-quote-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFormErrors(form);

    const data = Object.fromEntries(new FormData(form));
    let valid = true;

    if (!data.organization?.trim()) {
      markFieldError(form.querySelector('[name="organization"]'), "Society or community name is required");
      valid = false;
    }
    if (!data.contactName?.trim()) {
      markFieldError(form.querySelector('[name="contactName"]'), "Contact person is required");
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
      markFieldError(form.querySelector('[name="quantity"]'), "Enter number of homes or crates");
      valid = false;
    }
    if (!data.source) {
      markFieldError(form.querySelector('[name="source"]'), "Select apartments or community");
      valid = false;
    }

    if (!valid) {
      scrollToFirstInvalid(form);
      return;
    }

    const submitBtn = document.getElementById("bulk-quote-submit");
    setButtonLoading(submitBtn, true);

    try {
      if (typeof apiSubmitQuote !== "function") {
        throw new Error("Could not reach the store API. Restart the backend and try again.");
      }
      const result = await apiSubmitQuote({
        source: data.source,
        organization: data.organization.trim(),
        contactName: data.contactName.trim(),
        email: data.email.trim(),
        phone: data.phone,
        quantity: Number(data.quantity),
        city: data.city?.trim() || "",
        notes: data.notes?.trim() || "",
      });
      if (!result?.success) {
        throw new Error(result?.message || "Could not send the request");
      }
      showToast("Request sent. We'll contact you within 24 hours.", "success", 5000);
      form.reset();
    } catch (err) {
      showToast(err.message || "Could not send the request. Please try again.", "error", 5000);
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  form.querySelectorAll("input, select, textarea").forEach((el) => {
    el.addEventListener("input", () => el.closest(".field")?.classList.remove("field--error"));
  });
}

document.addEventListener("DOMContentLoaded", initBulkQuoteForm);
