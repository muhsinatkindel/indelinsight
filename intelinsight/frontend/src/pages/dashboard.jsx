import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth } from "../authApi.js";
import { BRANCH_MAPPING_FIELDS } from "../branch-mapping.js";
import { canManageDirectory } from "../directory-permissions.js";
import AssignedBranchesTable from "./assigned-branches-table.jsx";
import AppShell from "./app-shell.jsx";
import "./dashboard.css";
import "./dashboard-home.css";

const initialSummary = {
  activeUsers: 0,
  pendingUsers: 0,
  activeBranches: 0,
  pendingBranches: 0,
  departments: 0,
  roles: 0,
};

const overviewCards = [
  {
    key: "activeUsers",
    label: "Active users",
    icon: "group",
    route: "/users/active",
    tone: "blue",
  },
  {
    key: "pendingUsers",
    label: "Pending users",
    icon: "person_alert",
    route: "/users/pending",
    tone: "amber",
  },
  {
    key: "activeBranches",
    label: "Active branches",
    icon: "domain",
    route: "/branches/active",
    tone: "green",
  },
  {
    key: "pendingBranches",
    label: "Pending branches",
    icon: "pending_actions",
    route: "/branches/pending",
    tone: "red",
  },
];

const MAPPED_ROLE_NAMES = new Set(
  BRANCH_MAPPING_FIELDS.flatMap((field) => [
    field.roleName.toLowerCase(),
    field.shortLabel.toLowerCase(),
  ]),
);

export default function Dashboard() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(initialSummary);
  const [assignedBranches, setAssignedBranches] = useState([]);
  const [showAssignedBranches, setShowAssignedBranches] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getAuth("access")
      .then((profile) => {
        if (!active) return null;
        if (!canManageDirectory(profile)) {
          return null;
        }
        const roleNames = Array.isArray(profile.roles)
          ? profile.roles
          : profile.role
            ? [profile.role]
            : [];
        const isMappedRole = roleNames.some((name) =>
          MAPPED_ROLE_NAMES.has(String(name).trim().toLowerCase()),
        );
        return Promise.all([
          getAuth("users"),
          getAuth("branches"),
          getAuth("departments"),
          getAuth("roles"),
          getAuth("profile").catch(() => null),
        ]).then((results) => ({ results, isMappedRole }));
      })
      .then((payload) => {
        if (!active || !payload) return;
        const { results, isMappedRole } = payload;
        const [users, branches, departments, roles, userProfile] = results;

        const isApprovedAccount = (item) => item.isApproved ?? item.isActive;
        const isActiveStatus = (item) => (item.status || "active") === "active";

        setSummary({
          activeUsers: users.items.filter((item) => item.isActive).length,
          pendingUsers: users.items.filter(
            (item) => !isApprovedAccount(item) && isActiveStatus(item),
          ).length,
          activeBranches: branches.items.filter((item) => item.isActive).length,
          pendingBranches: branches.items.filter(
            (item) => !isApprovedAccount(item) && isActiveStatus(item),
          ).length,
          departments: departments.items.filter((item) => item.status === "active").length,
          roles: roles.items.filter((item) => item.status === "active").length,
        });

        const branchesForUser = userProfile?.assignedBranches || [];
        setAssignedBranches(branchesForUser);
        setShowAssignedBranches(isMappedRole || branchesForUser.length > 0);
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
  }, []);

  return (
    <AppShell>
      <main className="dashboard-home">
        <header className="dashboard-home-heading">
          <div>
            <p className="dashboard-eyebrow">INDEL INSIGHT</p>
            <h1>Dashboard</h1>
            <p className="dashboard-home-intro">
              Organization overview and account approval status.
            </p>
          </div>
          </header>
          {!loading && !error && showAssignedBranches && (
            <AssignedBranchesTable
              branches={assignedBranches}
              title="My Assigned Branches"
              emptyText="No branches are currently assigned to your profile."
            />
          )}
          {/* {canManage && (
            <div className="dashboard-primary-actions">
              <Link to="/register/user" className="dashboard-primary-link">
                <span className="material-symbols-outlined" aria-hidden="true">
                  person_add
                </span>
                Add user
              </Link>
              <Link to="/register/branch" className="dashboard-secondary-link">
                <span className="material-symbols-outlined" aria-hidden="true">
                  add_business
                </span>
                Add branch
              </Link>
            </div>
          )}
        </header>

        {error && (
          <div className="dashboard-load-error" role="alert">
            Unable to load the dashboard: {error}
          </div>
        )}

        <section className="dashboard-overview" aria-label="Organization totals">
          {overviewCards.map((card) => (
            <Link
              to={card.route}
              className={`dashboard-stat-card tone-${card.tone}`}
              key={card.key}
              aria-label={`${loading || error ? "Unavailable" : summary[card.key]} ${card.label}, open list`}
            >
              <div className="dashboard-stat-top">
                <span>{card.label}</span>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {card.icon}
                </span>
              </div>
              <strong>{loading || error ? "—" : summary[card.key]}</strong>
              <span className="dashboard-stat-link">
                View list
                <span className="material-symbols-outlined" aria-hidden="true">
                  arrow_forward
                </span>
              </span>
            </Link>
          ))}
        </section>

        <section className="dashboard-lower-grid">
          <article className="dashboard-panel dashboard-approval-panel">
            <div className="dashboard-panel-heading">
              <div>
                <p className="dashboard-eyebrow">REVIEW REQUIRED</p>
                <h2>Pending approvals</h2>
              </div>
              <span
                className="material-symbols-outlined dashboard-panel-icon"
                aria-hidden="true"
              >
                fact_check
              </span>
            </div>
            <p className="dashboard-panel-description">
              Review new accounts and branch registrations awaiting approval.
            </p>
            <div className="dashboard-approval-links">
              <Link to="/users/pending">
                <span>Pending users</span>
                <strong>{loading || error ? "—" : summary.pendingUsers}</strong>
              </Link>
              <Link to="/branches/pending">
                <span>Pending branches</span>
                <strong>{loading || error ? "—" : summary.pendingBranches}</strong>
              </Link>
            </div>
          </article>

          <article className="dashboard-panel dashboard-catalog-panel">
            <div className="dashboard-panel-heading">
              <div>
                <p className="dashboard-eyebrow">ORGANIZATION</p>
                <h2>Registration data</h2>
              </div>
              <span
                className="material-symbols-outlined dashboard-panel-icon"
                aria-hidden="true"
              >
                account_tree
              </span>
            </div>
            <p className="dashboard-panel-description">
              Approved roles and departments available for account registration.
            </p>
            <div className="dashboard-catalog-counts">
              <Link to="/departments">
                <span className="material-symbols-outlined" aria-hidden="true">
                  apartment
                </span>
                <span>Departments</span>
                <strong>{loading || error ? "—" : summary.departments}</strong>
              </Link>
              <Link to="/roles">
                <span className="material-symbols-outlined" aria-hidden="true">
                  badge
                </span>
                <span>Roles</span>
                <strong>{loading || error ? "—" : summary.roles}</strong>
              </Link>
            </div>
          </article>
        </section> */}
      </main>
    </AppShell>
  );
}
