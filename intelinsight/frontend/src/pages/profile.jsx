import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth, postAuth } from "../authApi.js";
import {
  canApprovePendingEdit,
  canManageDirectory,
} from "../directory-permissions.js";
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
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [approvingEdit, setApprovingEdit] = useState(false);

  useEffect(() => {
    let active = true;

    getAuth("profile")
      .then((data) => {
        if (active) {
          setProfile(data);
          setForm(data);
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
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    try {
      const result = await postAuth("profile", form);
      setNotice(result.message);
      if (result.pendingEdit) {
        setProfile((current) => ({
          ...current,
          pendingEdit: result.pendingEdit,
        }));
      }
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSaving(false);
    }
  };

  const approvePendingEdit = async () => {
    setError("");
    setNotice("");
    setApprovingEdit(true);

    try {
      const result = await postAuth(
        `pending-edits/${profile.pendingEdit.id}/approve`,
        {},
      );
      setNotice(result.message);
      const updatedProfile = await getAuth("profile");
      setProfile(updatedProfile);
      setForm(updatedProfile);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setApprovingEdit(false);
    }
  };

  const isBranch = profile?.profileType === "branch";

  return (
    <div className="registration-page-shell">
      <AuthHeader showAccountMenu />
      <main className="registration-page profile-page">
        <section className="registration-card profile-card">
          <div className="profile-heading">
            <div>
              <h1>View/edit profile</h1>
              <p>Review and update your account details.</p>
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
          {notice && <p className="registration-notice is-success" role="status">{notice}</p>}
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
              {canApprovePendingEdit(profile, profile.pendingEdit) ? (
                <button
                  type="button"
                  className="registration-submit"
                  onClick={approvePendingEdit}
                  disabled={approvingEdit}
                >
                  {approvingEdit ? "Approving..." : "Approve changes"}
                </button>
              ) : (
                <p className="directory-approval-note">
                  Another active user must approve these changes.
                </p>
              )}
            </section>
          )}

          {!loading && form && (
            <form onSubmit={handleSubmit} className="registration-form">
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
                  value={form.name}
                  onChange={handleChange}
                  maxLength={150}
                  required
                />
              </label>

              <label>
                Role
                <input
                  name="role"
                  value={form.role}
                  onChange={handleChange}
                  maxLength={100}
                  required
                  readOnly={!isBranch}
                />
              </label>

              <label>
                Email ID
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  maxLength={254}
                  required
                />
              </label>

              <label>
                Phone Number
                <input
                  type="tel"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  maxLength={15}
                  required
                />
              </label>

              {isBranch ? (
                <label>
                  Branch Code
                  <input
                    name="branchCode"
                    value={form.branchCode}
                    onChange={handleChange}
                    maxLength={50}
                    required
                  />
                </label>
              ) : (
                <>
                  {["department", "super_admin"].includes(profile.userType) ? (
                    <label>
                      Department
                      <input value={form.department} readOnly />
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
                      value={form.officeCode}
                      onChange={handleChange}
                      maxLength={50}
                      required
                    />
                  </label>

                  <label>
                    Employee Code
                    <input
                      name="employeeCode"
                      value={form.employeeCode}
                      onChange={handleChange}
                      maxLength={50}
                      required
                    />
                  </label>

                  <label>
                    Branch Access
                    <select
                      name="branchAccess"
                      value={form.branchAccess}
                      onChange={handleChange}
                    >
                      <option>No branch access</option>
                      <option>All branches</option>
                      <option>Assigned branches</option>
                    </select>
                  </label>
                </>
              )}

              <label className="profile-address">
                Address
                <textarea
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  required
                />
              </label>

              <button
                type="submit"
                className="registration-submit"
                disabled={saving || Boolean(profile.pendingEdit)}
              >
                {saving
                  ? "Submitting..."
                  : profile.pendingEdit
                    ? "Waiting for approval"
                    : "Submit changes for approval"}
              </button>
            </form>
          )}

        </section>
      </main>
      <AppFooter />
    </div>
  );
}
