document.addEventListener("DOMContentLoaded", () => {
  const routes = {
    "#/login": { view: "views/login.html", auth: false },
    "#/register": { view: "views/register.html", auth: false },
    "#/resident": { view: "views/resident-dashboard.html", auth: true },
    "#/manager": {
      view: "views/manager-dashboard.html",
      auth: true,
      roles: ["manager"],
    },
    "#/map": { view: "views/buildings-map.html", auth: true },
  };

  const appView = document.getElementById("app-view");
  const sidebarEl = document.getElementById("sidebarOffcanvas");
  const logoutBtn = document.getElementById("btn-logout");

  function defaultHomeRoute() {
    if (!HaustorAPI.isAuthenticated()) {
      return "#/login";
    }
    return HaustorAPI.isManager() ? "#/manager" : "#/resident";
  }

  function updateSidebarForSession() {
    const loggedIn = HaustorAPI.isAuthenticated();
    const user = HaustorAPI.getUser();
    const role = user ? user.role : null;

    document.querySelectorAll("[data-auth-only='true']").forEach((el) => {
      el.classList.toggle("d-none", !loggedIn);
    });

    document.querySelectorAll("[data-guest-only='true']").forEach((el) => {
      el.classList.toggle("d-none", loggedIn);
    });

    document.querySelectorAll("[data-role-only]").forEach((el) => {
      const requiredRole = el.getAttribute("data-role-only");
      el.classList.toggle("d-none", !loggedIn || role !== requiredRole);
    });

    const userCard = document.getElementById("sidebar-user-card");
    if (userCard) {
      userCard.classList.toggle("d-none", !loggedIn);
      if (loggedIn && user) {
        const nameEl = document.getElementById("sidebar-user-name");
        const emailEl = document.getElementById("sidebar-user-email");
        const roleEl = document.getElementById("sidebar-user-role");
        if (nameEl) nameEl.textContent = user.full_name || "";
        if (emailEl) emailEl.textContent = user.email || "";
        if (roleEl) roleEl.innerHTML = HaustorAPI.formatRoleBadge(user.role);
      }
    }
  }

  function updateActiveNav(activeHash) {
    document.querySelectorAll(".nav-pills .nav-link").forEach((link) => {
      link.classList.toggle("active", link.getAttribute("href") === activeHash);
    });
  }

  function closeMobileSidebar() {
    if (window.innerWidth < 992 && sidebarEl && window.bootstrap) {
      const offcanvasInstance =
        window.bootstrap.Offcanvas.getInstance(sidebarEl);
      if (offcanvasInstance) {
        offcanvasInstance.hide();
      }
    }
  }

  function initLoginForm() {
    const form = document.getElementById("login-form");
    if (!form) return;

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;
      const submitBtn = document.getElementById("login-submit-btn");

      HaustorAPI.showAlert("login-alert", "");
      submitBtn.disabled = true;

      try {
        const res = await HaustorAPI.auth.login(email, password);
        HaustorAPI.setSession(res.token, res.user);
        updateSidebarForSession();
        window.location.hash =
          res.user && res.user.role === "manager" ? "#/manager" : "#/resident";
      } catch (err) {
        HaustorAPI.showAlert(
          "login-alert",
          err.message || "Neispravan email ili lozinka.",
          "danger"
        );
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  function initRegisterForm() {
    const form = document.getElementById("register-form");
    if (!form) return;

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const firstName = document.getElementById("reg-first-name").value.trim();
      const lastName = document.getElementById("reg-last-name").value.trim();
      const email = document.getElementById("reg-email").value.trim();
      const phone = document.getElementById("reg-phone").value.trim();
      const password = document.getElementById("reg-password").value;
      const confirmPassword = document.getElementById(
        "reg-confirm-password"
      ).value;
      const submitBtn = document.getElementById("register-submit-btn");

      HaustorAPI.showAlert("register-alert", "");

      if (password !== confirmPassword) {
        HaustorAPI.showAlert(
          "register-alert",
          "Lozinke se ne podudaraju.",
          "danger"
        );
        return;
      }

      submitBtn.disabled = true;

      try {
        const res = await HaustorAPI.auth.register({
          full_name: `${firstName} ${lastName}`.trim(),
          email,
          phone: phone || null,
          password,
        });
        HaustorAPI.setSession(res.token, res.user);
        updateSidebarForSession();
        HaustorAPI.setFlash("Registracija uspješna! Dobrodošli na Haustor.ba.", "success");
        window.location.hash =
          res.user && res.user.role === "manager" ? "#/manager" : "#/resident";
      } catch (err) {
        HaustorAPI.showAlert(
          "register-alert",
          err.message || "Registracija nije uspjela.",
          "danger"
        );
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  function renderForbiddenView() {
    appView.innerHTML = `
      <div class="card card-haustor">
        <div class="card-body p-4 text-center">
          <i class="fa-solid fa-shield-halved fa-3x text-danger mb-3"></i>
          <h4 class="fw-bold">Pristup odbijen (403 Forbidden)</h4>
          <p class="text-muted mb-3">
            Ova sekcija je dostupna isključivo korisnicima sa ulogom <strong>Upravitelj</strong>.
          </p>
          <a href="#/resident" class="btn btn-primary">
            <i class="fa-solid fa-arrow-left me-1"></i> Nazad na korisnički panel
          </a>
        </div>
      </div>
    `;
  }

  async function navigate() {
    updateSidebarForSession();
    HaustorAPI.showAlert("global-alert", "");

    const flash = HaustorAPI.consumeFlash();
    if (flash && flash.message) {
      HaustorAPI.showGlobalBanner(flash.message, flash.type);
    }

    const rawHash = window.location.hash || defaultHomeRoute();
    const activeRoute = routes[rawHash] ? rawHash : defaultHomeRoute();
    const routeConfig = routes[activeRoute];

    if (routeConfig.auth && !HaustorAPI.isAuthenticated()) {
      HaustorAPI.setFlash(
        "Molimo prijavite se kako biste pristupili aplikaciji.",
        "info"
      );
      window.location.hash = "#/login";
      return;
    }

    if (!routeConfig.auth && HaustorAPI.isAuthenticated()) {
      window.location.hash = defaultHomeRoute();
      return;
    }

    if (routeConfig.roles && routeConfig.roles.length > 0) {
      const user = HaustorAPI.getUser();
      if (!user || !routeConfig.roles.includes(user.role)) {
        updateActiveNav("");
        renderForbiddenView();
        closeMobileSidebar();
        return;
      }
    }

    try {
      const response = await fetch(routeConfig.view);
      if (!response.ok) {
        throw new Error(`Neuspješno učitavanje prikaza: ${response.statusText}`);
      }
      const html = await response.text();
      appView.innerHTML = html;
      updateActiveNav(activeRoute);
      closeMobileSidebar();

      if (activeRoute === "#/login") {
        initLoginForm();
      } else if (activeRoute === "#/register") {
        initRegisterForm();
      } else if (
        activeRoute === "#/resident" &&
        window.HaustorViews &&
        typeof window.HaustorViews.initResidentDashboard === "function"
      ) {
        await window.HaustorViews.initResidentDashboard();
      } else if (
        activeRoute === "#/manager" &&
        window.HaustorViews &&
        typeof window.HaustorViews.initManagerDashboard === "function"
      ) {
        await window.HaustorViews.initManagerDashboard();
      } else if (
        activeRoute === "#/map" &&
        window.HaustorViews &&
        typeof window.HaustorViews.initBuildingsMap === "function"
      ) {
        await window.HaustorViews.initBuildingsMap();
      }
    } catch (error) {
      appView.innerHTML = `
        <div class="alert alert-danger" role="alert">
          <h4 class="alert-heading">Greška pri učitavanju prikaza</h4>
          <p>Nije moguće učitati šablon sa putanje <code>${HaustorAPI.escapeHtml(routeConfig.view)}</code>.</p>
          <hr>
          <p class="mb-0">Provjerite da li projekat pokrećete putem web servera (npr. XAMPP Apache).</p>
        </div>
      `;
    }
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      HaustorAPI.clearSession();
      updateSidebarForSession();
      HaustorAPI.setFlash("Uspješno ste se odjavili sa sistema.", "info");
      window.location.hash = "#/login";
    });
  }

  async function verifySessionOnStartup() {
    if (!HaustorAPI.isAuthenticated()) {
      return;
    }
    try {
      const freshUser = await HaustorAPI.auth.me();
      HaustorAPI.setSession(HaustorAPI.getToken(), freshUser);
    } catch (_err) {
      // 401 redirect/cleanup is handled in HaustorAPI; ignore transient errors
    }
  }

  verifySessionOnStartup().finally(() => {
    window.addEventListener("hashchange", navigate);
    navigate();
  });
});
