import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, patchAuth, postAuth } from "../authApi.js";
import { canManageDirectory } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import Pagination from "./pagination.jsx";
import "./register.css";
import "./catalog-management.css";

const catalogs = {
  departments: {
    label: "Department",
    endpoint: "departments",
    maxLength: 150,
  },
  roles: {
    label: "Role",
    endpoint: "roles",
    maxLength: 100,
  },
};

const CATALOG_PAGE_SIZE = 10;

export default function CatalogManagement({ type }) {
  const navigate = useNavigate();
  const { label, endpoint, maxLength } = catalogs[type];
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
          setCanAdd(canManageDirectory(profile));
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
          current
            .map((item) => (item.id === editingItem.id ? updatedItem : item))
            .sort((first, second) => first.name.localeCompare(second.name)),
        );
        setNotice(result.message);
        setEditingItem(null);
      } else {
        const result = await postAuth(endpoint, { name });
        setItems((current) =>
          [...current, result.item].sort((first, second) =>
            first.name.localeCompare(second.name),
          ),
        );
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
  const normalizedNameFilter = nameFilter.trim().toLowerCase();
  const filteredItems = items.filter((item) => {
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
  });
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
            className="directory-edit-button"
            onClick={() => startEditing(item)}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className="directory-status-toggle"
          disabled={statusUpdatingId === item.id}
          onClick={() => toggleStatus(item)}
        >
          {statusUpdatingId === item.id
            ? "Updating..."
            : isInactive
              ? "Active"
              : "Inactive"}
        </button>
      </div>
    );
  };

  return (
    <AppShell>
      <main className="registration-page catalog-page">
        <section className="registration-card catalog-card">
          <header className="registration-header catalog-header">
            <div>
              <h1>{label}s</h1>
              <p className="registration-intro">
                View {label.toLowerCase()}s for user registration.
              </p>
            </div>
            {canAdd && !loading && (
              <button
                type="button"
                className="catalog-add-link"
                aria-expanded={showAddForm && !editingItem}
                aria-controls="catalog-add-form"
                onClick={toggleAddForm}
              >
                Add New
              </button>
            )}
          </header>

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
                  <select
                    value={statusFilter}
                    onChange={(event) => changeStatusFilter(event.target.value)}
                  >
                    <option value="all">All ({items.length})</option>
                    <option value="active">Active ({activeItems.length})</option>
                    <option value="inactive">
                      Inactive ({inactiveItems.length})
                    </option>
                  </select>
                </label>
                <label className="catalog-filter-field">
                  Created By
                  <select
                    value={createdByFilter}
                    onChange={(event) =>
                      changeCreatedByFilter(event.target.value)
                    }
                  >
                    <option value="">All Creators</option>
                    {createdByOptions.map((creator) => (
                      <option key={creator} value={creator}>
                        {creator}
                      </option>
                    ))}
                  </select>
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
                          <span>
                            {item.status === "active" ? "Active" : "Inactive"}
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
