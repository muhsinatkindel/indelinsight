import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAuth, patchAuth, postAuth } from "../authApi.js";
import {
  BRANCH_MAPPING_FIELDS,
  BRANCH_MAPPING_GROUPS,
  EMPTY_BRANCH_MAPPING_OPTIONS,
  INITIAL_BRANCH_MAPPING_FORM,
} from "../branch-mapping.js";
import {
  canApproveAccount,
  canApprovePendingEdit,
  canEditBranch,
  canManageDirectory,
  isItSoftwareDepartment,
} from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./register.css";
import "./directory-management.css";

const initialForm = {
  name: "",
  email: "",
  role: "",
  branchCode: "",
  phone: "",
  state: "",
  address: "",
  ...INITIAL_BRANCH_MAPPING_FORM,
};

export default function BranchDetails() {
  const { branchId } = useParams();
  const navigate = useNavigate();
  const [branch, setBranch] = useState(null);
  const [profile, setProfile] = useState(null);
  const [mappingOptions, setMappingOptions] = useState(
    EMPTY_BRANCH_MAPPING_OPTIONS,
  );
  const [states, setStates] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [activeTab, setActiveTab] = useState("basic");
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvingEdit, setApprovingEdit] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const editFormRef = useRef(null);

  const isApprovedAccount = (item) => item?.isApproved ?? item?.isActive;
  const getAccountStatus = (item) => item?.status || "active";
  const formatAuditTimestamp = (value) =>
    value ? new Date(value).toLocaleString() : "Not recorded";

  const refreshBranch = async () => {
    const result = await getAuth(`branches/${branchId}`);
    setBranch(result.item);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setEditing(false);
    setActiveTab("basic");

    Promise.all([
      getAuth(`branches/${branchId}`),
      getAuth("access"),
      getAuth("registration-options"),
    ])
      .then(([branchRes, accessRes, optionsRes]) => {
        if (!active) return;
        setBranch(branchRes.item);
        setProfile(accessRes);
        setCanManage(canManageDirectory(accessRes));
        setStates(optionsRes?.states || []);
        setMappingOptions({
          ...EMPTY_BRANCH_MAPPING_OPTIONS,
          ...(optionsRes?.branchMappingOptions || {}),
        });
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        setError(requestError.message || "Could not load branch details.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchId]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const startEditing = () => {
    if (!branch) return;
    const mappingValues = Object.fromEntries(
      BRANCH_MAPPING_FIELDS.map((field) => [
        field.key,
        String(branch[field.idKey] ?? ""),
      ]),
    );
    setForm({
      name: branch.name || "",
      email: branch.email || "",
      role: branch.role || "",
      branchCode: branch.branchCode || "",
      phone: branch.phone || "",
      state: String(branch.stateId ?? ""),
      address: branch.address || "",
      ...mappingValues,
    });
    setEditing(true);
    setError("");
    setNotice("");
    window.requestAnimationFrame(() => {
      editFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const cancelEditing = () => {
    setEditing(false);
    setForm(initialForm);
    setError("");
  };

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
      const result = await patchAuth(`branches/${branch.id}`, form);
      setBranch((current) => {
        if (result.item) return result.item;
        return {
          ...current,
          pendingEdit: result.pendingEdit ?? current.pendingEdit,
        };
      });
      setNotice(result.message);
      cancelEditing();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const approveBranch = async () => {
    setError("");
    setNotice("");
    setApproving(true);
    try {
      const result = await postAuth(`branches/${branch.id}/approve`, {});
      setNotice(result.message);
      await refreshBranch();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setApproving(false);
    }
  };

  const approvePendingEdit = async () => {
    if (!branch?.pendingEdit) return;
    setError("");
    setNotice("");
    setApprovingEdit(true);
    try {
      const result = await postAuth(
        `pending-edits/${branch.pendingEdit.id}/approve`,
        {},
      );
      setNotice(result.message);
      await refreshBranch();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setApprovingEdit(false);
    }
  };

  const toggleStatus = async () => {
    const nextStatus =
      getAccountStatus(branch) === "inactive" ? "active" : "inactive";
    setError("");
    setNotice("");
    setUpdatingStatus(true);
    try {
      const result = await patchAuth(`branches/${branch.id}/status`, {
        status: nextStatus,
      });
      setBranch((current) => ({
        ...current,
        status: result.status ?? nextStatus,
        isActive: result.isActive ?? nextStatus === "active",
        isApproved: result.isApproved ?? isApprovedAccount(current),
      }));
      if (nextStatus === "inactive") cancelEditing();
      setNotice(result.message);
    } catch (requestError) {
      if (requestError.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setError(requestError.message);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const isApproved = isApprovedAccount(branch);
  const isInactive = getAccountStatus(branch) === "inactive";
  const isPending = branch && (!isApproved || Boolean(branch.pendingEdit));
  const showEdit = branch && canEditBranch(profile, branch);
  const showApproveAccount =
    branch && !isApproved && canApproveAccount(profile, branch);
  const showApproveEdit =
    branch &&
    Boolean(branch.pendingEdit) &&
    !isInactive &&
    canApprovePendingEdit(profile, branch.pendingEdit, branch);
  const showStatusToggle =
    branch &&
    isItSoftwareDepartment(profile) &&
    isApproved &&
    branch.id !== profile?.id &&
    !branch.pendingEdit;

  const badgeClass = isInactive
    ? "is-inactive"
    : isPending
      ? "is-pending"
      : "is-approved";
  const badgeText = isInactive
    ? "Inactive"
    : !isApproved
      ? "Pending"
      : branch?.pendingEdit
        ? "Edit pending"
        : "Approved";

  return (
    <AppShell>
      <main className="registration-page directory-page directory-branch-page">
        <section className="registration-card directory-card branch-detail-page-card">
          <div className="branch-detail-topbar">
            <Link to="/branches" className="branch-detail-back-link">
              <span className="material-symbols-outlined" aria-hidden="true">
                arrow_back
              </span>
              <span>Back to Branch List</span>
            </Link>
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

          {loading ? (
            <p role="status">Loading branch details...</p>
          ) : branch ? (
            <>
              <header className="directory-heading branch-detail-header">
                <div>
                  <div className="branch-detail-title-row">
                    <h1>{branch.name}</h1>
                    <span className={`directory-status-badge ${badgeClass}`}>
                      <span
                        className="directory-status-dot"
                        aria-hidden="true"
                      />
                      <span>{badgeText}</span>
                    </span>
                  </div>
                  <p className="registration-intro">
                    Branch Code: {branch.branchCode || "Not provided"} · ID:{" "}
                    {branch.id}
                  </p>
                </div>

                <div className="directory-item-actions">
                  {showEdit && !editing && (
                    <button
                      type="button"
                      className="directory-edit-button"
                      onClick={startEditing}
                    >
                      Edit
                    </button>
                  )}
                  {showApproveAccount && (
                    <button
                      type="button"
                      className="directory-approve-button"
                      onClick={approveBranch}
                      disabled={approving}
                    >
                      {approving ? "Approving..." : "Approve"}
                    </button>
                  )}
                  {showApproveEdit && (
                    <button
                      type="button"
                      className="directory-approve-button"
                      onClick={approvePendingEdit}
                      disabled={approvingEdit}
                    >
                      {approvingEdit ? "Approving..." : "Approve changes"}
                    </button>
                  )}
                  {showStatusToggle && (
                    <button
                      type="button"
                      className={`directory-status-toggle ${isInactive ? "is-active-action" : "is-restrict-action"}`}
                      onClick={toggleStatus}
                      disabled={updatingStatus}
                    >
                      {updatingStatus
                        ? "Updating..."
                        : isInactive
                          ? "Active"
                          : "Restrict"}
                    </button>
                  )}
                </div>
              </header>

              {editing && canManage && (
                <form
                  ref={editFormRef}
                  className="registration-form directory-edit-form"
                  onSubmit={handleSubmit}
                >
                  <div className="form-section-title">Edit Branch</div>
                  <label>
                    Name
                    <input
                      name="name"
                      value={form.name}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label>
                    Email
                    <input
                      type="email"
                      name="email"
                      value={form.email}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label>
                    Role
                    <input
                      name="role"
                      value={form.role}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label>
                    Branch Code
                    <input
                      name="branchCode"
                      value={form.branchCode}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label className="directory-address">
                    Address
                    <textarea
                      name="address"
                      value={form.address}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label>
                    Phone
                    <input
                      name="phone"
                      value={form.phone}
                      onChange={handleChange}
                      required
                    />
                  </label>
                  <label>
                    State
                    <SearchableSelect
                      name="state"
                      value={form.state}
                      onChange={handleChange}
                      placeholder="Select State"
                      searchPlaceholder="Search states..."
                      options={[
                        { value: "", label: "Select State" },
                        ...states.map((stateItem) => ({
                          value: String(stateItem.id),
                          label: stateItem.name,
                        })),
                      ]}
                    />
                  </label>

                  {BRANCH_MAPPING_GROUPS.map((group) => (
                    <React.Fragment key={group.key}>
                      <div className="form-section-title">
                        {group.title} Mapping
                      </div>
                      {group.fields.map((field) => {
                        const options = mappingOptions[field.key] || [];
                        const currentId = branch[field.idKey];
                        const currentName = branch[field.key];
                        const hasCurrentInOptions =
                          !currentId ||
                          options.some(
                            (person) =>
                              String(person.id) === String(currentId),
                          );
                        return (
                          <label key={field.key}>
                            {field.label}
                            <SearchableSelect
                              name={field.key}
                              value={form[field.key]}
                              onChange={handleChange}
                              placeholder={field.emptyLabel}
                              searchPlaceholder={`Search ${field.shortLabel}...`}
                              options={[
                                { value: "", label: field.emptyLabel },
                                ...(!hasCurrentInOptions
                                  ? [
                                      {
                                        value: String(currentId),
                                        label: `${currentName || `User #${currentId}`} (inactive)`,
                                      },
                                    ]
                                  : []),
                                ...options.map((person) => ({
                                  value: String(person.id),
                                  label: `${person.name}${
                                    person.employeeCode
                                      ? ` (${person.employeeCode})`
                                      : ""
                                  }`,
                                })),
                              ]}
                            />
                            {options.length === 0 && (
                              <span className="field-hint">
                                No active approved {field.roleName} users yet.
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </React.Fragment>
                  ))}

                  <div className="directory-form-actions">
                    <button
                      type="submit"
                      className="registration-submit"
                      disabled={saving}
                    >
                      {saving ? "Saving..." : "Save changes"}
                    </button>
                    <button
                      type="button"
                      className="directory-cancel-button"
                      onClick={cancelEditing}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div
                className="status-filter-tabs branch-detail-tabs"
                role="tablist"
                aria-label="Branch detail sections"
              >
                <button
                  type="button"
                  role="tab"
                  id="branch-tab-basic"
                  aria-selected={activeTab === "basic"}
                  aria-controls="branch-tabpanel-basic"
                  className={`status-filter-tab ${
                    activeTab === "basic" ? "is-active" : ""
                  }`}
                  onClick={() => setActiveTab("basic")}
                >
                  Basic Details
                </button>
                <button
                  type="button"
                  role="tab"
                  id="branch-tab-mapping"
                  aria-selected={activeTab === "mapping"}
                  aria-controls="branch-tabpanel-mapping"
                  className={`status-filter-tab ${
                    activeTab === "mapping" ? "is-active" : ""
                  }`}
                  onClick={() => setActiveTab("mapping")}
                >
                  Mapping Details
                </button>
              </div>

              {activeTab === "basic" ? (
                <section
                  className="branch-detail-section"
                  role="tabpanel"
                  id="branch-tabpanel-basic"
                  aria-labelledby="branch-tab-basic"
                >
                  <div className="branch-detail-table-wrap">
                    <table className="branch-detail-table">
                      <thead>
                        <tr>
                          <th scope="col">Field</th>
                          <th scope="col">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">Branch ID</th>
                          <td>{branch.id}</td>
                        </tr>
                        <tr>
                          <th scope="row">Branch Name</th>
                          <td>{branch.name}</td>
                        </tr>
                        <tr>
                          <th scope="row">Branch Code</th>
                          <td>{branch.branchCode || "Not provided"}</td>
                        </tr>
                        <tr>
                          <th scope="row">Email</th>
                          <td>{branch.email || "Not provided"}</td>
                        </tr>
                        <tr>
                          <th scope="row">Phone</th>
                          <td>{branch.phone || "Not provided"}</td>
                        </tr>
                        <tr>
                          <th scope="row">State</th>
                          <td>{branch.state || "Not provided"}</td>
                        </tr>
                        <tr>
                          <th scope="row">Address</th>
                          <td>{branch.address || "Not provided"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <section
                  className="branch-detail-section"
                  role="tabpanel"
                  id="branch-tabpanel-mapping"
                  aria-labelledby="branch-tab-mapping"
                >
                  <div className="branch-detail-table-wrap">
                    <table className="branch-detail-table branch-mapping-table">
                      <thead>
                        <tr>
                          <th scope="col">Group</th>
                          <th scope="col">Code</th>
                          <th scope="col">Role</th>
                          <th scope="col">Assigned Person</th>
                        </tr>
                      </thead>
                      <tbody>
                        {BRANCH_MAPPING_GROUPS.map((group) =>
                          group.fields.map((field, index) => (
                            <tr
                              key={field.key}
                              className={
                                index === 0 ? "branch-mapping-group-start" : ""
                              }
                            >
                              {index === 0 && (
                                <th
                                  scope="rowgroup"
                                  rowSpan={group.fields.length}
                                  className="branch-mapping-group-cell"
                                >
                                  {group.title}
                                </th>
                              )}
                              <td className="branch-mapping-code-cell">
                                {field.shortLabel}
                              </td>
                              <td>{field.roleName}</td>
                              <td
                                className={
                                  branch[field.key]
                                    ? ""
                                    : "branch-mapping-empty-cell"
                                }
                              >
                                {branch[field.key] || "Not assigned"}
                              </td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {branch.pendingEdit && (
                <section className="branch-detail-section">
                  <h2 className="branch-detail-section-title">
                    Pending Changes
                  </h2>
                  <div className="branch-detail-table-wrap">
                    <table className="branch-detail-table">
                      <thead>
                        <tr>
                          <th scope="col">Field</th>
                          <th scope="col">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">Created by</th>
                          <td>
                            {branch.pendingEdit.createdBy || "Not recorded"}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Created at</th>
                          <td>
                            {formatAuditTimestamp(branch.pendingEdit.createdAt)}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Approved by</th>
                          <td>
                            {branch.pendingEdit.approvedBy ||
                              "Pending approval"}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Approved at</th>
                          <td>
                            {branch.pendingEdit.approvedAt
                              ? formatAuditTimestamp(
                                  branch.pendingEdit.approvedAt,
                                )
                              : "Pending approval"}
                          </td>
                        </tr>
                        {Object.entries(branch.pendingEdit.displayChanges).map(
                          ([field, value]) => (
                            <tr key={field}>
                              <th scope="row">{field}</th>
                              <td>{value}</td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                  {!canApprovePendingEdit(
                    profile,
                    branch.pendingEdit,
                    branch,
                  ) && (
                    <p className="directory-approval-note">
                      Another active user in the IT Software Department must
                      approve these changes.
                    </p>
                  )}
                </section>
              )}

              {branch.latestEdit && (
                <section className="branch-detail-section">
                  <h2 className="branch-detail-section-title">
                    Last Approved Edit
                  </h2>
                  <div className="branch-detail-table-wrap">
                    <table className="branch-detail-table">
                      <thead>
                        <tr>
                          <th scope="col">Field</th>
                          <th scope="col">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">Created by</th>
                          <td>
                            {branch.latestEdit.createdBy || "Not recorded"}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Created at</th>
                          <td>
                            {formatAuditTimestamp(branch.latestEdit.createdAt)}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Approved by</th>
                          <td>
                            {branch.latestEdit.approvedBy || "Not recorded"}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">Approved at</th>
                          <td>
                            {formatAuditTimestamp(branch.latestEdit.approvedAt)}
                          </td>
                        </tr>
                        {Object.entries(branch.latestEdit.displayChanges).map(
                          ([field, value]) => (
                            <tr key={field}>
                              <th scope="row">{field}</th>
                              <td>{value}</td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          ) : null}
        </section>
      </main>
    </AppShell>
  );
}
