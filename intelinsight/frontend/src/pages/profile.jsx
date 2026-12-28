import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth } from "../authApi.js";
import { canAddUsers, isDashboardOnlyAccount } from "../directory-permissions.js";
import {
  BRANCH_MAPPING_FIELDS,
  BRANCH_MAPPING_GROUPS,
} from "../branch-mapping.js";
import AssignedBranchesTable from "./assigned-branches-table.jsx";
import { AppFooter, AuthHeader } from "./auth-chrome.jsx";
import "./register.css";
import "./profile.css";

const accountTypes = {
  department: "Department",
  admin: "Admin",
  super_admin: "Super Admin",
  manager: "Manager",
  branch: "Branch",
};

function getInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function displayOrDash(value) {
  return value !== undefined && value !== null && String(value).trim() !== ""
    ? value
    : "—";
}

function ProfileInfoRow({ icon, label, value, tone = "blue" }) {
  return (
    <div className="profile-info-row">
      <span className={`profile-info-icon is-${tone}`} aria-hidden="true">
        <span className="material-symbols-outlined">{icon}</span>
      </span>
      <div className="profile-info-content">
        <dt>{label}</dt>
        <dd>{displayOrDash(value)}</dd>
      </div>
    </div>
  );
}

function ProfileHighlightTile({ icon, label, value, tone = "blue" }) {
  return (
    <div className={`profile-highlight-tile is-${tone}`}>
      <span className="profile-highlight-icon" aria-hidden="true">
        <span className="material-symbols-outlined">{icon}</span>
      </span>
      <div className="profile-highlight-meta">
        <span className="profile-highlight-label">{label}</span>
        <strong className="profile-highlight-value">
          {displayOrDash(value)}
        </strong>
      </div>
    </div>
  );
}

