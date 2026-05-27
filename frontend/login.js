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
    const signupLink = document.getElementById("signup-link");
    const norm =
      typeof normalizeAuthRedirect === "function"
        ? normalizeAuthRedirect(redirect)
        : redirect;
    if (signupLink) {
      signupLink.href =
        typeof authPageUrl === "function"
          ? authPageUrl("signup", norm)
          : `/signup?redirect=${encodeURIComponent(norm)}`;
    }

    const sub = document.querySelector(".auth-card__sub");
    if (sub && (redirect === "checkout.html" || norm === "/checkout")) {
      sub.textContent = `Log in to complete your order. Stay on ${window.location.origin} (use: cd frontend && npm start → http://localhost:3000).`;
    }
  }

  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthError("");

    const form = e.target;
    const email = form.email.value;
    const password = form.password.value;

    const btn = document.getElementById("btn-login");
    setButtonLoading(btn, true);

    const result = await loginUser(email, password);

    if (result.success) {
      showToast("Welcome back! Redirecting...", "success");
      redirectAfterAuth();
    } else {
      showAuthError(result.message);
      setButtonLoading(btn, false);
    }
  });
});
