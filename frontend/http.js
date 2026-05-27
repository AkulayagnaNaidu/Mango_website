/**
 * Axios client with in-flight progress indicator.
 * Load axios CDN before this file.
 */
(function initMangoHttp() {
  const API_BASE =
    window.MANGO_API_BASE || `${window.location.origin}/vptmago/v1`;

  function ensureProgressBar() {
    let bar = document.getElementById("api-progress");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = "api-progress";
    bar.className = "api-progress";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    return bar;
  }

  function setInFlight(count) {
    const busy = count > 0;
    document.documentElement.classList.toggle("api-busy", busy);
    const bar = ensureProgressBar();
    bar.classList.toggle("is-active", busy);
    bar.setAttribute("aria-hidden", busy ? "false" : "true");
  }

  if (typeof axios === "undefined") {
    console.error("[http] Load axios before http.js");
    window.mangoHttp = null;
    return;
  }

  let inFlight = 0;
  const client = axios.create({
    baseURL: API_BASE,
    timeout: 60000,
    headers: { "Content-Type": "application/json" },
  });

  client.interceptors.request.use(
    (config) => {
      inFlight += 1;
      setInFlight(inFlight);
      return config;
    },
    (err) => {
      inFlight = Math.max(0, inFlight - 1);
      setInFlight(inFlight);
      return Promise.reject(err);
    }
  );

  client.interceptors.response.use(
    (res) => {
      inFlight = Math.max(0, inFlight - 1);
      setInFlight(inFlight);
      return res;
    },
    (err) => {
      inFlight = Math.max(0, inFlight - 1);
      setInFlight(inFlight);
      return Promise.reject(err);
    }
  );

  window.mangoHttp = client;
})();
