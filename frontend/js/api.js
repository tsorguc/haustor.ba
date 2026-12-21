/**
 * Haustor.ba - Centralized AJAX API Client & JWT Session Manager
 *
 * Communicates with the FlightPHP REST backend exclusively via JSON fetch calls,
 * attaches Bearer JWT tokens automatically, and handles 401/403 responses cleanly.
 */

(function (window) {
  "use strict";

  const TOKEN_KEY = "haustor_jwt_token";
  const USER_KEY = "haustor_auth_user";
  const FLASH_KEY = "haustor_flash_message";
  const API_BASE = "../backend";
  let handlingUnauthorized = false;

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function setSession(token, user) {
    handlingUnauthorized = false;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    }
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function isAuthenticated() {
    return Boolean(getToken() && getUser());
  }

  function isManager() {
    const user = getUser();
    return Boolean(user && user.role === "manager");
  }

  function setFlash(message, type) {
    sessionStorage.setItem(
      FLASH_KEY,
      JSON.stringify({ message, type: type || "info" })
    );
  }

  function consumeFlash() {
    const raw = sessionStorage.getItem(FLASH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(FLASH_KEY);
    try {
      return JSON.parse(raw);
    } catch (_err) {
      return null;
    }
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showAlert(target, message, type) {
    const el =
      typeof target === "string" ? document.getElementById(target) : target;
    if (!el) return;
    if (!message) {
      el.innerHTML = "";
      return;
    }
    const alertType = type || "danger";
    el.innerHTML = `
      <div class="alert alert-${escapeHtml(alertType)} alert-dismissible fade show py-2 small" role="alert">
        ${escapeHtml(message)}
        <button type="button" class="btn-close btn-sm" data-bs-dismiss="alert" aria-label="Zatvori"></button>
      </div>
    `;
  }

  function showGlobalBanner(message, type) {
    showAlert("global-alert", message, type || "warning");
  }

  function formatStatusBadge(status) {
    const map = {
      pending: { label: "Na čekanju", cls: "badge-status-pending" },
      in_progress: { label: "U toku", cls: "badge-status-inprogress" },
      resolved: { label: "Riješeno", cls: "badge-status-resolved" },
      rejected: { label: "Odbijeno", cls: "badge-status-rejected" },
    };
    const info = map[status] || {
      label: status || "-",
      cls: "badge-status-pending",
    };
    return `<span class="badge ${info.cls}">${escapeHtml(info.label)}</span>`;
  }

  function formatPriorityBadge(priority) {
    const map = {
      low: { label: "Nizak", cls: "badge-priority-low" },
      medium: { label: "Srednji", cls: "badge-priority-medium" },
      high: { label: "Visok", cls: "badge-priority-high" },
      urgent: { label: "Hitan", cls: "badge-priority-urgent" },
    };
    const info = map[priority] || {
      label: priority || "-",
      cls: "badge-priority-medium",
    };
    return `<span class="badge ${info.cls}">${escapeHtml(info.label)}</span>`;
  }

  function formatRoleBadge(role) {
    if (role === "manager") {
      return '<span class="badge bg-primary">Upravitelj</span>';
    }
    return '<span class="badge bg-secondary">Stanar</span>';
  }

  async function request(endpoint, options) {
    const opts = options || {};
    const method = (opts.method || "GET").toUpperCase();
    const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});

    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const token = getToken();
    if (token && !opts.skipAuth) {
      headers.Authorization = "Bearer " + token;
    }

    const response = await fetch(API_BASE + endpoint, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    const contentType = response.headers.get("content-type") || "";
    let payload = null;
    if (contentType.includes("application/json")) {
      payload = await response.json();
    } else {
      const text = await response.text();
      payload = text ? { error: text } : null;
    }

    if (!response.ok) {
      const serverMsg =
        (payload && (payload.error || payload.message)) ||
        `Greška servera (${response.status}).`;

      if (response.status === 401 && !opts.skipUnauthorizedRedirect) {
        if (!handlingUnauthorized) {
          handlingUnauthorized = true;
          clearSession();
          const msg =
            "Sesija je istekla ili prijava nije važeća. Molimo prijavite se ponovo.";
          if (window.location.hash !== "#/login") {
            setFlash(msg, "warning");
            window.location.hash = "#/login";
          } else {
            showGlobalBanner(msg, "warning");
          }
          setTimeout(() => {
            handlingUnauthorized = false;
          }, 500);
        }
      } else if (response.status === 403) {
        showGlobalBanner(
          "Nemate dozvolu za ovu akciju (403 Forbidden).",
          "danger"
        );
      }

      const error = new Error(serverMsg);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    return payload;
  }

  function buildQuery(params) {
    const qs = new URLSearchParams();
    Object.keys(params || {}).forEach((key) => {
      const val = params[key];
      if (val !== null && val !== undefined && val !== "") {
        qs.set(key, String(val));
      }
    });
    const str = qs.toString();
    return str ? "?" + str : "";
  }

  const HaustorAPI = {
    getToken,
    getUser,
    setSession,
    clearSession,
    isAuthenticated,
    isManager,
    setFlash,
    consumeFlash,
    escapeHtml,
    showAlert,
    showGlobalBanner,
    formatStatusBadge,
    formatPriorityBadge,
    formatRoleBadge,
    request,

    auth: {
      login(email, password) {
        return request("/auth/login", {
          method: "POST",
          body: { email, password },
          skipAuth: true,
          skipUnauthorizedRedirect: true,
        });
      },
      register(data) {
        return request("/auth/register", {
          method: "POST",
          body: data,
          skipAuth: true,
          skipUnauthorizedRedirect: true,
        });
      },
      me() {
        return request("/auth/me");
      },
    },

    users: {
      list(role) {
        return request("/users" + buildQuery({ role }));
      },
      get(id) {
        return request("/users/" + encodeURIComponent(id));
      },
      create(data) {
        return request("/users", { method: "POST", body: data });
      },
      update(id, data) {
        return request("/users/" + encodeURIComponent(id), {
          method: "PUT",
          body: data,
        });
      },
      remove(id) {
        return request("/users/" + encodeURIComponent(id), {
          method: "DELETE",
        });
      },
    },

    buildings: {
      list(managerId) {
        return request("/buildings" + buildQuery({ manager_id: managerId }));
      },
      get(id) {
        return request("/buildings/" + encodeURIComponent(id));
      },
      create(data) {
        return request("/buildings", { method: "POST", body: data });
      },
      update(id, data) {
        return request("/buildings/" + encodeURIComponent(id), {
          method: "PUT",
          body: data,
        });
      },
      remove(id) {
        return request("/buildings/" + encodeURIComponent(id), {
          method: "DELETE",
        });
      },
      geocode(id) {
        return request("/buildings/" + encodeURIComponent(id) + "/geocode", {
          method: "POST",
        });
      },
    },

    apartments: {
      list(params) {
        return request("/apartments" + buildQuery(params));
      },
      get(id) {
        return request("/apartments/" + encodeURIComponent(id));
      },
      create(data) {
        return request("/apartments", { method: "POST", body: data });
      },
      update(id, data) {
        return request("/apartments/" + encodeURIComponent(id), {
          method: "PUT",
          body: data,
        });
      },
      remove(id) {
        return request("/apartments/" + encodeURIComponent(id), {
          method: "DELETE",
        });
      },
    },

    categories: {
      list() {
        return request("/categories");
      },
      get(id) {
        return request("/categories/" + encodeURIComponent(id));
      },
      create(data) {
        return request("/categories", { method: "POST", body: data });
      },
      update(id, data) {
        return request("/categories/" + encodeURIComponent(id), {
          method: "PUT",
          body: data,
        });
      },
      remove(id) {
        return request("/categories/" + encodeURIComponent(id), {
          method: "DELETE",
        });
      },
    },

    maintenanceRequests: {
      list(params) {
        return request("/maintenance-requests" + buildQuery(params));
      },
      get(id) {
        return request("/maintenance-requests/" + encodeURIComponent(id));
      },
      create(data) {
        return request("/maintenance-requests", { method: "POST", body: data });
      },
      update(id, data) {
        return request("/maintenance-requests/" + encodeURIComponent(id), {
          method: "PUT",
          body: data,
        });
      },
      remove(id) {
        return request("/maintenance-requests/" + encodeURIComponent(id), {
          method: "DELETE",
        });
      },
    },

    geocoding: {
      search(query, limit, countrycodes) {
        return request(
          "/geocode" +
            buildQuery({
              q: query,
              limit: limit || 5,
              countrycodes: countrycodes !== undefined ? countrycodes : "ba",
            })
        );
      },
    },
  };

  window.HaustorAPI = HaustorAPI;
})(window);
