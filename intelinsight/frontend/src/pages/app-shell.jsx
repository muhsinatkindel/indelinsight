import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { getAuth } from "../authApi.js";
import {
  canAccessMenuBuilder,
  canAddBranches,
  canAddUsers,
  canResetUserPassword,
  hasMenuAccess,
} from "../directory-permissions.js";
import { AppFooter, AuthHeader } from "./auth-chrome.jsx";
import ForcePasswordModal from "./force-password-modal.jsx";
import "./dashboard.css";

export default function AppShell({ children }) {
  const { pathname } = useLocation();
  const isUsersRoute =
    pathname.startsWith("/users") ||
    pathname === "/register" ||
    pathname.startsWith("/register/user");
  const isBranchesRoute =
    pathname.startsWith("/branches") ||
    pathname.startsWith("/register/branch");
  const isCatalogRoute =
    pathname.startsWith("/departments") ||
    pathname.startsWith("/roles") ||
    pathname.startsWith("/workstreams");
  const isResetPasswordRoute = pathname.startsWith("/reset-password");
  const isSettingsRoute =
    isUsersRoute || isBranchesRoute || isCatalogRoute || isResetPasswordRoute;

  const [canManage, setCanManage] = useState(false);
  const [allowDashboard, setAllowDashboard] = useState(true);
  const [allowMenuBuilder, setAllowMenuBuilder] = useState(false);
  const [allowSettings, setAllowSettings] = useState(false);
  const [allowAddUsers, setAllowAddUsers] = useState(false);
  const [allowUsersList, setAllowUsersList] = useState(false);
  const [allowAddBranches, setAllowAddBranches] = useState(false);
  const [allowBranchesList, setAllowBranchesList] = useState(false);
  const [allowDepartments, setAllowDepartments] = useState(false);
  const [allowRoles, setAllowRoles] = useState(false);
  const [allowWorkstreams, setAllowWorkstreams] = useState(false);
  const [allowResetPassword, setAllowResetPassword] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(isSettingsRoute);
  const [openGroups, setOpenGroups] = useState({
    users: isUsersRoute,
    branches: isBranchesRoute,
  });

  useEffect(() => {
    if (isSettingsRoute) {
      setSettingsOpen(true);
    }
    if (isUsersRoute || isBranchesRoute) {
      setOpenGroups((current) => ({
        users: current.users || isUsersRoute,
        branches: current.branches || isBranchesRoute,
      }));
    }
  }, [isSettingsRoute, isUsersRoute, isBranchesRoute]);

  useEffect(() => {
    let active = true;
    const loadAccess = () => {
      getAuth("access")
        .then((profile) => {
          if (!active) return;
          const nextUsersAdd =
            canAddUsers(profile) && hasMenuAccess(profile, "users_add");
          const nextUsersList = hasMenuAccess(profile, "users_list");
          const nextBranchesAdd =
            canAddBranches(profile) && hasMenuAccess(profile, "branches_add");
          const nextBranchesList = hasMenuAccess(profile, "branches_list");
          const nextDepartments = hasMenuAccess(profile, "departments");
          const nextRoles = hasMenuAccess(profile, "roles");
          const nextWorkstreams = hasMenuAccess(profile, "workstreams");
          const nextResetPassword =
            canResetUserPassword(profile) &&
            hasMenuAccess(profile, "reset_password");
          const nextMenuBuilder = canAccessMenuBuilder(profile);
          const hasAnySettingsChild =
            nextUsersAdd ||
            nextUsersList ||
            nextBranchesAdd ||
            nextBranchesList ||
            nextDepartments ||
            nextRoles ||
            nextWorkstreams ||
            nextResetPassword;

          setCanManage(nextMenuBuilder || hasAnySettingsChild);
          setAllowDashboard(hasMenuAccess(profile, "dashboard"));
          setAllowMenuBuilder(nextMenuBuilder);
          setAllowAddUsers(nextUsersAdd);
          setAllowUsersList(nextUsersList);
          setAllowAddBranches(nextBranchesAdd);
          setAllowBranchesList(nextBranchesList);
          setAllowDepartments(nextDepartments);
          setAllowRoles(nextRoles);
          setAllowWorkstreams(nextWorkstreams);
          setAllowResetPassword(nextResetPassword);
          setAllowSettings(
            hasMenuAccess(profile, "settings") && hasAnySettingsChild,
          );
          setMustChangePassword(profile?.mustChangePassword === true);
          setAccountEmail(profile?.email || "");
        })
        .catch(() => {
          if (!active) return;
          setCanManage(false);
          setAllowDashboard(false);
          setAllowMenuBuilder(false);
          setAllowSettings(false);
          setAllowAddUsers(false);
          setAllowUsersList(false);
          setAllowAddBranches(false);
          setAllowBranchesList(false);
          setAllowDepartments(false);
          setAllowRoles(false);
          setAllowWorkstreams(false);
          setAllowResetPassword(false);
          setMustChangePassword(false);
          setAccountEmail("");
        });
    };

    loadAccess();
    window.addEventListener("menu-permissions-updated", loadAccess);

    return () => {
      active = false;
      window.removeEventListener("menu-permissions-updated", loadAccess);
    };
  }, []);

  const toggleGroup = (key) => {
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }));
  };

  const navGroups = [
    {
      key: "users",
      label: "Users",
      icon: "group",
      tone: "is-sky",
      subnavId: "user-subnav",
      links: [
        ...(allowAddUsers
          ? [
            {
              to: "/register/user",
              label: "Add New User",
              icon: "person_add",
              end: true,
            },
          ]
          : []),
        ...(allowUsersList
          ? [
            {
              to: "/users",
              label: "Users List",
              icon: "format_list_bulleted",
            },
          ]
          : []),
      ],
    },
    {
      key: "branches",
      label: "Branches",
      icon: "domain",
      tone: "is-indigo",
      subnavId: "branch-subnav",
      links: [
        ...(allowAddBranches
          ? [
            {
              to: "/register/branch",
              label: "Add New Branch",
              icon: "add_business",
              end: true,
            },
          ]
          : []),
        ...(allowBranchesList
          ? [
            {
              to: "/branches",
              label: "Branch List",
              icon: "format_list_bulleted",
            },
          ]
          : []),
      ],
    },
  ].filter((group) => group.links.length > 0);

  const renderGroup = (group) => {
    const isOpen = openGroups[group.key];
    return (
      <div className="sidebar-nav-group" key={group.key}>
        <button
          type="button"
          className={`sidebar-link sidebar-sublink sidebar-nav-toggle ${group.tone} ${isOpen ? "is-expanded" : ""
            }`}
          aria-expanded={isOpen}
          aria-controls={group.subnavId}
          onClick={() => toggleGroup(group.key)}
        >
          <span className="sidebar-subicon" aria-hidden="true">
            <span className="material-symbols-outlined">{group.icon}</span>
          </span>
          <span>{group.label}</span>
          <span
            className={`material-symbols-outlined sidebar-chevron ${isOpen ? "is-open" : ""
              }`}
            aria-hidden="true"
          >
            expand_more
          </span>
        </button>
        {isOpen && (
          <div className="sidebar-subnav is-nested" id={group.subnavId}>
            {group.links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `sidebar-link sidebar-sublink is-leaf ${isActive ? "active" : ""
                  }`
                }
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="dashboard-page">
      <AuthHeader showAccountMenu />

      <div className="dashboard-shell">
        <aside className="dashboard-sidebar" aria-label="Sidebar Navigation">
          <div className="sidebar-glow is-top" aria-hidden="true" />
          <div className="sidebar-glow is-bottom" aria-hidden="true" />

          <div className="sidebar-section">
            <nav className="sidebar-nav">
              {allowDashboard && (
                <NavLink
                  to="/dashboard"
                  end
                  className={({ isActive }) =>
                    `sidebar-link sidebar-primary-item ${isActive ? "active" : ""
                    }`
                  }
                >
                  <span className="sidebar-icon-wrap is-dashboard" aria-hidden="true">
                    <span className="material-symbols-outlined">dashboard</span>
                  </span>
                  <span>Dashboard</span>
                </NavLink>
              )}

              {canManage && (
                <>
                  {allowMenuBuilder && (
                    <NavLink
                      to="/menu-builder"
                      className={({ isActive }) =>
                        `sidebar-link sidebar-primary-item ${isActive ? "active" : ""
                        }`
                      }
                    >
                      <span className="sidebar-icon-wrap is-menu-builder" aria-hidden="true">
                        <span className="material-symbols-outlined">widgets</span>
                      </span>
                      <span>Menu Builder</span>
                    </NavLink>
                  )}

                  {allowSettings && (
                    <div className="sidebar-nav-group">
                      <button
                        type="button"
                        className={`sidebar-link sidebar-primary-item sidebar-nav-toggle ${isSettingsRoute && !settingsOpen ? "active" : ""
                          } ${settingsOpen ? "is-expanded" : ""}`}
                        aria-expanded={settingsOpen}
                        aria-controls="settings-subnav"
                        onClick={() => setSettingsOpen((open) => !open)}
                      >
                        <span className="sidebar-icon-wrap is-settings" aria-hidden="true">
                          <span className="material-symbols-outlined">
                            settings
                          </span>
                        </span>
                        <span>Settings</span>
                        <span
                          className={`sidebar-chevron-wrap ${settingsOpen ? "is-open" : ""
                            }`}
                          aria-hidden="true"
                        >
                          <span className="material-symbols-outlined sidebar-chevron">
                            expand_more
                          </span>
                        </span>
                      </button>

                      {settingsOpen && (
                        <div className="sidebar-subnav-drawer" id="settings-subnav">
                          <div className="sidebar-subnav">
                            {navGroups.map(renderGroup)}
                            {allowDepartments && (
                              <NavLink
                                to="/departments"
                                className={({ isActive }) =>
                                  `sidebar-link sidebar-sublink is-violet ${isActive ? "active" : ""
                                  }`
                                }
                              >
                                <span className="sidebar-subicon" aria-hidden="true">
                                  <span className="material-symbols-outlined">
                                    apartment
                                  </span>
                                </span>
                                <span>Departments</span>
                              </NavLink>
                            )}
                            {allowRoles && (
                              <NavLink
                                to="/roles"
                                className={({ isActive }) =>
                                  `sidebar-link sidebar-sublink is-rose ${isActive ? "active" : ""
                                  }`
                                }
                              >
                                <span className="sidebar-subicon" aria-hidden="true">
                                  <span className="material-symbols-outlined">
                                    badge
                                  </span>
                                </span>
                                <span>Roles</span>
                              </NavLink>
                            )}
                            {allowWorkstreams && (
                              <NavLink
                                to="/workstreams"
                                className={({ isActive }) =>
                                  `sidebar-link sidebar-sublink is-teal ${isActive ? "active" : ""
                                  }`
                                }
                              >
                                <span className="sidebar-subicon" aria-hidden="true">
                                  <span className="material-symbols-outlined">
                                    account_tree
                                  </span>
                                </span>
                                <span>Workstreams</span>
                              </NavLink>
                            )}
                            {allowResetPassword && (
                              <NavLink
                                to="/reset-password"
                                className={({ isActive }) =>
                                  `sidebar-link sidebar-sublink is-sky ${isActive ? "active" : ""
                                  }`
                                }
                              >
                                <span className="sidebar-subicon" aria-hidden="true">
                                  <span className="material-symbols-outlined">
                                    lock_reset
                                  </span>
                                </span>
                                <span>Reset Password</span>
                              </NavLink>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

            </nav>
          </div>


        </aside>

        <div className="dashboard-main">
          <div className="dashboard-content">{children}</div>
          <AppFooter />
        </div>
      </div>

      {mustChangePassword && (
        <ForcePasswordModal
          email={accountEmail}
          onUpdated={() => setMustChangePassword(false)}
        />
      )}
    </div>
  );
}
