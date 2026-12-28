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
  const [openGroups, setOpenGroups] = useState({
    users: isUsersRoute,
    branches: isBranchesRoute,
  });

  useEffect(() => {
    if (isUsersRoute || isBranchesRoute) {
      setOpenGroups((current) => ({
        users: current.users || isUsersRoute,
        branches: current.branches || isBranchesRoute,
      }));
    }
  }, [isUsersRoute, isBranchesRoute]);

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

  const toggleGroup = (key) => {
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }));
  };

  const navGroups = [
    {
      key: "users",
      label: "Users",
      icon: "group",
      subnavId: "user-subnav",
      links: [
        ...(canManage
          ? [
            {
              to: "/register/user",
              label: "Add New User",
              icon: "person_add",
              end: true,
            },
          ]
          : []),
        {
          to: "/users",
          label: "Users List",
          icon: "format_list_bulleted",
        },
      ],
    },
    {
      key: "branches",
      label: "Branches",
      icon: "domain",
      subnavId: "branch-subnav",
      links: [
        ...(canManage
          ? [
            {
              to: "/register/branch",
              label: "Add New Branch",
              icon: "add_business",
              end: true,
            },
          ]
          : []),
        {
          to: "/branches",
          label: "Branch List",
          icon: "format_list_bulleted",
        },
      ],
    },
  ];

  const renderGroup = (group) => {
    const isOpen = openGroups[group.key];
    return (
      <div className="sidebar-nav-group" key={group.key}>
        <button
          type="button"
          className="sidebar-link sidebar-nav-toggle"
          aria-expanded={isOpen}
          aria-controls={group.subnavId}
          onClick={() => toggleGroup(group.key)}
        >
          <span className="sidebar-icon-wrap" aria-hidden="true">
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
          <div className="sidebar-subnav" id={group.subnavId}>
            {group.links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `sidebar-link sidebar-sublink ${isActive ? "active" : ""}`
                }
              >
                {item.icon ? (
                  <span
                    className="material-symbols-outlined"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                ) : (
                  <span
                    className={`sidebar-status-dot ${item.dotClass}`}
                    aria-hidden="true"
                  />
                )}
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
          <div className="sidebar-section">
            <span className="sidebar-label">Overview</span>
            <nav className="sidebar-nav">
              <NavLink
                to="/dashboard"
                end
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "active" : ""}`
                }
              >
                <span className="sidebar-icon-wrap" aria-hidden="true">
                  <span className="material-symbols-outlined">dashboard</span>
                </span>
                <span>Dashboard</span>
              </NavLink>
            </nav>
          </div>

          {canManage && (
            <div className="sidebar-section">
              <span className="sidebar-label">Directory</span>
              <nav className="sidebar-nav">
                {navGroups.map(renderGroup)}
                <NavLink
                  to="/departments"
                  className={({ isActive }) =>
                    `sidebar-link ${isActive ? "active" : ""}`
                  }
                >
                  <span className="sidebar-icon-wrap is-violet" aria-hidden="true">
                    <span className="material-symbols-outlined">apartment</span>
                  </span>
                  <span>Departments</span>
                </NavLink>
                <NavLink
                  to="/roles"
                  className={({ isActive }) =>
                    `sidebar-link ${isActive ? "active" : ""}`
                  }
                >
                  <span className="sidebar-icon-wrap is-rose" aria-hidden="true">
                    <span className="material-symbols-outlined">badge</span>
                  </span>
                  <span>Roles</span>
                </NavLink>
                <NavLink
                  to="/workstreams"
                  className={({ isActive }) =>
                    `sidebar-link ${isActive ? "active" : ""}`
                  }
                >
                  <span className="sidebar-icon-wrap is-teal" aria-hidden="true">
                    <span className="material-symbols-outlined">account_tree</span>
                  </span>
                  <span>Workstreams</span>
                </NavLink>
              </nav>
            </div>
          )}

        </aside>

        <div className="dashboard-main">
          <div className="dashboard-content">{children}</div>
          <AppFooter />
        </div>
      </div>
    </div>
  );
}
