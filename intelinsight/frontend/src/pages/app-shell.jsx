import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { getAuth } from "../authApi.js";
import { canManageDirectory } from "../directory-permissions.js";
import { AppFooter, AuthHeader } from "./auth-chrome.jsx";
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

  const [canManage, setCanManage] = useState(false);
  const [usersOpen, setUsersOpen] = useState(isUsersRoute);
  const [branchesOpen, setBranchesOpen] = useState(isBranchesRoute);

  useEffect(() => {
    if (isUsersRoute) setUsersOpen(true);
  }, [isUsersRoute]);

  useEffect(() => {
    if (isBranchesRoute) setBranchesOpen(true);
  }, [isBranchesRoute]);

  useEffect(() => {
    let active = true;
    getAuth("access")
      .then((profile) => {
        if (active) setCanManage(canManageDirectory(profile));
      })
      .catch(() => {
        if (active) setCanManage(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="dashboard-page">
      <AuthHeader showAccountMenu />

      <div className="dashboard-shell">
        <aside className="dashboard-sidebar" aria-label="Sidebar Navigation">
          <div className="sidebar-section">
            <nav className="sidebar-nav">
              <NavLink
                to="/dashboard"
                end
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "active" : ""}`
                }
              >
                <span className="material-symbols-outlined">dashboard</span>
                <span>Dashboard</span>
              </NavLink>
            </nav>
          </div>

          <div className="sidebar-section">
            <nav className="sidebar-nav">
              <div className="sidebar-nav-group">
                <button
                  type="button"
                  className="sidebar-link sidebar-nav-toggle"
                  aria-expanded={usersOpen}
                  aria-controls="user-subnav"
                  onClick={() => setUsersOpen((open) => !open)}
                >
                  <span className="material-symbols-outlined">group</span>
                  <span>Users</span>
                  <span
                    className={`material-symbols-outlined sidebar-chevron ${
                      usersOpen ? "is-open" : ""
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                {usersOpen && (
                  <div className="sidebar-subnav" id="user-subnav">
                    {canManage && (
                      <NavLink
                        to="/register/user"
                        end
                        className={({ isActive }) =>
                          `sidebar-link sidebar-sublink sidebar-user-sublink ${
                            isActive ? "active" : ""
                          }`
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          person_add
                        </span>
                        <span>Add New User</span>
                      </NavLink>
                    )}
                    <NavLink
                      to="/users/active"
                      className={({ isActive }) =>
                        `sidebar-link sidebar-sublink sidebar-user-sublink ${
                          isActive ? "active" : ""
                        }`
                      }
                    >
                      <span
                        className="sidebar-status-dot is-active"
                        aria-hidden="true"
                      />
                      <span>Active Users</span>
                    </NavLink>
                    <NavLink
                      to="/users/pending"
                      className={({ isActive }) =>
                        `sidebar-link sidebar-sublink sidebar-user-sublink ${
                          isActive ? "active" : ""
                        }`
                      }
                    >
                      <span
                        className="sidebar-status-dot is-pending"
                        aria-hidden="true"
                      />
                      <span>Pending Users</span>
                    </NavLink>
                  </div>
                )}
              </div>
              <div className="sidebar-nav-group">
                <button
                  type="button"
                  className="sidebar-link sidebar-nav-toggle"
                  aria-expanded={branchesOpen}
                  aria-controls="branch-subnav"
                  onClick={() => setBranchesOpen((open) => !open)}
                >
                  <span className="material-symbols-outlined">domain</span>
                  <span>Branches</span>
                  <span
                    className={`material-symbols-outlined sidebar-chevron ${
                      branchesOpen ? "is-open" : ""
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                {branchesOpen && (
                  <div className="sidebar-subnav" id="branch-subnav">
                    {canManage && (
                      <NavLink
                        to="/register/branch"
                        end
                        className={({ isActive }) =>
                          `sidebar-link sidebar-sublink ${isActive ? "active" : ""}`
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          add_business
                        </span>
                        <span>Add New Branch</span>
                      </NavLink>
                    )}
                    <NavLink
                      to="/branches/active"
                      className={({ isActive }) =>
                        `sidebar-link sidebar-sublink ${isActive ? "active" : ""}`
                      }
                    >
                      <span
                        className="sidebar-status-dot is-active"
                        aria-hidden="true"
                      />
                      <span>Active Branches</span>
                    </NavLink>
                    <NavLink
                      to="/branches/pending"
                      className={({ isActive }) =>
                        `sidebar-link sidebar-sublink ${isActive ? "active" : ""}`
                      }
                    >
                      <span
                        className="sidebar-status-dot is-pending"
                        aria-hidden="true"
                      />
                      <span>Pending Branches</span>
                    </NavLink>
                  </div>
                )}
              </div>
              <NavLink
                to="/departments"
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "active" : ""}`
                }
              >
                <span className="material-symbols-outlined">apartment</span>
                <span>Departments</span>
              </NavLink>
              <NavLink
                to="/roles"
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "active" : ""}`
                }
              >
                <span className="material-symbols-outlined">badge</span>
                <span>Roles</span>
              </NavLink>
            </nav>
          </div>

        </aside>

        <div className="dashboard-content">{children}</div>
      </div>
      <AppFooter />
    </div>
  );
}
