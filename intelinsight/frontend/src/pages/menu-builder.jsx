import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, postAuth } from "../authApi.js";
import { isItSoftwareDepartment } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./catalog-management.css";
import "./register.css";
import "./menu-builder.css";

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

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const groupedMenus = useMemo(() => {
    const groups = new Map();
    for (const option of menus) {
      if (normalizedSearch) {
        const haystack = [
          option.label || "",
          option.group || "",
          option.description || "",
          option.note || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) continue;
      }
      const groupName = option.group || "Other";
      if (!groups.has(groupName)) groups.set(groupName, []);
      groups.get(groupName).push(option);
    }

    const orderedNames = [
      ...SECTION_ORDER.filter((name) => groups.has(name)),
      ...Array.from(groups.keys()).filter((name) => !SECTION_ORDER.includes(name)),
    ];

    return orderedNames.map((name) => ({
      name,
      items: groups.get(name),
    }));
  }, [menus, normalizedSearch]);

  const handleRoleChange = (event) => {
    const nextId = event.target.value;
    setSelectedRoleId(nextId);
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

  const toggleGroupItems = (groupItems) => {
    setError("");
    setNotice("");
    const keys = groupItems.map((item) => item.key);
    const allChecked = keys.every((key) => checkedKeys.includes(key));

    setCheckedKeys((current) => {
      const next = new Set(current);
      if (allChecked) {
        for (const key of keys) {
          next.delete(key);
          if (key === "settings") {
            for (const childKey of settingsChildKeys) {
              next.delete(childKey);
            }
          }
        }
      } else {
        for (const key of keys) {
          next.add(key);
          if (settingsChildKeys.includes(key)) {
            next.add("settings");
          }
        }
      }
      return Array.from(next);
    });
  };

  const handleSelectAll = () => {
    setError("");
    setNotice("");
    setCheckedKeys(menus.map((option) => option.key));
  };

  const handleClearAll = () => {
    setError("");
    setNotice("");
    setCheckedKeys([]);
  };

  const hasChanges = useMemo(() => {
    if (!selectedRole) return false;
    const saved = [...(selectedRole.enabledMenus || [])].sort().join(",");
    const current = [...checkedKeys].sort().join(",");
    return saved !== current;
  }, [selectedRole, checkedKeys]);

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
      <main className="catalog-page mb-page">
        <section className="catalog-card">
          <header className="mb-header">
            <div className="mb-title-wrap">
              <h1 className="mb-title">Menu Builder</h1>
              <p className="mb-subtitle">
                Choose a role and check the sidebar options users with that role
                can view.
              </p>
            </div>
            {selectedRole && !loading && (
              <div className="mb-header-meta">
                <span
                  className={`mb-status-pill ${
                    selectedRole.configured ? "is-custom" : "is-default"
                  }`}
                >
                  <span className="mb-status-dot" aria-hidden="true" />
                  <span>
                    {selectedRole.configured
                      ? "Custom rules active"
                      : "Default access"}
                  </span>
                </span>
                <span className="mb-enabled-count">
                  {checkedKeys.length} / {menus.length} enabled
                </span>
              </div>
            )}
          </header>

          {loading ? (
            <p className="mb-loading" role="status">
              Loading roles and menu options...
            </p>
          ) : (
            <>
              <div className="mb-controls">
                <div className="mb-role-select">
                  <span className="mb-control-label">Role</span>
                  <SearchableSelect
                    compact
                    value={selectedRoleId}
                    onChange={handleRoleChange}
                    placeholder="Select a role..."
                    searchPlaceholder="Search roles..."
                    options={roles.map((role) => ({
                      value: String(role.id),
                      label: role.name,
                    }))}
                  />
                </div>

                <div className="mb-search-box">
                  <span className="mb-control-label">Filter Options</span>
                  <div className="mb-search-wrap">
                    <span
                      className="material-symbols-outlined mb-search-icon"
                      aria-hidden="true"
                    >
                      search
                    </span>
                    <input
                      type="text"
                      className="mb-search-input"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Search menu options..."
                      aria-label="Search menu options"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        className="mb-search-clear"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear search"
                      >
                        <span
                          className="material-symbols-outlined"
                          aria-hidden="true"
                        >
                          close
                        </span>
                      </button>
                    )}
                  </div>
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
                <div className="mb-panel">
                  <div className="mb-panel-top">
                    <span className="mb-panel-heading">
                      Checklist for <strong>{selectedRole.name}</strong>
                      {selectedRole.updatedBy && (
                        <span className="mb-updated-by">
                          · Last updated by {selectedRole.updatedBy}
                        </span>
                      )}
                    </span>
                    <div className="mb-quick-links">
                      <button
                        type="button"
                        className="mb-link-btn"
                        onClick={handleSelectAll}
                        disabled={saving || resetting}
                      >
                        Select all
                      </button>
                      <span className="mb-sep" aria-hidden="true">
                        |
                      </span>
                      <button
                        type="button"
                        className="mb-link-btn"
                        onClick={handleClearAll}
                        disabled={saving || resetting}
                      >
                        Clear all
                      </button>
                    </div>
                  </div>

                  {groupedMenus.length > 0 ? (
                    <div className="mb-checklist">
                      {groupedMenus.map((group) => {
                        const groupCheckedCount = group.items.filter((item) =>
                          checkedKeys.includes(item.key),
                        ).length;
                        const allGroupChecked =
                          groupCheckedCount === group.items.length;

                        return (
                          <div className="mb-group" key={group.name}>
                            <div className="mb-group-head">
                              <label className="mb-group-label">
                                <input
                                  type="checkbox"
                                  checked={allGroupChecked}
                                  ref={(el) => {
                                    if (el) {
                                      el.indeterminate =
                                        groupCheckedCount > 0 &&
                                        groupCheckedCount < group.items.length;
                                    }
                                  }}
                                  onChange={() => toggleGroupItems(group.items)}
                                  disabled={saving || resetting}
                                />
                                <span className="mb-group-name">
                                  {group.name}
                                </span>
                              </label>
                              <span className="mb-group-count">
                                {groupCheckedCount} of {group.items.length}
                              </span>
                            </div>

                            <ul className="mb-list">
                              {group.items.map((option) => {
                                const isChecked = checkedKeys.includes(
                                  option.key,
                                );
                                return (
                                  <li
                                    key={option.key}
                                    className={`mb-row ${
                                      isChecked ? "is-checked" : ""
                                    }`}
                                  >
                                    <label className="mb-row-label">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => toggleMenu(option.key)}
                                        disabled={saving || resetting}
                                      />
                                      <span
                                        className="material-symbols-outlined mb-row-icon"
                                        aria-hidden="true"
                                      >
                                        {option.icon}
                                      </span>
                                      <span className="mb-row-title">
                                        {option.label}
                                      </span>
                                      {option.note && (
                                        <span className="mb-row-note">
                                          {option.note}
                                        </span>
                                      )}
                                      <span className="mb-row-desc">
                                        {option.description}
                                      </span>
                                      <span
                                        className={`mb-row-state ${
                                          isChecked ? "is-on" : "is-off"
                                        }`}
                                      >
                                        {isChecked ? "Visible" : "Hidden"}
                                      </span>
                                    </label>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mb-empty">
                      No menu options match &ldquo;{searchQuery.trim()}&rdquo;.
                    </p>
                  )}

                  <div className="mb-footer">
                    <span className="mb-footer-hint">
                      {hasChanges
                        ? "You have unsaved changes."
                        : "Changes take effect immediately after saving."}
                    </span>
                    <div className="mb-footer-actions">
                      <button
                        type="button"
                        className="mb-reset-btn"
                        onClick={handleReset}
                        disabled={
                          saving || resetting || !selectedRole.configured
                        }
                      >
                        {resetting ? "Resetting..." : "Reset to Default"}
                      </button>
                      <button
                        type="button"
                        className="mb-save-btn"
                        onClick={handleSave}
                        disabled={
                          saving ||
                          resetting ||
                          (!hasChanges && selectedRole.configured)
                        }
                      >
                        {saving ? "Saving..." : "Save Permissions"}
                      </button>
                    </div>
                  </div>
                </div>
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
