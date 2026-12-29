import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, patchAuth, postAuth } from "../authApi.js";
import { canManageCatalog } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import Pagination from "./pagination.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./register.css";
import "./catalog-management.css";

const catalogs = {
  departments: {
    label: "Department",
    endpoint: "departments",
    maxLength: 150,
    icon: "apartment",
    iconTone: "is-departments",
    description: "View departments for user registration.",
  },
  roles: {
    label: "Role",
    endpoint: "roles",
    maxLength: 100,
    icon: "badge",
    iconTone: "is-roles",
    description: "View roles for user registration.",
  },
  workstreams: {
    label: "Workstream",
    endpoint: "workstreams",
    maxLength: 150,
    icon: "account_tree",
    iconTone: "is-workstreams",
    description: "Add and view workstreams.",
  },
};

const CATALOG_PAGE_SIZE = 10;

export default function CatalogManagement({ type }) {
  const navigate = useNavigate();
  const { label, endpoint, maxLength, icon, iconTone, description } =
    catalogs[type];
  const [items, setItems] = useState([]);
  const [profile, setProfile] = useState(null);
  const [canAdd, setCanAdd] = useState(false);
  const [name, setName] = useState("");
  const [editingItem, setEditingItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [nameFilter, setNameFilter] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState("");
  const [createdAtFilter, setCreatedAtFilter] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showAddForm, setShowAddForm] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    let active = true;
    setCurrentPage(1);
    setStatusFilter("all");
    setNameFilter("");
    setCreatedByFilter("");
    setCreatedAtFilter("");
    setShowAddForm(false);
    setEditingItem(null);
    setName("");

    Promise.all([getAuth(endpoint), getAuth("access")])
      .then(([result, profile]) => {
        if (active) {
          setItems(result.items);
          setProfile(profile);
          setCanAdd(canManageCatalog(profile));
        }
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [endpoint]);

  useEffect(() => {
    if (!notice) return undefined;

    const timeoutId = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    try {
      if (editingItem) {
        const result = await patchAuth(
          `${endpoint}/${editingItem.id}`,
          { name },
        );
        const updatedItem = result.item ?? {
          ...editingItem,
          name: name.trim(),
        };
        setItems((current) =>
          current.map((item) =>
            item.id === editingItem.id ? updatedItem : item,
          ),
        );
        setNotice(result.message);
        setEditingItem(null);
      } else {
        const result = await postAuth(endpoint, { name });
        setItems((current) => [result.item, ...current]);
        setCurrentPage(1);
        setNotice(result.message);
      }
      setName("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (item) => {
    setEditingItem(item);
    setName(item.name);
    setError("");
    setNotice("");
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const cancelEditing = () => {
    setEditingItem(null);
    setName("");
  };

  const toggleAddForm = () => {
    setError("");
    setNotice("");
    if (editingItem) {
      setEditingItem(null);
      setName("");
      setShowAddForm(true);
      return;
    }
    setShowAddForm((open) => {
      if (open) setName("");
      return !open;
    });
  };

  const showCatalogTitle =
    loading || items.length > 0 || type !== "departments";
  const toLocalDateKey = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const activeItems = items.filter((item) => item.status !== "inactive");
  const inactiveItems = items.filter((item) => item.status === "inactive");
  const createdByOptions = Array.from(
    new Set(items.map((item) => item.createdBy).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));
  const byStatusThenNewest = (first, second) => {
    const firstInactive = first.status === "inactive" ? 1 : 0;
    const secondInactive = second.status === "inactive" ? 1 : 0;
    if (firstInactive !== secondInactive) return firstInactive - secondInactive;
    const firstTime = first.createdAt ? new Date(first.createdAt).getTime() : 0;
    const secondTime = second.createdAt
      ? new Date(second.createdAt).getTime()
      : 0;
    if (secondTime !== firstTime) return secondTime - firstTime;
    return (second.id || 0) - (first.id || 0);
  };

  const normalizedNameFilter = nameFilter.trim().toLowerCase();
  const filteredItems = items
    .filter((item) => {
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "inactive"
          ? item.status === "inactive"
          : item.status !== "inactive");
      const matchesName =
        !normalizedNameFilter ||
        item.name.toLowerCase().includes(normalizedNameFilter);
      const matchesCreatedBy =
        !createdByFilter || (item.createdBy || "") === createdByFilter;
      const matchesCreatedAt =
        !createdAtFilter || toLocalDateKey(item.createdAt) === createdAtFilter;
      return matchesStatus && matchesName && matchesCreatedBy && matchesCreatedAt;
    })
    .sort(byStatusThenNewest);
  const hasActiveFilters =
    Boolean(normalizedNameFilter) ||
    statusFilter !== "all" ||
    Boolean(createdByFilter) ||
    Boolean(createdAtFilter);
  const pageCount = Math.max(
    1,
    Math.ceil(filteredItems.length / CATALOG_PAGE_SIZE),
  );
  const safePage = Math.min(Math.max(1, currentPage), pageCount);
  const visibleItems = filteredItems.slice(
    (safePage - 1) * CATALOG_PAGE_SIZE,
    safePage * CATALOG_PAGE_SIZE,
  );

  const changeStatusFilter = (nextStatus) => {
    setStatusFilter(nextStatus);
    setCurrentPage(1);
    cancelEditing();
  };

  const changeNameFilter = (value) => {
    setNameFilter(value);
    setCurrentPage(1);
  };

  const changeCreatedByFilter = (value) => {
    setCreatedByFilter(value);
    setCurrentPage(1);
  };

  const changeCreatedAtFilter = (value) => {
    setCreatedAtFilter(value);
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setNameFilter("");
    setStatusFilter("all");
    setCreatedByFilter("");
    setCreatedAtFilter("");
    setCurrentPage(1);
  };

  const toggleStatus = async (item) => {
    const nextStatus = item.status === "inactive" ? "active" : "inactive";
    setStatusUpdatingId(item.id);
    setError("");
    setNotice("");

    try {
      const result = await patchAuth(`${endpoint}/${item.id}/status`, {
        status: nextStatus,
      });
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? result.item : entry)),
      );
      if (nextStatus === "inactive" && editingItem?.id === item.id) {
        cancelEditing();
      }
      setNotice(result.message);
    } catch (requestError) {
      if (requestError.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setError(requestError.message);
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const renderRowActions = (item) => {
    if (!canAdd) {
      return <span className="directory-no-actions">—</span>;
    }

    const isInactive = item.status === "inactive";

    return (
      <div className="catalog-table-actions">
        {!isInactive && (
          <button
            type="button"
            className="directory-edit-button is-icon-only"
            onClick={() => startEditing(item)}
            aria-label={`Edit ${label.toLowerCase()}`}
            title="Edit"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              edit
            </span>
          </button>
        )}
        <button
          type="button"
          className={`directory-status-toggle ${isInactive ? "is-active-action" : "is-restrict-action"}`}
          disabled={statusUpdatingId === item.id}
          onClick={() => toggleStatus(item)}
        >
          {statusUpdatingId === item.id
            ? "Updating..."
            : isInactive
              ? "Activate"
              : "Restrict"}
        </button>
      </div>
    );
  };

  return (
    <AppShell>
      <main className="registration-page catalog-page">
        <section className="registration-card catalog-card">
          <header className="registration-header catalog-header catalog-hero-header">
            <div className="catalog-title-group">
              <span
                className={`catalog-title-icon ${iconTone}`}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined">{icon}</span>
              </span>
              <div>
                <h1>{label}s</h1>
                <p className="registration-intro">{description}</p>
              </div>
            </div>
            {canAdd && !loading && (
              <button
                type="button"
                className="catalog-add-link"
                aria-expanded={showAddForm && !editingItem}
                aria-controls="catalog-add-form"
                onClick={toggleAddForm}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  add
                </span>
                <span>Add New</span>
              </button>
            )}
          </header>

          {!loading && !error && (
            <div className="catalog-stat-strip" role="region" aria-label={`${label}s summary`}>
              {[
                { key: "all", label: `Total ${label}s`, value: items.length, icon, tone: "is-total" },
                { key: "active", label: "Active", value: activeItems.length, icon: "check_circle", tone: "is-active" },
                { key: "inactive", label: "Inactive", value: inactiveItems.length, icon: "block", tone: "is-inactive" },
              ].map((stat) => {
                const isSelected = statusFilter === stat.key;
                return (
                  <button
                    key={stat.key}
                    type="button"
                    className={`catalog-stat-card ${stat.tone} ${isSelected ? "is-selected" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => changeStatusFilter(stat.key)}
                  >
                    <span className="catalog-stat-icon" aria-hidden="true">
                      <span className="material-symbols-outlined">{stat.icon}</span>
                    </span>
                    <span className="catalog-stat-meta">
                      <span className="catalog-stat-label">{stat.label}</span>
                      <strong className="catalog-stat-value">{stat.value}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!canAdd && !loading && !error && (
            <p className="directory-permission-note">
              You have view-only access to {label.toLowerCase()}s.
            </p>
          )}

          {canAdd && !loading && (showAddForm || Boolean(editingItem)) && (
            <form
              ref={formRef}
              id="catalog-add-form"
              className="catalog-form"
              onSubmit={handleSubmit}
            >
              <label>
                {editingItem ? `Edit ${label}` : `New ${label}`}
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={maxLength}
                  required
                />
              </label>
              <button
                type="submit"
                className="registration-submit"
                disabled={saving}
              >
                {saving
                  ? editingItem
                    ? "Submitting..."
                    : "Adding..."
                  : editingItem
                    ? "Submit edit"
                    : `Add ${label}`}
              </button>
              {editingItem && (
                <button
                  type="button"
                  className="directory-cancel-button"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  Cancel
                </button>
              )}
            </form>
          )}

          {error && (
            <p className="registration-notice is-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="registration-notice is-success" role="status">
              {notice}
            </p>
          )}

          <section
            className="catalog-items"
            aria-labelledby={showCatalogTitle ? "catalog-items-title" : undefined}
            aria-label={showCatalogTitle ? undefined : `${label}s`}
          >
            {showCatalogTitle && (
              <h2 id="catalog-items-title">
                Existing {label.toLowerCase()}s
              </h2>
            )}
            {!loading && !error && (
              <div
                className="catalog-filter-bar"
                role="region"
                aria-label={`Filter ${label.toLowerCase()}s`}
              >
                <label className="catalog-filter-field">
                  {label} Name
                  <input
                    type="text"
                    value={nameFilter}
                    onChange={(event) => changeNameFilter(event.target.value)}
                    placeholder={`Filter by ${label.toLowerCase()} name...`}
                  />
                </label>
                <label className="catalog-filter-field catalog-filter-status">
                  Status
                  <SearchableSelect
                    compact
                    value={statusFilter}
                    onChange={(event) => changeStatusFilter(event.target.value)}
                    searchPlaceholder="Search status..."
                    options={[
                      { value: "all", label: `All (${items.length})` },
                      { value: "active", label: `Active (${activeItems.length})` },
                      {
                        value: "inactive",
                        label: `Inactive (${inactiveItems.length})`,
                      },
                    ]}
                  />
                </label>
                <label className="catalog-filter-field">
                  Created By
                  <SearchableSelect
                    compact
                    value={createdByFilter}
                    onChange={(event) =>
                      changeCreatedByFilter(event.target.value)
                    }
                    placeholder="All Creators"
                    searchPlaceholder="Search creators..."
                    options={[
                      { value: "", label: "All Creators" },
                      ...createdByOptions.map((creator) => ({
                        value: creator,
                        label: creator,
                      })),
                    ]}
                  />
                </label>
                <label className="catalog-filter-field">
                  Created At
                  <input
                    type="date"
                    value={createdAtFilter}
                    onChange={(event) =>
                      changeCreatedAtFilter(event.target.value)
                    }
                  />
                </label>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="catalog-filter-clear"
                    onClick={clearFilters}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
            {loading ? (
              <p role="status">Loading {label.toLowerCase()}s...</p>
            ) : filteredItems.length ? (
              <div className="catalog-table-wrap">
                <table className="catalog-table catalog-table-departments">
                  <thead>
                    <tr>
                      <th scope="col">{label} ID</th>
                      <th scope="col">{label} Name</th>
                      <th scope="col">Status</th>
                      <th scope="col">Created By</th>
                      <th scope="col">Created At</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.id}</td>
                        <td>{item.name}</td>
                        <td>
                          <span
                            className={`catalog-status-pill ${item.status === "active" ? "is-active" : "is-inactive"}`}
                          >
                            <span className="catalog-status-dot" aria-hidden="true" />
                            <span>
                              {item.status === "active" ? "Active" : "Inactive"}
                            </span>
                          </span>
                        </td>
                        <td>{item.createdBy || "Not recorded"}</td>
                        <td>
                          {item.createdAt
                            ? new Date(item.createdAt).toLocaleString()
                            : "Not recorded"}
                        </td>
                        <td>{renderRowActions(item)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : error ? null : (
              <p>
                {hasActiveFilters
                  ? `No ${label.toLowerCase()}s match the current filter.`
                  : type === "departments"
                    ? "No departments added Yet"
                    : `No ${label.toLowerCase()}s have been added yet.`}
              </p>
            )}
          </section>

          {!loading && !error && (
            <Pagination
              currentPage={safePage}
              totalItems={filteredItems.length}
              pageSize={CATALOG_PAGE_SIZE}
              onPageChange={setCurrentPage}
              ariaLabel={`${label} pages`}
            />
          )}
        </section>
      </main>
    </AppShell>
  );
}
