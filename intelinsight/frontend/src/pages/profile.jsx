import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth } from "../authApi.js";
import { canManageDirectory } from "../directory-permissions.js";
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
        if (data.userType === "branch" && data.isSuperuser !== true) {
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
        <section className="registration-card profile-card">
          <div className="profile-heading">
            <div>
              <h1>View profile</h1>
              <p>Review your account details. Another authorized user must submit and approve any updates.</p>
            </div>
            {canManageDirectory(profile) && (
              <Link
                to="/register/user"
                className="profile-add-user"
                aria-label="Add new user"
                title="Add new user"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  person_add
                </span>
              </Link>
            )}
          </div>

          {loading && <p role="status">Loading profile...</p>}
          {!loading && error && <p className="profile-error" role="alert">{error}</p>}
          {profile?.pendingEdit && (
            <section className="profile-pending-edit">
              <h2>Changes awaiting approval</h2>
              <p>Submitted by {profile.pendingEdit.createdBy || "Not recorded"}</p>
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
              <p className="directory-approval-note">
                Another active user in the IT Software Department must approve these changes.
              </p>
            </section>
          )}

          {!loading && profile && (
            <form className="registration-form">
              <label>
                Account Type
                <input
                  value={accountTypes[profile.userType] || profile.userType}
                  readOnly
                />
              </label>

              <label>
                {isBranch ? "Branch Name" : "Name"}
                <input
                  name="name"
                  value={profile.name}
                  readOnly
                />
              </label>

              <label>
                Role
                <input
                  name="role"
                  value={profile.role}
                  readOnly
                />
              </label>

              <label>
                Email ID
                <input
                  type="email"
                  name="email"
                  value={profile.email}
                  readOnly
                />
              </label>

              <label>
                Phone Number
                <input
                  type="tel"
                  name="phone"
                  value={profile.phone}
                  readOnly
                />
              </label>

              {isBranch ? (
                <label>
                  Branch Code
                  <input
                    name="branchCode"
                    value={profile.branchCode}
                    readOnly
                  />
                </label>
              ) : (
                <>
                  {["department", "super_admin"].includes(profile.userType) ? (
                    <label>
                      Department
                      <input value={profile.department} readOnly />
                    </label>
                  ) : (
                    <label>
                      Department
                      <input value="No department" readOnly />
                    </label>
                  )}

                  <label>
                    Office Code
                    <input
                      name="officeCode"
                      value={profile.officeCode}
                      readOnly
                    />
                  </label>

                  <label>
                    Employee Code
                    <input
                      name="employeeCode"
                      value={profile.employeeCode}
                      readOnly
                    />
                  </label>

                  <label>
                    Branch Access
                    <input
                      name="branchAccess"
                      value={profile.branchAccess}
                      readOnly
                    />
                  </label>
                </>
              )}

              <label className="profile-address">
                Address
                <textarea
                  name="address"
                  value={profile.address}
                  readOnly
                />
              </label>

              {isBranch &&
                BRANCH_MAPPING_GROUPS.map((group) => (
                  <React.Fragment key={group.key}>
                    <div className="form-section-title">
                      {group.title} Mapping
                    </div>
                    {group.fields.map((field) => (
                      <label key={field.key}>
                        {field.label}
                        <input
                          value={profile[field.key] || field.emptyLabel}
                          readOnly
                        />
                      </label>
                    ))}
                  </React.Fragment>
                ))}
            </form>
          )}

          {!loading && showAssignedBranches && (
            <AssignedBranchesTable
              branches={profile.assignedBranches || []}
              title="My Assigned Branches"
              emptyText="No branches are currently assigned to your profile."
            />
          )}

        </section>
      </main>
      <AppFooter />
    </div>
  );
}
