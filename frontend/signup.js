function showAuthError(msg) {
  const el = document.getElementById("auth-error");
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.classList.add("is-visible");
  } else {
    el.textContent = "";
    el.classList.remove("is-visible");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  updateCartBadge();
  updateAuthHeader();

  if (isLoggedIn()) {
    redirectAfterAuth();
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const redirect = params.get("redirect");
  if (redirect) {
    setAuthRedirect(redirect);
    const loginLink = document.getElementById("login-link");
    const norm =
      typeof normalizeAuthRedirect === "function"
        ? normalizeAuthRedirect(redirect)
        : redirect;
    if (loginLink) {
      loginLink.href =
        typeof authPageUrl === "function"
          ? authPageUrl("login", norm)
          : `/login?redirect=${encodeURIComponent(norm)}`;
    }
  }

  document.getElementById("signup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthError("");

    const form = e.target;
    const password = form.password.value;
    const confirmPassword = form.confirmPassword.value;

    if (password !== confirmPassword) {
      showAuthError("Passwords do not match.");
      return;
    }

    if (!isValidIndianPhone(form.phone.value)) {
      showAuthError("Please enter a valid 10-digit mobile number.");
      return;
    }

    const btn = document.getElementById("btn-signup");
    setButtonLoading(btn, true);

    const result = await registerUser({
      name: form.name.value,
      email: form.email.value,
      phone: form.phone.value,
      password,
    });

    if (result.success) {
      showToast("Account created! Welcome to Village Mangoes 🥭", "success");
      redirectAfterAuth();
    } else {
      showAuthError(result.message);
      setButtonLoading(btn, false);
    }
  });
});
