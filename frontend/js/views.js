/**
 * Haustor.ba - Connected SPA View Controllers
 *
 * Wires the Resident Dashboard, Manager 5-Entity CRUD Dashboard, and
 * OpenStreetMap Nominatim Buildings Map views to the FlightPHP REST API.
 */

(function (window) {
  "use strict";

  const esc = (v) => HaustorAPI.escapeHtml(v);

  function osmLink(lat, lon) {
    if (lat === null || lat === undefined || lon === null || lon === undefined || lat === "" || lon === "") {
      return '<span class="text-muted">Nije geokodirano</span>';
    }
    const latNum = Number(lat).toFixed(5);
    const lonNum = Number(lon).toFixed(5);
    const url = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lon)}#map=17/${encodeURIComponent(lat)}/${encodeURIComponent(lon)}`;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-decoration-none"><code>${esc(latNum)}, ${esc(lonNum)}</code> <i class="fa-solid fa-arrow-up-right-from-square fa-xs"></i></a>`;
  }

  // =========================================================================
  // 1. RESIDENT DASHBOARD
  // =========================================================================
  async function initResidentDashboard() {
    const state = {
      buildings: [],
      apartments: [],
      categories: [],
      requests: [],
    };

    const buildingSel = document.getElementById("res-building");
    const apartmentSel = document.getElementById("res-apartment");
    const categorySel = document.getElementById("res-category");
    const prioritySel = document.getElementById("res-priority");
    const titleInput = document.getElementById("res-title");
    const descInput = document.getElementById("res-description");
    const editIdInput = document.getElementById("res-edit-id");
    const formHeading = document.getElementById("res-form-heading");
    const submitBtn = document.getElementById("res-submit-btn");
    const cancelEditBtn = document.getElementById("res-cancel-edit-btn");
    const form = document.getElementById("resident-request-form");
    const tbody = document.getElementById("resident-requests-tbody");
    const countBadge = document.getElementById("resident-requests-count");
    const aptSummary = document.getElementById("resident-apartments-summary");
    const currentUser = HaustorAPI.getUser();
    const scopeParams =
      HaustorAPI.isManager() && currentUser
        ? { resident_id: currentUser.id }
        : undefined;
    const reqScopeParams =
      HaustorAPI.isManager() && currentUser
        ? { reported_by_user_id: currentUser.id }
        : undefined;

    function populateApartmentOptions(buildingId, selectedApartmentId) {
      const matching = state.apartments.filter(
        (a) => String(a.building_id) === String(buildingId)
      );
      let options = '<option value="">Zajedničke prostorije / Haustor</option>';
      matching.forEach((a) => {
        const selected =
          selectedApartmentId && String(a.id) === String(selectedApartmentId)
            ? " selected"
            : "";
        options += `<option value="${esc(a.id)}"${selected}>Stan ${esc(a.apartment_number)} (Sprat ${esc(a.floor)})</option>`;
      });
      apartmentSel.innerHTML = options;
    }

    function resetForm() {
      editIdInput.value = "";
      form.reset();
      prioritySel.value = "medium";
      formHeading.innerHTML =
        '<i class="fa-solid fa-triangle-exclamation text-warning me-2"></i>Prijava kvara ili zahtjeva';
      submitBtn.innerHTML =
        '<i class="fa-solid fa-paper-plane me-1"></i> Pošalji prijavu';
      cancelEditBtn.classList.add("d-none");

      if (state.apartments.length > 0) {
        buildingSel.value = String(state.apartments[0].building_id);
        populateApartmentOptions(
          state.apartments[0].building_id,
          state.apartments[0].id
        );
      } else if (state.buildings.length > 0) {
        buildingSel.value = String(state.buildings[0].id);
        populateApartmentOptions(state.buildings[0].id, null);
      }
    }

    function renderApartmentsSummary() {
      if (!state.apartments.length) {
        aptSummary.textContent =
          "Trenutno nemate dodijeljen stan. Možete prijaviti kvar za bilo koju zgradu u listi.";
        return;
      }
      aptSummary.innerHTML = state.apartments
        .map(
          (a) =>
            `<span class="badge bg-light text-dark border me-1">${esc(a.building_name || "Zgrada #" + a.building_id)} — Stan ${esc(a.apartment_number)} (Sprat ${esc(a.floor)})</span>`
        )
        .join("");
    }

    function renderRequests() {
      countBadge.textContent = `Ukupno: ${state.requests.length}`;
      if (!state.requests.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="text-center text-muted py-4">Nemate podnesenih prijava.</td></tr>';
        return;
      }

      tbody.innerHTML = state.requests
        .map((req) => {
          const location = req.apartment_number
            ? `${req.building_name || ""} (Stan ${req.apartment_number})`
            : `${req.building_name || ""} (Zajedničke prostorije)`;
          const notes = req.resolution_notes
            ? `<div class="small text-success mt-1"><i class="fa-solid fa-note-sticky me-1"></i>${esc(req.resolution_notes)}</div>`
            : "";
          const canModify = req.status === "pending";
          const actions = canModify
            ? `
              <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-res-edit="${esc(req.id)}" title="Uredi">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-res-delete="${esc(req.id)}" title="Otkaži">
                <i class="fa-solid fa-trash"></i>
              </button>
            `
            : '<span class="text-muted small">Zaključano</span>';

          return `
            <tr>
              <td>#${esc(req.id)}</td>
              <td>
                <div class="fw-semibold">${esc(req.title)}</div>
                <small class="text-muted">${esc(location)}</small>
                ${notes}
              </td>
              <td>${esc(req.category_name || "-")}</td>
              <td>${HaustorAPI.formatPriorityBadge(req.priority)}</td>
              <td>${HaustorAPI.formatStatusBadge(req.status)}</td>
              <td class="text-end text-nowrap">${actions}</td>
            </tr>
          `;
        })
        .join("");
    }

    async function loadData() {
      try {
        const [buildings, apartments, categories, requests] = await Promise.all([
          HaustorAPI.buildings.list(),
          HaustorAPI.apartments.list(scopeParams),
          HaustorAPI.categories.list(),
          HaustorAPI.maintenanceRequests.list(reqScopeParams),
        ]);

        state.buildings = buildings || [];
        state.apartments = apartments || [];
        state.categories = categories || [];
        state.requests = requests || [];

        buildingSel.innerHTML = state.buildings.length
          ? state.buildings
              .map(
                (b) =>
                  `<option value="${esc(b.id)}">${esc(b.name)} (${esc(b.address)})</option>`
              )
              .join("")
          : '<option value="">Nema dostupnih zgrada</option>';

        categorySel.innerHTML = state.categories.length
          ? state.categories
              .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
              .join("")
          : '<option value="">Nema dostupnih kategorija</option>';

        renderApartmentsSummary();
        renderRequests();
        resetForm();
      } catch (err) {
        HaustorAPI.showAlert(
          "resident-alert",
          err.message || "Greška pri učitavanju podataka.",
          "danger"
        );
      }
    }

    buildingSel.addEventListener("change", () => {
      populateApartmentOptions(buildingSel.value, null);
    });

    cancelEditBtn.addEventListener("click", () => {
      HaustorAPI.showAlert("res-form-alert", "");
      resetForm();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      HaustorAPI.showAlert("res-form-alert", "");

      const payload = {
        building_id: Number(buildingSel.value),
        apartment_id: apartmentSel.value ? Number(apartmentSel.value) : null,
        category_id: Number(categorySel.value),
        priority: prioritySel.value,
        title: titleInput.value.trim(),
        description: descInput.value.trim(),
      };

      const editId = editIdInput.value;
      submitBtn.disabled = true;

      try {
        if (editId) {
          await HaustorAPI.maintenanceRequests.update(editId, payload);
          HaustorAPI.showAlert(
            "res-form-alert",
            "Prijava je uspješno ažurirana.",
            "success"
          );
        } else {
          await HaustorAPI.maintenanceRequests.create(payload);
          HaustorAPI.showAlert(
            "res-form-alert",
            "Prijava kvara je uspješno poslana!",
            "success"
          );
        }
        state.requests = await HaustorAPI.maintenanceRequests.list(reqScopeParams);
        renderRequests();
        resetForm();
      } catch (err) {
        HaustorAPI.showAlert(
          "res-form-alert",
          err.message || "Slanje prijave nije uspjelo.",
          "danger"
        );
      } finally {
        submitBtn.disabled = false;
      }
    });

    tbody.addEventListener("click", async (event) => {
      const editBtn = event.target.closest("[data-res-edit]");
      if (editBtn) {
        const id = editBtn.getAttribute("data-res-edit");
        const req = state.requests.find((r) => String(r.id) === String(id));
        if (!req) return;

        editIdInput.value = String(req.id);
        buildingSel.value = String(req.building_id);
        populateApartmentOptions(req.building_id, req.apartment_id);
        categorySel.value = String(req.category_id);
        prioritySel.value = req.priority || "medium";
        titleInput.value = req.title || "";
        descInput.value = req.description || "";
        formHeading.innerHTML = `<i class="fa-solid fa-pen text-primary me-2"></i>Uredi prijavu #${esc(req.id)}`;
        submitBtn.innerHTML =
          '<i class="fa-solid fa-floppy-disk me-1"></i> Sačuvaj izmjene';
        cancelEditBtn.classList.remove("d-none");
        titleInput.focus();
        return;
      }

      const delBtn = event.target.closest("[data-res-delete]");
      if (delBtn) {
        const id = delBtn.getAttribute("data-res-delete");
        if (!window.confirm(`Otkazati i obrisati prijavu #${id}?`)) return;
        try {
          await HaustorAPI.maintenanceRequests.remove(id);
          HaustorAPI.showAlert("resident-alert", "Prijava je obrisana.", "info");
          state.requests = await HaustorAPI.maintenanceRequests.list(reqScopeParams);
          renderRequests();
        } catch (err) {
          HaustorAPI.showAlert("resident-alert", err.message, "danger");
        }
      }
    });

    await loadData();
  }

  // =========================================================================
  // 2. MANAGER DASHBOARD (FULL 5-ENTITY CRUD + GEOCODING)
  // =========================================================================
  async function initManagerDashboard() {
    const state = {
      requests: [],
      buildings: [],
      apartments: [],
      categories: [],
      users: [],
      requestFilter: "",
      userRoleFilter: "",
      modalConfig: null,
    };

    const modalEl = document.getElementById("entity-modal");
    const modalInstance = modalEl && window.bootstrap ? new window.bootstrap.Modal(modalEl) : null;
    const modalTitle = document.getElementById("entity-modal-title");
    const modalFields = document.getElementById("entity-modal-fields");
    const modalForm = document.getElementById("entity-modal-form");
    const modalSaveBtn = document.getElementById("entity-modal-save-btn");

    function updateKpis() {
      const total = state.requests.length;
      const pending = state.requests.filter((r) => r.status === "pending").length;
      const inProgress = state.requests.filter((r) => r.status === "in_progress").length;
      const resolved = state.requests.filter((r) => r.status === "resolved").length;

      document.getElementById("kpi-total").textContent = String(total);
      document.getElementById("kpi-pending").textContent = String(pending);
      document.getElementById("kpi-in-progress").textContent = String(inProgress);
      document.getElementById("kpi-resolved").textContent = String(resolved);
    }

    function renderRequests() {
      const tbody = document.getElementById("mgr-requests-tbody");
      const filtered = state.requestFilter
        ? state.requests.filter((r) => r.status === state.requestFilter)
        : state.requests;

      if (!filtered.length) {
        tbody.innerHTML =
          '<tr><td colspan="7" class="text-center text-muted py-4">Nema zahtjeva za odabrani filter.</td></tr>';
        return;
      }

      tbody.innerHTML = filtered
        .map((req) => {
          const unit = req.apartment_number
            ? `${req.building_name || ""} (Stan ${req.apartment_number})`
            : `${req.building_name || ""} (Zajedničke)`;
          const notes = req.resolution_notes
            ? `<div class="small text-muted fst-italic mt-1">${esc(req.resolution_notes)}</div>`
            : "";

          return `
            <tr>
              <td>
                <div class="fw-semibold">#${esc(req.id)} ${esc(req.title)}</div>
                <small class="text-muted">${esc(req.category_name || "-")}</small>
                ${notes}
              </td>
              <td>${esc(unit)}</td>
              <td>${esc(req.reported_by_name || "-")}</td>
              <td>${HaustorAPI.formatPriorityBadge(req.priority)}</td>
              <td>${HaustorAPI.formatStatusBadge(req.status)}</td>
              <td>
                <select class="form-select form-select-sm w-auto" data-quick-status="${esc(req.id)}">
                  <option value="pending"${req.status === "pending" ? " selected" : ""}>Na čekanju</option>
                  <option value="in_progress"${req.status === "in_progress" ? " selected" : ""}>U toku</option>
                  <option value="resolved"${req.status === "resolved" ? " selected" : ""}>Riješeno</option>
                  <option value="rejected"${req.status === "rejected" ? " selected" : ""}>Odbijeno</option>
                </select>
              </td>
              <td class="text-end text-nowrap">
                <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-entity="request" data-id="${esc(req.id)}" title="Uredi">
                  <i class="fa-solid fa-pen"></i>
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-delete-entity="request" data-id="${esc(req.id)}" title="Obriši">
                  <i class="fa-solid fa-trash"></i>
                </button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    function renderBuildings() {
      const tbody = document.getElementById("mgr-buildings-tbody");
      if (!state.buildings.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="text-center text-muted py-4">Nema zgrada.</td></tr>';
        return;
      }

      tbody.innerHTML = state.buildings
        .map(
          (b) => `
          <tr>
            <td class="fw-semibold">${esc(b.name)}</td>
            <td>${esc(b.address)}, ${esc(b.postal_code)} ${esc(b.city)}</td>
            <td>${esc(b.total_floors)}</td>
            <td>${esc(b.manager_name || "Nedodijeljeno")}</td>
            <td>${osmLink(b.latitude, b.longitude)}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-outline-info btn-sm py-0 px-2 me-1" data-geocode-building="${esc(b.id)}" title="Geokodiraj putem Nominatim API-ja">
                <i class="fa-solid fa-location-crosshairs"></i>
              </button>
              <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-entity="building" data-id="${esc(b.id)}" title="Uredi">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-delete-entity="building" data-id="${esc(b.id)}" title="Obriši">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `
        )
        .join("");
    }

    function renderApartments() {
      const tbody = document.getElementById("mgr-apartments-tbody");
      if (!state.apartments.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="text-center text-muted py-4">Nema stanova.</td></tr>';
        return;
      }

      tbody.innerHTML = state.apartments
        .map(
          (a) => `
          <tr>
            <td class="fw-semibold">${esc(a.building_name || "Zgrada #" + a.building_id)}</td>
            <td>Stan ${esc(a.apartment_number)}</td>
            <td>${esc(a.floor)}</td>
            <td>${a.area_sqm !== null && a.area_sqm !== undefined ? esc(a.area_sqm) + " m²" : "-"}</td>
            <td>${a.resident_name ? esc(a.resident_name) : '<span class="text-muted">Slobodan</span>'}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-entity="apartment" data-id="${esc(a.id)}" title="Uredi">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-delete-entity="apartment" data-id="${esc(a.id)}" title="Obriši">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `
        )
        .join("");
    }

    function renderCategories() {
      const tbody = document.getElementById("mgr-categories-tbody");
      if (!state.categories.length) {
        tbody.innerHTML =
          '<tr><td colspan="5" class="text-center text-muted py-4">Nema kategorija.</td></tr>';
        return;
      }

      tbody.innerHTML = state.categories
        .map(
          (c) => `
          <tr>
            <td>#${esc(c.id)}</td>
            <td class="fw-semibold">${esc(c.name)}</td>
            <td class="small text-muted">${esc(c.description || "-")}</td>
            <td>${HaustorAPI.formatPriorityBadge(c.default_priority)}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-entity="category" data-id="${esc(c.id)}" title="Uredi">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-delete-entity="category" data-id="${esc(c.id)}" title="Obriši">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `
        )
        .join("");
    }

    function renderUsers() {
      const tbody = document.getElementById("mgr-users-tbody");
      const filtered = state.userRoleFilter
        ? state.users.filter((u) => u.role === state.userRoleFilter)
        : state.users;

      if (!filtered.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="text-center text-muted py-4">Nema korisnika.</td></tr>';
        return;
      }

      tbody.innerHTML = filtered
        .map(
          (u) => `
          <tr>
            <td>#${esc(u.id)}</td>
            <td class="fw-semibold">${esc(u.full_name)}</td>
            <td>${esc(u.email)}</td>
            <td>${esc(u.phone || "-")}</td>
            <td>${HaustorAPI.formatRoleBadge(u.role)}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-entity="user" data-id="${esc(u.id)}" title="Uredi">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-delete-entity="user" data-id="${esc(u.id)}" title="Obriši">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `
        )
        .join("");
    }

    async function loadAll() {
      try {
        const [requests, buildings, apartments, categories, users] =
          await Promise.all([
            HaustorAPI.maintenanceRequests.list(),
            HaustorAPI.buildings.list(),
            HaustorAPI.apartments.list(),
            HaustorAPI.categories.list(),
            HaustorAPI.users.list(),
          ]);

        state.requests = requests || [];
        state.buildings = buildings || [];
        state.apartments = apartments || [];
        state.categories = categories || [];
        state.users = users || [];

        updateKpis();
        renderRequests();
        renderBuildings();
        renderApartments();
        renderCategories();
        renderUsers();
      } catch (err) {
        HaustorAPI.showAlert(
          "manager-alert",
          err.message || "Greška pri učitavanju podataka.",
          "danger"
        );
      }
    }

    function openEntityModal(entity, record) {
      if (!modalInstance) return;
      state.modalConfig = { entity, id: record ? record.id : null };
      HaustorAPI.showAlert("entity-modal-alert", "");

      const isEdit = Boolean(record);
      const managers = state.users.filter((u) => u.role === "manager");
      const residents = state.users.filter((u) => u.role === "resident");

      if (entity === "request") {
        const selectedBuildingId = record
          ? record.building_id
          : (state.buildings[0] ? state.buildings[0].id : "");
        const buildModalApartmentOptions = (buildingId, selectedAptId) => {
          const matching = state.apartments.filter(
            (a) => String(a.building_id) === String(buildingId)
          );
          return (
            '<option value="">Zajedničke prostorije</option>' +
            matching
              .map(
                (a) =>
                  `<option value="${esc(a.id)}"${selectedAptId && String(selectedAptId) === String(a.id) ? " selected" : ""}>Stan ${esc(a.apartment_number)} (Sprat ${esc(a.floor)})</option>`
              )
              .join("")
          );
        };

        modalTitle.textContent = isEdit
          ? `Uredi zahtjev #${record.id}`
          : "Novi zahtjev za održavanje";
        modalFields.innerHTML = `
          <div class="mb-2">
            <label class="form-label small fw-semibold">Zgrada</label>
            <select name="building_id" class="form-select form-select-sm" required>
              ${state.buildings.map((b) => `<option value="${esc(b.id)}"${String(selectedBuildingId) === String(b.id) ? " selected" : ""}>${esc(b.name)}</option>`).join("")}
            </select>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Stan (opcionalno)</label>
            <select name="apartment_id" class="form-select form-select-sm">
              ${buildModalApartmentOptions(selectedBuildingId, record ? record.apartment_id : "")}
            </select>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Kategorija</label>
            <select name="category_id" class="form-select form-select-sm" required>
              ${state.categories.map((c) => `<option value="${esc(c.id)}"${record && String(record.category_id) === String(c.id) ? " selected" : ""}>${esc(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">Prioritet</label>
              <select name="priority" class="form-select form-select-sm" required>
                ${["low", "medium", "high", "urgent"].map((p) => `<option value="${p}"${(record ? record.priority : "medium") === p ? " selected" : ""}>${p}</option>`).join("")}
              </select>
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Status</label>
              <select name="status" class="form-select form-select-sm" required>
                ${["pending", "in_progress", "resolved", "rejected"].map((s) => `<option value="${s}"${(record ? record.status : "pending") === s ? " selected" : ""}>${s}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Naslov</label>
            <input name="title" type="text" class="form-control form-control-sm" maxlength="150" value="${esc(record ? record.title : "")}" required />
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Opis</label>
            <textarea name="description" class="form-control form-control-sm" rows="3" required>${esc(record ? record.description : "")}</textarea>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Napomena upravitelja</label>
            <textarea name="resolution_notes" class="form-control form-control-sm" rows="2">${esc(record && record.resolution_notes ? record.resolution_notes : "")}</textarea>
          </div>
        `;

        const modalBuildingSel = modalFields.querySelector('select[name="building_id"]');
        const modalApartmentSel = modalFields.querySelector('select[name="apartment_id"]');
        if (modalBuildingSel && modalApartmentSel) {
          modalBuildingSel.addEventListener("change", () => {
            modalApartmentSel.innerHTML = buildModalApartmentOptions(modalBuildingSel.value, "");
          });
        }
      } else if (entity === "building") {
        modalTitle.textContent = isEdit
          ? `Uredi zgradu #${record.id}`
          : "Nova zgrada";
        modalFields.innerHTML = `
          <div class="mb-2">
            <label class="form-label small fw-semibold">Naziv zgrade</label>
            <input name="name" type="text" class="form-control form-control-sm" maxlength="150" value="${esc(record ? record.name : "")}" required />
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Adresa</label>
            <input name="address" type="text" class="form-control form-control-sm" maxlength="255" value="${esc(record ? record.address : "")}" required />
          </div>
          <div class="row g-2 mb-2">
            <div class="col-7">
              <label class="form-label small fw-semibold">Grad</label>
              <input name="city" type="text" class="form-control form-control-sm" maxlength="100" value="${esc(record ? record.city : "Sarajevo")}" required />
            </div>
            <div class="col-5">
              <label class="form-label small fw-semibold">Poštanski broj</label>
              <input name="postal_code" type="text" class="form-control form-control-sm" maxlength="20" value="${esc(record ? record.postal_code : "71000")}" required />
            </div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-4">
              <label class="form-label small fw-semibold">Spratovi</label>
              <input name="total_floors" type="number" min="1" class="form-control form-control-sm" value="${esc(record ? record.total_floors : 4)}" required />
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Latituda</label>
              <input name="latitude" type="number" step="any" class="form-control form-control-sm" value="${esc(record && record.latitude !== null ? record.latitude : "")}" />
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Longituda</label>
              <input name="longitude" type="number" step="any" class="form-control form-control-sm" value="${esc(record && record.longitude !== null ? record.longitude : "")}" />
            </div>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Upravitelj</label>
            <select name="manager_id" class="form-select form-select-sm">
              <option value="">Nedodijeljeno</option>
              ${managers.map((m) => `<option value="${esc(m.id)}"${record && String(record.manager_id) === String(m.id) ? " selected" : ""}>${esc(m.full_name)}</option>`).join("")}
            </select>
          </div>
        `;
      } else if (entity === "apartment") {
        modalTitle.textContent = isEdit
          ? `Uredi stan #${record.id}`
          : "Novi stan";
        modalFields.innerHTML = `
          <div class="mb-2">
            <label class="form-label small fw-semibold">Zgrada</label>
            <select name="building_id" class="form-select form-select-sm" required>
              ${state.buildings.map((b) => `<option value="${esc(b.id)}"${record && String(record.building_id) === String(b.id) ? " selected" : ""}>${esc(b.name)}</option>`).join("")}
            </select>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Stanar (opcionalno)</label>
            <select name="resident_id" class="form-select form-select-sm">
              <option value="">Slobodan stan</option>
              ${residents.concat(managers).map((u) => `<option value="${esc(u.id)}"${record && String(record.resident_id) === String(u.id) ? " selected" : ""}>${esc(u.full_name)} (${esc(u.role)})</option>`).join("")}
            </select>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-4">
              <label class="form-label small fw-semibold">Broj stana</label>
              <input name="apartment_number" type="text" class="form-control form-control-sm" maxlength="20" value="${esc(record ? record.apartment_number : "")}" required />
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Sprat</label>
              <input name="floor" type="number" class="form-control form-control-sm" value="${esc(record ? record.floor : 0)}" required />
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Površina (m²)</label>
              <input name="area_sqm" type="number" step="0.01" min="1" class="form-control form-control-sm" value="${esc(record && record.area_sqm !== null ? record.area_sqm : "")}" />
            </div>
          </div>
        `;
      } else if (entity === "category") {
        modalTitle.textContent = isEdit
          ? `Uredi kategoriju #${record.id}`
          : "Nova kategorija";
        modalFields.innerHTML = `
          <div class="mb-2">
            <label class="form-label small fw-semibold">Naziv kategorije</label>
            <input name="name" type="text" class="form-control form-control-sm" maxlength="100" value="${esc(record ? record.name : "")}" required />
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Opis</label>
            <textarea name="description" class="form-control form-control-sm" rows="3">${esc(record && record.description ? record.description : "")}</textarea>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Zadani prioritet</label>
            <select name="default_priority" class="form-select form-select-sm" required>
              ${["low", "medium", "high", "urgent"].map((p) => `<option value="${p}"${(record ? record.default_priority : "medium") === p ? " selected" : ""}>${p}</option>`).join("")}
            </select>
          </div>
        `;
      } else if (entity === "user") {
        modalTitle.textContent = isEdit
          ? `Uredi korisnika #${record.id}`
          : "Novi korisnik";
        modalFields.innerHTML = `
          <div class="mb-2">
            <label class="form-label small fw-semibold">Ime i prezime</label>
            <input name="full_name" type="text" class="form-control form-control-sm" maxlength="100" value="${esc(record ? record.full_name : "")}" required />
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Email</label>
            <input name="email" type="email" class="form-control form-control-sm" maxlength="150" value="${esc(record ? record.email : "")}" required />
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">Telefon</label>
              <input name="phone" type="text" class="form-control form-control-sm" maxlength="30" value="${esc(record && record.phone ? record.phone : "")}" />
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Uloga</label>
              <select name="role" class="form-select form-select-sm" required>
                <option value="resident"${!record || record.role === "resident" ? " selected" : ""}>Stanar (resident)</option>
                <option value="manager"${record && record.role === "manager" ? " selected" : ""}>Upravitelj (manager)</option>
              </select>
            </div>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">${isEdit ? "Nova lozinka (ostavite prazno ako ne mijenjate)" : "Lozinka (min. 6 znakova)"}</label>
            <input name="password" type="password" class="form-control form-control-sm" minlength="6" ${isEdit ? "" : "required"} />
          </div>
        `;
      }

      modalInstance.show();
    }

    modalForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!state.modalConfig) return;

      const { entity, id } = state.modalConfig;
      const fd = new FormData(modalForm);
      const raw = Object.fromEntries(fd.entries());
      HaustorAPI.showAlert("entity-modal-alert", "");
      modalSaveBtn.disabled = true;

      try {
        if (entity === "request") {
          const payload = {
            building_id: Number(raw.building_id),
            apartment_id: raw.apartment_id ? Number(raw.apartment_id) : null,
            category_id: Number(raw.category_id),
            priority: raw.priority,
            status: raw.status,
            title: raw.title.trim(),
            description: raw.description.trim(),
            resolution_notes: raw.resolution_notes.trim() || null,
          };
          if (id) {
            await HaustorAPI.maintenanceRequests.update(id, payload);
          } else {
            await HaustorAPI.maintenanceRequests.create(payload);
          }
        } else if (entity === "building") {
          const payload = {
            name: raw.name.trim(),
            address: raw.address.trim(),
            city: raw.city.trim(),
            postal_code: raw.postal_code.trim(),
            total_floors: Number(raw.total_floors),
            latitude: raw.latitude !== "" ? Number(raw.latitude) : null,
            longitude: raw.longitude !== "" ? Number(raw.longitude) : null,
            manager_id: raw.manager_id ? Number(raw.manager_id) : null,
          };
          if (id) {
            await HaustorAPI.buildings.update(id, payload);
          } else {
            await HaustorAPI.buildings.create(payload);
          }
        } else if (entity === "apartment") {
          const payload = {
            building_id: Number(raw.building_id),
            resident_id: raw.resident_id ? Number(raw.resident_id) : null,
            apartment_number: raw.apartment_number.trim(),
            floor: Number(raw.floor),
            area_sqm: raw.area_sqm !== "" ? Number(raw.area_sqm) : null,
          };
          if (id) {
            await HaustorAPI.apartments.update(id, payload);
          } else {
            await HaustorAPI.apartments.create(payload);
          }
        } else if (entity === "category") {
          const payload = {
            name: raw.name.trim(),
            description: raw.description.trim() || null,
            default_priority: raw.default_priority,
          };
          if (id) {
            await HaustorAPI.categories.update(id, payload);
          } else {
            await HaustorAPI.categories.create(payload);
          }
        } else if (entity === "user") {
          const payload = {
            full_name: raw.full_name.trim(),
            email: raw.email.trim(),
            phone: raw.phone.trim() || null,
            role: raw.role,
          };
          if (raw.password && raw.password.length > 0) {
            payload.password = raw.password;
          }
          if (id) {
            await HaustorAPI.users.update(id, payload);
          } else {
            await HaustorAPI.users.create(payload);
          }
        }

        modalInstance.hide();
        HaustorAPI.showAlert(
          "manager-alert",
          id ? "Zapis je uspješno ažuriran." : "Novi zapis je uspješno kreiran.",
          "success"
        );
        await loadAll();
      } catch (err) {
        HaustorAPI.showAlert(
          "entity-modal-alert",
          err.message || "Čuvanje nije uspjelo.",
          "danger"
        );
      } finally {
        modalSaveBtn.disabled = false;
      }
    });

    // Add buttons
    document.getElementById("btn-add-request").addEventListener("click", () => openEntityModal("request", null));
    document.getElementById("btn-add-building").addEventListener("click", () => openEntityModal("building", null));
    document.getElementById("btn-add-apartment").addEventListener("click", () => openEntityModal("apartment", null));
    document.getElementById("btn-add-category").addEventListener("click", () => openEntityModal("category", null));
    document.getElementById("btn-add-user").addEventListener("click", () => openEntityModal("user", null));

    // Request filter buttons
    document.getElementById("mgr-request-filters").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-status]");
      if (!btn) return;
      state.requestFilter = btn.getAttribute("data-status") || "";
      document.querySelectorAll("#mgr-request-filters button").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("btn-primary", active);
        b.classList.toggle("active", active);
        b.classList.toggle("btn-outline-secondary", !active);
      });
      renderRequests();
    });

    // User role filter buttons
    document.getElementById("mgr-user-filters").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-role]");
      if (!btn) return;
      state.userRoleFilter = btn.getAttribute("data-role") || "";
      document.querySelectorAll("#mgr-user-filters button").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("btn-primary", active);
        b.classList.toggle("active", active);
        b.classList.toggle("btn-outline-secondary", !active);
      });
      renderUsers();
    });

    // Inline quick status change
    document.getElementById("mgr-requests-tbody").addEventListener("change", async (event) => {
      const sel = event.target.closest("select[data-quick-status]");
      if (!sel) return;
      const id = sel.getAttribute("data-quick-status");
      const newStatus = sel.value;
      sel.disabled = true;
      try {
        await HaustorAPI.maintenanceRequests.update(id, { status: newStatus });
        HaustorAPI.showAlert(
          "manager-alert",
          `Status zahtjeva #${id} je ažuriran.`,
          "success"
        );
        await loadAll();
      } catch (err) {
        HaustorAPI.showAlert("manager-alert", err.message, "danger");
        await loadAll();
      }
    });

    // Delegated edit, delete, and geocode clicks (scoped to view DOM so listeners never duplicate across SPA navigations)
    const managerTabsContent = document.querySelector("#pane-requests")
      ? document.querySelector("#pane-requests").parentElement
      : null;
    if (managerTabsContent) {
      managerTabsContent.addEventListener("click", async (event) => {
      const editBtn = event.target.closest("[data-edit-entity]");
      if (editBtn) {
        const entity = editBtn.getAttribute("data-edit-entity");
        const id = editBtn.getAttribute("data-id");
        const listMap = {
          request: state.requests,
          building: state.buildings,
          apartment: state.apartments,
          category: state.categories,
          user: state.users,
        };
        const record = (listMap[entity] || []).find(
          (item) => String(item.id) === String(id)
        );
        if (record) openEntityModal(entity, record);
        return;
      }

      const delBtn = event.target.closest("[data-delete-entity]");
      if (delBtn) {
        const entity = delBtn.getAttribute("data-delete-entity");
        const id = delBtn.getAttribute("data-id");
        if (!window.confirm(`Da li ste sigurni da želite obrisati zapis #${id}?`)) {
          return;
        }
        try {
          if (entity === "request") await HaustorAPI.maintenanceRequests.remove(id);
          else if (entity === "building") await HaustorAPI.buildings.remove(id);
          else if (entity === "apartment") await HaustorAPI.apartments.remove(id);
          else if (entity === "category") await HaustorAPI.categories.remove(id);
          else if (entity === "user") await HaustorAPI.users.remove(id);

          HaustorAPI.showAlert("manager-alert", "Zapis je uspješno obrisan.", "info");
          await loadAll();
        } catch (err) {
          HaustorAPI.showAlert("manager-alert", err.message, "danger");
        }
        return;
      }

      const geoBtn = event.target.closest("[data-geocode-building]");
      if (geoBtn) {
        const id = geoBtn.getAttribute("data-geocode-building");
        geoBtn.disabled = true;
        try {
          const res = await HaustorAPI.buildings.geocode(id);
          const alertType = res.geocoded ? "success" : "warning";
          HaustorAPI.showAlert("manager-alert", res.message, alertType);
          await loadAll();
        } catch (err) {
          HaustorAPI.showAlert("manager-alert", err.message, "danger");
        } finally {
          geoBtn.disabled = false;
        }
      }
      });
    }

    await loadAll();
  }

  // =========================================================================
  // 3. BUILDINGS MAP & EXTERNAL NOMINATIM GEOCODING
  // =========================================================================
  async function initBuildingsMap() {
    let buildings = [];
    const filterSelect = document.getElementById("map-building-filter");
    const grid = document.getElementById("map-buildings-grid");
    const searchForm = document.getElementById("geocode-search-form");
    const queryInput = document.getElementById("geocode-query-input");
    const searchBtn = document.getElementById("geocode-search-btn");
    const resultsBox = document.getElementById("geocode-results-box");
    const mapContainer = document.getElementById("buildings-leaflet-map");
    const managerMode = HaustorAPI.isManager();

    let map = null;
    let buildingMarkersLayer = null;
    let searchMarkerLayer = null;
    const buildingMarkersById = new Map();

    if (mapContainer && typeof window.L !== "undefined") {
      map = window.L.map(mapContainer).setView([43.8563, 18.4131], 13);
      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      buildingMarkersLayer = window.L.layerGroup().addTo(map);
      searchMarkerLayer = window.L.layerGroup().addTo(map);
    } else if (mapContainer) {
      mapContainer.innerHTML =
        '<div class="h-100 d-flex align-items-center justify-content-center text-muted small p-3 text-center">Interaktivna karta trenutno nije dostupna (provjerite internet konekciju). Koordinate zgrada su prikazane ispod.</div>';
    }

    function renderBuildingMarkers(list) {
      if (!map || !buildingMarkersLayer) return;
      buildingMarkersLayer.clearLayers();
      buildingMarkersById.clear();

      const coords = [];
      list.forEach((b) => {
        if (
          b.latitude === null ||
          b.latitude === undefined ||
          b.longitude === null ||
          b.longitude === undefined ||
          b.latitude === "" ||
          b.longitude === ""
        ) {
          return;
        }
        const lat = Number(b.latitude);
        const lon = Number(b.longitude);
        if (Number.isNaN(lat) || Number.isNaN(lon)) return;

        const marker = window.L.marker([lat, lon]).bindPopup(
          `<strong>${esc(b.name)}</strong><br>${esc(b.address)}, ${esc(b.postal_code)} ${esc(b.city)}<br><small>Spratovi: ${esc(b.total_floors)} &middot; Upravitelj: ${esc(b.manager_name || "Nedodijeljeno")}</small>`
        );
        marker.addTo(buildingMarkersLayer);
        buildingMarkersById.set(String(b.id), marker);
        coords.push([lat, lon]);
      });

      if (coords.length === 1) {
        map.setView(coords[0], 16);
      } else if (coords.length > 1) {
        map.fitBounds(coords, { padding: [35, 35], maxZoom: 15 });
      }
    }

    function showSearchPin(lat, lon, label) {
      if (!map || !searchMarkerLayer) return;
      searchMarkerLayer.clearLayers();
      const pin = window.L.circleMarker([lat, lon], {
        radius: 9,
        color: "#EA580C",
        fillColor: "#EA580C",
        fillOpacity: 0.85,
        weight: 2,
      })
        .bindPopup(
          `<strong>Pronađena lokacija</strong><br>${esc(label)}<br><code>${esc(Number(lat).toFixed(5))}, ${esc(Number(lon).toFixed(5))}</code>`
        )
        .addTo(searchMarkerLayer);
      map.setView([lat, lon], 16);
      pin.openPopup();
    }

    function renderBuildingCards(filterId) {
      const list =
        filterId && filterId !== "all"
          ? buildings.filter((b) => String(b.id) === String(filterId))
          : buildings;

      renderBuildingMarkers(list);

      if (filterId && filterId !== "all") {
        const marker = buildingMarkersById.get(String(filterId));
        if (marker) {
          marker.openPopup();
        }
      }

      if (!list.length) {
        grid.innerHTML =
          '<div class="col-12 text-center text-muted py-4">Nema zgrada za prikaz.</div>';
        return;
      }

      grid.innerHTML = list
        .map((b) => {
          const hasCoords =
            b.latitude !== null &&
            b.latitude !== undefined &&
            b.longitude !== null &&
            b.longitude !== undefined &&
            b.latitude !== "" &&
            b.longitude !== "";
          const focusBtn = hasCoords
            ? `
              <button type="button" class="btn btn-outline-secondary btn-sm mt-2 w-100" data-focus-building="${esc(b.id)}">
                <i class="fa-solid fa-map-pin me-1"></i> Prikaži na karti
              </button>
            `
            : "";
          const geocodeAction = managerMode
            ? `
              <button type="button" class="btn btn-outline-primary btn-sm mt-2 w-100" data-map-geocode="${esc(b.id)}">
                <i class="fa-solid fa-location-crosshairs me-1"></i> Ažuriraj koordinate (Nominatim)
              </button>
            `
            : "";

          return `
            <div class="col-md-4">
              <div class="card card-haustor h-100">
                <div class="card-body d-flex flex-column">
                  <div class="d-flex justify-content-between align-items-start mb-2">
                    <h6 class="fw-bold mb-0">${esc(b.name)}</h6>
                    <span class="badge bg-primary">${esc(b.total_floors)} spratova</span>
                  </div>
                  <p class="text-muted small mb-2">
                    <i class="fa-solid fa-location-dot me-1"></i> ${esc(b.address)}, ${esc(b.postal_code)} ${esc(b.city)}
                  </p>
                  <p class="text-muted small mb-2">
                    <i class="fa-solid fa-user-tie me-1"></i> Upravitelj: ${esc(b.manager_name || "Nedodijeljeno")}
                  </p>
                  <div class="small mt-auto">
                    Koordinate: ${osmLink(b.latitude, b.longitude)}
                  </div>
                  ${focusBtn}
                  ${geocodeAction}
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    async function loadBuildings() {
      try {
        buildings = (await HaustorAPI.buildings.list()) || [];
        filterSelect.innerHTML =
          '<option value="all" selected>Svi upravljani objekti</option>' +
          buildings
            .map(
              (b) =>
                `<option value="${esc(b.id)}">${esc(b.name)}, ${esc(b.city)}</option>`
            )
            .join("");
        renderBuildingCards("all");
      } catch (err) {
        HaustorAPI.showAlert(
          "map-alert",
          err.message || "Greška pri učitavanju zgrada.",
          "danger"
        );
      }
    }

    filterSelect.addEventListener("change", () => {
      renderBuildingCards(filterSelect.value);
    });

    searchForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const query = queryInput.value.trim();
      if (!query) return;

      HaustorAPI.showAlert("map-alert", "");
      searchBtn.disabled = true;
      resultsBox.innerHTML =
        '<div class="text-center text-muted py-3"><i class="fa-solid fa-spinner fa-spin me-2"></i>Pretraga putem OpenStreetMap Nominatim servisa...</div>';

      try {
        const res = await HaustorAPI.geocoding.search(query, 5, "ba");
        if (res.fallback) {
          resultsBox.innerHTML = `
            <div class="alert alert-warning mb-0 small">
              <i class="fa-solid fa-triangle-exclamation me-1"></i>
              <strong>Vanjski servis privremeno nedostupan:</strong> ${esc(res.message || "OpenStreetMap Nominatim trenutno nije dostupan.")}
              <div class="mt-1 text-muted">Postojeće koordinate zgrada u bazi ostaju prikazane na karti i ispod.</div>
            </div>
          `;
          return;
        }

        if (!res.results || !res.results.length) {
          if (searchMarkerLayer) searchMarkerLayer.clearLayers();
          resultsBox.innerHTML = `
            <div class="text-center text-muted py-2 small">
              Nema pronađenih lokacija za upit "<strong>${esc(query)}</strong>".
            </div>
          `;
          return;
        }

        const first = res.results[0];
        showSearchPin(first.latitude, first.longitude, first.display_name);

        resultsBox.innerHTML = `
          <div class="small fw-semibold text-muted mb-2">
            Pronađeno rezultata (${res.results.length}) — izvor: ${esc(res.provider)} (kliknite rezultat za prikaz na karti)
          </div>
          <div class="list-group list-group-flush rounded-2 border">
            ${res.results
              .map(
                (item, idx) => `
              <div class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
                <button
                  type="button"
                  class="btn btn-link text-start text-decoration-none p-0 text-dark"
                  data-search-result-lat="${esc(item.latitude)}"
                  data-search-result-lon="${esc(item.longitude)}"
                  data-search-result-label="${esc(item.display_name)}"
                >
                  <div class="fw-semibold small">
                    <i class="fa-solid fa-location-dot text-danger me-1"></i>${esc(item.display_name)}
                  </div>
                  <div class="text-muted" style="font-size: 0.78rem">
                    ${esc(item.city || "")} ${esc(item.postal_code || "")} ${esc(item.country || "")}
                  </div>
                </button>
                <div class="small text-nowrap">${osmLink(item.latitude, item.longitude)}</div>
              </div>
            `
              )
              .join("")}
          </div>
        `;
      } catch (err) {
        resultsBox.innerHTML = "";
        HaustorAPI.showAlert(
          "map-alert",
          err.message || "Greška pri pretrazi lokacije.",
          "danger"
        );
      } finally {
        searchBtn.disabled = false;
      }
    });

    resultsBox.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-search-result-lat]");
      if (!btn) return;
      const lat = Number(btn.getAttribute("data-search-result-lat"));
      const lon = Number(btn.getAttribute("data-search-result-lon"));
      const label = btn.getAttribute("data-search-result-label") || "";
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        showSearchPin(lat, lon, label);
        if (mapContainer) {
          mapContainer.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    });

    grid.addEventListener("click", async (event) => {
      const focusBtn = event.target.closest("[data-focus-building]");
      if (focusBtn) {
        const id = focusBtn.getAttribute("data-focus-building");
        const b = buildings.find((item) => String(item.id) === String(id));
        const marker = buildingMarkersById.get(String(id));
        if (map && b && marker) {
          map.setView([Number(b.latitude), Number(b.longitude)], 16);
          marker.openPopup();
          if (mapContainer) {
            mapContainer.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
        return;
      }

      const btn = event.target.closest("[data-map-geocode]");
      if (!btn) return;
      const id = btn.getAttribute("data-map-geocode");
      btn.disabled = true;
      try {
        const res = await HaustorAPI.buildings.geocode(id);
        HaustorAPI.showAlert(
          "map-alert",
          res.message,
          res.geocoded ? "success" : "warning"
        );
        await loadBuildings();
      } catch (err) {
        HaustorAPI.showAlert("map-alert", err.message, "danger");
      } finally {
        btn.disabled = false;
      }
    });

    await loadBuildings();
  }

  window.HaustorViews = {
    initResidentDashboard,
    initManagerDashboard,
    initBuildingsMap,
  };
})(window);