export default function Profile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getAuth("profile")
      .then((data) => {
        if (!active) return;
        if (isDashboardOnlyAccount(data)) {
          navigate("/dashboard", { replace: true });
          return;
        }
        setProfile(data);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        if (requestError.status === 403) {
          navigate("/dashboard", { replace: true });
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

  const isBranch = profile?.profileType === "branch";
  const accountTypeLabel =
    accountTypes[profile?.userType] || profile?.userType || "User";
  const departmentLabel = ["department", "super_admin"].includes(
    profile?.userType,
  )
    ? profile?.department || "No department"
    : "No department";

  const mappedRoleNames = new Set(
    BRANCH_MAPPING_FIELDS.flatMap((field) => [
      field.roleName.toLowerCase(),
      field.shortLabel.toLowerCase(),
    ]),
  );
  const userRoleNames = Array.isArray(profile?.roles)
    ? profile.roles.map((r) => (typeof r === "string" ? r : r.name))
    : profile?.role
      ? [profile.role]
      : [];
  const showAssignedBranches =
    !isBranch &&
    profile &&
    (userRoleNames.some((name) =>
      mappedRoleNames.has(String(name).trim().toLowerCase()),
    ) ||
      (profile.assignedBranches || []).length > 0);

  return (
    <div className="registration-page-shell">
      <AuthHeader showAccountMenu />
      <main className="registration-page profile-page">
        <div className="profile-layout">
          <div className="profile-topbar">
            <Link to="/dashboard" className="profile-back-link">
              <span className="material-symbols-outlined" aria-hidden="true">
                arrow_back
              </span>
              <span>Back to Dashboard</span>
            </Link>
            <span className="profile-topbar-tag">
              <span className="material-symbols-outlined" aria-hidden="true">
                verified_user
              </span>
              <span>View Only</span>
            </span>
          </div>

          {loading && (
            <section className="profile-state-card" role="status">
              <span className="profile-loader-dot" aria-hidden="true" />
              <span>Loading your profile details...</span>
            </section>
          )}

          {!loading && error && (
            <section className="profile-state-card is-error" role="alert">
              <span className="material-symbols-outlined" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </section>
          )}

          {!loading && profile && (
            <>
              {/* Hero Spotlight Card */}
              <section className="profile-hero-card">
                <div className="profile-hero-cover" aria-hidden="true">
                  <div className="profile-cover-orb is-one" />
                  <div className="profile-cover-orb is-two" />
                  <div className="profile-cover-grid" />
                </div>

                <div className="profile-hero-body">
                  <div className="profile-hero-identity">
                    <div className="profile-avatar-wrap" aria-hidden="true">
                      <div className="profile-avatar">
                        {getInitials(profile.name)}
                      </div>
                      <span className="profile-avatar-status" />
                    </div>
                    <div className="profile-hero-text">
                      <h1>{profile.name || "Unnamed account"}</h1>
                      <p className="profile-hero-email">{profile.email}</p>
                      <div className="profile-hero-badges">
                        <span className="profile-pill is-primary">
                          {accountTypeLabel}
                        </span>
                        {!isBranch && (
                          <span className="profile-pill is-violet">
                            {departmentLabel}
                          </span>
                        )}
                        <span className="profile-pill is-active">
                          <span className="profile-pill-dot" aria-hidden="true" />
                          Active
                        </span>
                      </div>
                    </div>
                  </div>

                  {canAddUsers(profile) && (
                    <div className="profile-hero-actions">
                      <Link
                        to="/register/user"
                        className="profile-add-user"
                        aria-label="Add new user"
                        title="Add new user"
                      >
                        <span
                          className="material-symbols-outlined"
                          aria-hidden="true"
                        >
                          person_add
                        </span>
                      </Link>
                    </div>
                  )}
                </div>

                <div className="profile-readonly-banner">
                  <span
                    className="material-symbols-outlined"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <span>
                    Profiles are read-only for the account holder. Another
                    active user in the IT Software Department must submit any
                    edit, and a third active user in the IT Software Department
                    must approve it.
                  </span>
                </div>
              </section>

              {/* Pending Edit Alert Banner */}
              {profile.pendingEdit && (
                <section className="profile-pending-edit">
                  <div className="profile-pending-header">
                    <span
                      className="material-symbols-outlined"
                      aria-hidden="true"
                    >
                      pending_actions
                    </span>
                    <div>
                      <h2>Changes awaiting approval</h2>
                      <p>
                        Submitted by{" "}
                        {profile.pendingEdit.createdBy || "Not recorded"}
                      </p>
                    </div>
                  </div>
                  <dl>
                    {Object.entries(profile.pendingEdit.displayChanges).map(
                      ([field, value]) => (
                        <div key={field}>
                          <dt>{field}</dt>
                          <dd>{value}</dd>
                        </div>
                      ),
                    )}
                  </dl>
                  <p className="profile-approval-note">
                    A third active user in the IT Software Department must
                    approve these changes.
                  </p>
                </section>
              )}

              {/* Quick-Glance Highlights Strip */}
              <div className="profile-highlights-grid">
                <ProfileHighlightTile
                  icon="badge"
                  label="Account Type"
                  value={accountTypeLabel}
                  tone="blue"
                />
                {isBranch ? (
                  <>
                    <ProfileHighlightTile
                      icon="qr_code"
                      label="Branch Code"
                      value={profile.branchCode}
                      tone="teal"
                    />
                    <ProfileHighlightTile
                      icon="work"
                      label="Role"
                      value={profile.role}
                      tone="violet"
                    />
                    <ProfileHighlightTile
                      icon="call"
                      label="Phone"
                      value={profile.phone}
                      tone="amber"
                    />
                  </>
                ) : (
                  <>
                    <ProfileHighlightTile
                      icon="id_card"
                      label="Employee Code"
                      value={profile.employeeCode}
                      tone="teal"
                    />
                    <ProfileHighlightTile
                      icon="corporate_fare"
                      label="Office Code"
                      value={profile.officeCode}
                      tone="violet"
                    />
                    <ProfileHighlightTile
                      icon="account_tree"
                      label="Branch Access"
                      value={profile.branchAccess}
                      tone="amber"
                    />
                  </>
                )}
              </div>

              {/* Two-Column Bento Details Grid */}
              <div className="profile-bento-grid">
                <section className="profile-bento-card is-left">
                  <div className="profile-bento-head">
                    <span
                      className="profile-bento-icon is-blue"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined">
                        contact_mail
                      </span>
                    </span>
                    <div>
                      <h2>Contact Information</h2>
                      <p>Primary communication and location details</p>
                    </div>
                  </div>
                  <dl className="profile-info-list">
                    <ProfileInfoRow
                      icon="person"
                      label={isBranch ? "Branch Name" : "Full Name"}
                      value={profile.name}
                      tone="blue"
                    />
                    <ProfileInfoRow
                      icon="mail"
                      label="Email ID"
                      value={profile.email}
                      tone="violet"
                    />
                    <ProfileInfoRow
                      icon="call"
                      label="Phone Number"
                      value={profile.phone}
                      tone="teal"
                    />
                    <ProfileInfoRow
                      icon="location_on"
                      label="Address"
                      value={profile.address}
                      tone="amber"
                    />
                  </dl>
                </section>

                <section className="profile-bento-card is-right">
                  <div className="profile-bento-head">
                    <span
                      className="profile-bento-icon is-violet"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined">
                        apartment
                      </span>
                    </span>
                    <div>
                      <h2>
                        {isBranch ? "Branch Details" : "Organization Details"}
                      </h2>
                      <p>Role, department, and directory identifiers</p>
                    </div>
                  </div>
                  <dl className="profile-info-list">
                    <ProfileInfoRow
                      icon="work"
                      label="Role"
                      value={profile.role}
                      tone="violet"
                    />
                    {isBranch ? (
                      <ProfileInfoRow
                        icon="qr_code"
                        label="Branch Code"
                        value={profile.branchCode}
                        tone="blue"
                      />
                    ) : (
                      <>
                        <ProfileInfoRow
                          icon="groups"
                          label="Department"
                          value={departmentLabel}
                          tone="blue"
                        />
                        <ProfileInfoRow
                          icon="corporate_fare"
                          label="Office Code"
                          value={profile.officeCode}
                          tone="teal"
                        />
                        <ProfileInfoRow
                          icon="id_card"
                          label="Employee Code"
                          value={profile.employeeCode}
                          tone="amber"
                        />
                        <ProfileInfoRow
                          icon="account_tree"
                          label="Branch Access"
                          value={profile.branchAccess}
                          tone="blue"
                        />
                      </>
                    )}
                  </dl>
                </section>
              </div>

              {/* Branch Mapping Cards (for Branch Accounts) */}
              {isBranch &&
                BRANCH_MAPPING_GROUPS.map((group) => (
                  <section
                    className="profile-bento-card is-wide"
                    key={group.key}
                  >
                    <div className="profile-bento-head">
                      <span
                        className="profile-bento-icon is-teal"
                        aria-hidden="true"
                      >
                        <span className="material-symbols-outlined">hub</span>
                      </span>
                      <div>
                        <h2>{group.title} Mapping</h2>
                        <p>Assigned {group.title.toLowerCase()} hierarchy</p>
                      </div>
                    </div>
                    <dl className="profile-mapping-grid">
                      {group.fields.map((field) => (
                        <div className="profile-mapping-item" key={field.key}>
                          <dt>{field.label}</dt>
                          <dd>{profile[field.key] || field.emptyLabel}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}

              {/* Assigned Branches Table */}
              {showAssignedBranches && (
                <section className="profile-bento-card is-wide">
                  <AssignedBranchesTable
                    branches={profile.assignedBranches || []}
                    title="My Assigned Branches"
                    emptyText="No branches are currently assigned to your profile."
                  />
                </section>
              )}
            </>
          )}
        </div>
      </main>
      <AppFooter />
    </div>
  );
}
