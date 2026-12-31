import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, postAuth } from "../authApi.js";
import { isItSoftwareDepartment } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import Pagination from "./pagination.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./register.css";
import "./catalog-management.css";
import "./menu-builder.css";

const MENU_PAGE_SIZE = 15;

const SECTION_ORDER = [
  "Main Menu",
  "Settings",
  "Users",
  "Branches",
  "Organization",
];

export default function MenuBuilder() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [menus, setMenus] = useState([]);
  const [roles, setRoles] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [checkedKeys, setCheckedKeys] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([getAuth("access"), getAuth("menu-builder")])
      .then(([profile, overview]) => {
        if (!active) return;
        if (!isItSoftwareDepartment(profile)) {
          navigate("/dashboard", { replace: true });
          return;
        }
        const loadedMenus = Array.isArray(overview?.menus) ? overview.menus : [];
        const loadedRoles = Array.isArray(overview?.roles) ? overview.roles : [];
        setMenus(loadedMenus);
        setRoles(loadedRoles);
        if (loadedRoles.length > 0) {
          const firstRole = loadedRoles[0];
          setSelectedRoleId(String(firstRole.id));
          setCheckedKeys(firstRole.enabledMenus || []);
        }
        setLoading(false);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError?.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        if (requestError?.status === 403) {
          navigate("/dashboard", { replace: true });
          return;
        }
        setError(requestError.message || "Unable to load Menu Builder.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  const selectedRole = useMemo(
    () =>
      roles.find((role) => String(role.id) === String(selectedRoleId)) || null,
    [roles, selectedRoleId],
  );

  const settingsChildKeys = useMemo(
    () =>
      menus
        .filter((option) => option.parent === "settings")
        .map((option) => option.key),
    [menus],
  );

  const sectionOptions = useMemo(() => {
    const seen = new Set(menus.map((m) => m.group || "Other"));
    return [
      ...SECTION_ORDER.filter((name) => seen.has(name)),
      ...Array.from(seen).filter((name) => !SECTION_ORDER.includes(name)),
    ];
  }, [menus]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredMenus = useMemo(() => {
    return menus.filter((option) => {
      const groupName = option.group || "Other";
      if (sectionFilter !== "all" && groupName !== sectionFilter) return false;
      if (normalizedSearch) {
        const haystack = [
          option.label || "",
          groupName,
          option.description || "",
          option.note || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [menus, normalizedSearch, sectionFilter]);

  const orderedFilteredMenus = useMemo(() => {
    const orderIndex = (name) => {
      const idx = SECTION_ORDER.indexOf(name);
      return idx === -1 ? SECTION_ORDER.length : idx;
    };
    return [...filteredMenus].sort(
      (a, b) =>
        orderIndex(a.group || "Other") - orderIndex(b.group || "Other"),
    );
  }, [filteredMenus]);

  const pageCount = Math.max(
    1,
    Math.ceil(orderedFilteredMenus.length / MENU_PAGE_SIZE),
  );
  const safePage = Math.min(Math.max(1, currentPage), pageCount);
  const pagedMenus = useMemo(
    () =>
      orderedFilteredMenus.slice(
        (safePage - 1) * MENU_PAGE_SIZE,
        safePage * MENU_PAGE_SIZE,
      ),
    [orderedFilteredMenus, safePage],
  );

  const groupedMenus = useMemo(() => {
    const groups = new Map();
    for (const option of pagedMenus) {
      const groupName = option.group || "Other";
      if (!groups.has(groupName)) groups.set(groupName, []);
      groups.get(groupName).push(option);
    }

    const orderedNames = [
      ...SECTION_ORDER.filter((name) => groups.has(name)),
      ...Array.from(groups.keys()).filter(
        (name) => !SECTION_ORDER.includes(name),
      ),
    ];

    return orderedNames.map((name) => ({
      name,
      items: groups.get(name),
    }));
  }, [pagedMenus]);

  const visibleMenuKeys = useMemo(
    () => groupedMenus.flatMap((group) => group.items.map((item) => item.key)),
    [groupedMenus],
  );

  const allVisibleChecked =
    visibleMenuKeys.length > 0 &&
    visibleMenuKeys.every((key) => checkedKeys.includes(key));
  const someVisibleChecked =
    visibleMenuKeys.some((key) => checkedKeys.includes(key)) &&
    !allVisibleChecked;

  const handleRoleChange = (event) => {
    const nextId = event.target.value;
    setSelectedRoleId(nextId);
    setCurrentPage(1);
    setError("");
    setNotice("");
    const nextRole = roles.find((role) => String(role.id) === String(nextId));
    setCheckedKeys(nextRole ? [...(nextRole.enabledMenus || [])] : []);
  };

  const toggleMenu = (key) => {
    setError("");
    setNotice("");
    setCheckedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
        if (key === "settings") {
          for (const childKey of settingsChildKeys) {
            next.delete(childKey);
          }
        }
      } else {
        next.add(key);
        if (settingsChildKeys.includes(key)) {
          next.add("settings");
        }
      }
      return Array.from(next);
    });
  };

  const toggleKeysBatch = (keys, shouldCheck) => {
    setError("");
    setNotice("");
    setCheckedKeys((current) => {
      const next = new Set(current);
      if (shouldCheck) {
        for (const key of keys) {
          next.add(key);
          if (settingsChildKeys.includes(key)) {
            next.add("settings");
          }
        }
      } else {
        for (const key of keys) {
          next.delete(key);
          if (key === "settings") {
            for (const childKey of settingsChildKeys) {
              next.delete(childKey);
            }
          }
        }
      }
      return Array.from(next);
    });
  };

  const handleSelectAll = () =>
    toggleKeysBatch(
      menus.map((option) => option.key),
      true,
    );

  const handleClearAll = () =>
    toggleKeysBatch(
      menus.map((option) => option.key),
      false,
    );

  const hasChanges = useMemo(() => {
    if (!selectedRole) return false;
    const saved = [...(selectedRole.enabledMenus || [])].sort().join(",");
    const current = [...checkedKeys].sort().join(",");
    return saved !== current;
  }, [selectedRole, checkedKeys]);

  const hiddenCount = Math.max(0, menus.length - checkedKeys.length);

  const applyRoleUpdate = (updatedRole, message) => {
    setRoles((current) =>
      current.map((role) => (role.id === updatedRole.id ? updatedRole : role)),
    );
    setCheckedKeys([...(updatedRole.enabledMenus || [])]);
    setNotice(message);
    window.dispatchEvent(new CustomEvent("menu-permissions-updated"));
  };

  const handleSave = async () => {
    if (!selectedRole || saving) return;
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await postAuth(`menu-builder/${selectedRole.id}`, {
        enabledMenus: checkedKeys,
      });
      if (result.role) {
        applyRoleUpdate(
          result.role,
          result.message || `Menu permissions saved for ${selectedRole.name}.`,
        );
      }
    } catch (requestError) {
      setError(requestError.message || "Failed to save menu permissions.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!selectedRole || resetting) return;
    setResetting(true);
    setError("");
    setNotice("");

    try {
      const result = await postAuth(`menu-builder/${selectedRole.id}`, {
        action: "reset",
      });
      if (result.role) {
        applyRoleUpdate(
          result.role,
          result.message || `Menu permissions reset for ${selectedRole.name}.`,
        );
      }
    } catch (requestError) {
      setError(requestError.message || "Failed to reset menu permissions.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <AppShell>
      <main className="registration-page catalog-page menu-builder-page">
        <section className="registration-card catalog-card">
          {/* Matching Hero Header */}
          <header className="registration-header catalog-header catalog-hero-header">
            <div className="catalog-title-group">
              <span
                className="catalog-title-icon menu-builder-title-icon"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined">widgets</span>
              </span>
              <div>
                <h1>Menu Builder</h1>
                <p className="registration-intro">
                  Select a role and manage which sidebar options users with that
                  role can view.
                </p>
              </div>
            </div>

            {selectedRole && !loading && (
              <div className="menu-builder-header-actions">
                <button
                  type="button"
                  className="catalog-add-link"
                  onClick={handleSave}
                  disabled={
                    saving ||
                    resetting ||
                    (!hasChanges && selectedRole.configured)
                  }
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    save
                  </span>
                  <span>{saving ? "Saving..." : "Save Permissions"}</span>
                </button>
              </div>
            )}
          </header>

          {/* Matching Stat Strip */}
          {!loading && selectedRole && (
            <div
              className="catalog-stat-strip"
              role="region"
              aria-label="Menu permissions summary"
            >
              <div className="catalog-stat-card is-total menu-builder-stat">
                <span className="catalog-stat-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">widgets</span>
                </span>
                <span className="catalog-stat-meta">
                  <span className="catalog-stat-label">Total Options</span>
                  <strong className="catalog-stat-value">{menus.length}</strong>
                </span>
              </div>
              <div className="catalog-stat-card is-active menu-builder-stat">
                <span className="catalog-stat-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">
                    check_circle
                  </span>
                </span>
                <span className="catalog-stat-meta">
                  <span className="catalog-stat-label">Visible</span>
                  <strong className="catalog-stat-value">
                    {checkedKeys.length}
                  </strong>
                </span>
              </div>
              <div className="catalog-stat-card is-inactive menu-builder-stat">
                <span className="catalog-stat-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">
                    visibility_off
                  </span>
                </span>
                <span className="catalog-stat-meta">
                  <span className="catalog-stat-label">Hidden</span>
                  <strong className="catalog-stat-value">{hiddenCount}</strong>
                </span>
              </div>
            </div>
          )}

          {loading ? (
            <p className="menu-builder-loading" role="status">
              Loading roles and menu options...
            </p>
          ) : (
            <>
              {/* Matching Filter Bar */}
              <div className="menu-builder-filter-bar">
                <label className="menu-builder-filter-field is-role">
                  <span>Role</span>
                  <SearchableSelect
                    compact
                    value={selectedRoleId}
                    onChange={handleRoleChange}
                    placeholder="Select role..."
                    searchPlaceholder="Search roles..."
                    options={roles.map((role) => ({
                      value: String(role.id),
                      label: role.name,
                    }))}
                  />
                </label>

                <label className="menu-builder-filter-field is-section">
                  <span>Section</span>
                  <SearchableSelect
                    compact
                    value={sectionFilter}
                    onChange={(event) => {
                      setSectionFilter(event.target.value);
                      setCurrentPage(1);
                    }}
                    searchPlaceholder="Search section..."
                    options={[
                      { value: "all", label: "All Sections" },
                      ...sectionOptions.map((name) => ({
                        value: name,
                        label: name,
                      })),
                    ]}
                  />
                </label>

                <label className="menu-builder-filter-field is-search">
                  <span>Search Option</span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(event) => {
                      setSearchQuery(event.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search menu options..."
                  />
                </label>

                <div className="menu-builder-filter-actions">
                  <button
                    type="button"
                    className="directory-edit-button"
                    onClick={handleSelectAll}
                    disabled={saving || resetting}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="directory-edit-button"
                    onClick={handleClearAll}
                    disabled={saving || resetting}
                  >
                    Clear All
                  </button>
                  {selectedRole && (
                    <button
                      type="button"
                      className="directory-edit-button menu-builder-reset-btn"
                      onClick={handleReset}
                      disabled={
                        saving || resetting || !selectedRole.configured
                      }
                    >
                      {resetting ? "Resetting..." : "Reset Default"}
                    </button>
                  )}
                </div>
              </div>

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

              {selectedRole ? (
                <section className="catalog-items">
                  <div className="menu-builder-table-title-row">
                    <h2>
                      Sidebar Checklist — {selectedRole.name}
                    </h2>
                    <span
                      className={`catalog-status-pill ${
                        selectedRole.configured ? "is-active" : "is-inactive"
                      }`}
                    >
                      <span
                        className="catalog-status-dot"
                        aria-hidden="true"
                      />
                      <span>
                        {selectedRole.configured
                          ? "Custom rules active"
                          : "Default access"}
                      </span>
                    </span>
                  </div>

                  <div className="catalog-table-wrap menu-builder-table-wrap">
                    <table className="catalog-table menu-builder-table">
                      <thead>
                        <tr>
                          <th scope="col" className="menu-builder-col-check">
                            <input
                              type="checkbox"
                              checked={allVisibleChecked}
                              ref={(el) => {
                                if (el) el.indeterminate = someVisibleChecked;
                              }}
                              onChange={() =>
                                toggleKeysBatch(
                                  visibleMenuKeys,
                                  !allVisibleChecked,
                                )
                              }
                              aria-label="Toggle all visible menu options"
                              disabled={
                                saving ||
                                resetting ||
                                visibleMenuKeys.length === 0
                              }
                            />
                          </th>
                          <th scope="col">Menu Option</th>
                          <th scope="col">Section</th>
                          <th scope="col">Description</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupedMenus.length > 0 ? (
                          groupedMenus.map((group) => {
                            const groupKeys = group.items.map(
                              (item) => item.key,
                            );
                            const groupCheckedCount = groupKeys.filter((key) =>
                              checkedKeys.includes(key),
                            ).length;
                            const allGroupChecked =
                              groupCheckedCount === groupKeys.length;
                            const someGroupChecked =
                              groupCheckedCount > 0 && !allGroupChecked;

                            return (
                              <React.Fragment key={group.name}>
                                <tr className="menu-builder-group-row">
                                  <td className="menu-builder-col-check">
                                    <input
                                      type="checkbox"
                                      checked={allGroupChecked}
                                      ref={(el) => {
                                        if (el) {
                                          el.indeterminate = someGroupChecked;
                                        }
                                      }}
                                      onChange={() =>
                                        toggleKeysBatch(
                                          groupKeys,
                                          !allGroupChecked,
                                        )
                                      }
                                      aria-label={`Toggle ${group.name} group`}
                                      disabled={saving || resetting}
                                    />
                                  </td>
                                  <td colSpan={4}>
                                    <span className="menu-builder-group-label">
                                      {group.name}
                                    </span>
                                    <span className="menu-builder-group-count">
                                      {groupCheckedCount} / {group.items.length}
                                    </span>
                                  </td>
                                </tr>
                                {group.items.map((option) => {
                                  const isChecked = checkedKeys.includes(
                                    option.key,
                                  );
                                  return (
                                    <tr
                                      key={option.key}
                                      className={`menu-builder-row ${
                                        isChecked ? "is-checked" : ""
                                      }`}
                                      onClick={() => {
                                        if (!saving && !resetting) {
                                          toggleMenu(option.key);
                                        }
                                      }}
                                    >
                                      <td
                                        className="menu-builder-col-check"
                                        onClick={(event) =>
                                          event.stopPropagation()
                                        }
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() =>
                                            toggleMenu(option.key)
                                          }
                                          aria-label={`Enable ${option.label}`}
                                          disabled={saving || resetting}
                                        />
                                      </td>
                                      <td>
                                        <div className="menu-builder-option-cell">
                                          <span
                                            className="material-symbols-outlined menu-builder-option-icon"
                                            aria-hidden="true"
                                          >
                                            {option.icon}
                                          </span>
                                          <span className="menu-builder-option-name">
                                            {option.label}
                                          </span>
                                          {option.note && (
                                            <span className="menu-builder-note-tag">
                                              {option.note}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td>{group.name}</td>
                                      <td className="menu-builder-desc-cell">
                                        {option.description}
                                      </td>
                                      <td>
                                        <span
                                          className={`catalog-status-pill ${
                                            isChecked
                                              ? "is-active"
                                              : "is-inactive"
                                          }`}
                                        >
                                          <span
                                            className="catalog-status-dot"
                                            aria-hidden="true"
                                          />
                                          <span>
                                            {isChecked ? "Visible" : "Hidden"}
                                          </span>
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} className="menu-builder-empty-cell">
                              No menu options match &ldquo;{searchQuery.trim()}
                              &rdquo;.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={safePage}
                    totalItems={orderedFilteredMenus.length}
                    pageSize={MENU_PAGE_SIZE}
                    onPageChange={setCurrentPage}
                    ariaLabel="Menu option pages"
                  />

                  <div className="menu-builder-footer-bar">
                    <span className="menu-builder-footer-meta">
                      {hasChanges
                        ? `Unsaved changes for ${selectedRole.name}. Click Save Permissions to apply.`
                        : selectedRole.updatedBy
                          ? `Last updated by ${selectedRole.updatedBy}.`
                          : "Changes apply immediately to users with this role after saving."}
                    </span>
                    <button
                      type="button"
                      className="catalog-add-link"
                      onClick={handleSave}
                      disabled={
                        saving ||
                        resetting ||
                        (!hasChanges && selectedRole.configured)
                      }
                    >
                      <span
                        className="material-symbols-outlined"
                        aria-hidden="true"
                      >
                        save
                      </span>
                      <span>{saving ? "Saving..." : "Save Permissions"}</span>
                    </button>
                  </div>
                </section>
              ) : (
                <p className="directory-empty-state">
                  No active roles found. Create a role first to configure menu
                  access.
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </AppShell>
  );
}
