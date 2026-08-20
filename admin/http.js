(function initMangoAdminHttp() {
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
    console.error("[admin http] Load axios before http.js");
    window.mangoAdminHttp = null;
    return;
  }

  let inFlight = 0;
  const client = axios.create({ timeout: 90000 });

  client.interceptors.request.use(
    (config) => {
      inFlight += 1;
      setInFlight(inFlight);
      // Do not set Cache-Control / Pragma on cross-origin requests — triggers CORS
      // preflight failures on admin login (health uses fetch without these headers).
      config.headers = config.headers || {};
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

  window.mangoAdminHttp = client;
  window.mangoAdminApiBase = API_BASE;
})();
