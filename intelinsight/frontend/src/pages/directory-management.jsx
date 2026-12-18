import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth, patchAuth, postAuth } from "../authApi.js";
import {
  canApproveAccount,
  canApprovePendingEdit,
  canManageDirectory,
} from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import Pagination from "./pagination.jsx";
import "./register.css";
import "./directory-management.css";

const directoryConfig = {
  users: {
    title: "Users",
    singular: "User",
    endpoint: "users",
    addRoute: "/register/user",
    addLabel: "Add new user",
  },
  branches: {
    title: "Branches",
    singular: "Branch",
    endpoint: "branches",
    addRoute: "/register/branch",
    addLabel: "Add new branch",
  },
};

const initialForm = {
  name: "",
  email: "",
  role: "",
  department: "",
  officeCode: "",
  employeeCode: "",
  branchAccess: "No branch access",
  branchCode: "",
  phone: "",
  address: "",
};

const PAGE_SIZE = 10;

export default function DirectoryManagement({
  type,
  branchStatus = null,
  userStatus = null,
}) {
  const navigate = useNavigate();
  const config = directoryConfig[type];
  const isUsers = type === "users";
  const pageSize = PAGE_SIZE;
  const pageTitle = isUsers
    ? userStatus === "active"
      ? "Active Users"
      : userStatus === "pending"
        ? "Pending Users"
        : config.title
    : branchStatus === "active"
      ? "Active Branches"
      : branchStatus === "pending"
        ? "Pending Branches"
        : config.title;
  const [items, setItems] = useState([]);
  const [profile, setProfile] = useState(null);
  const [catalogOptions, setCatalogOptions] = useState({
    roles: [],
    departments: [],
  });
  const [canAdd, setCanAdd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingItem, setEditingItem] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [approvingEditId, setApprovingEditId] = useState(null);
  const editFormRef = useRef(null);
  const canEdit = canAdd;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const requests = [getAuth(config.endpoint), getAuth("access")];
    if (isUsers) requests.push(getAuth("registration-options"));

    Promise.all(requests)
      .then(([directory, profile, options]) => {
        if (active) {
          setItems(directory.items);
          setProfile(profile);
          setCanAdd(canManageDirectory(profile));
          if (options) setCatalogOptions(options);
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
  }, [config.endpoint, branchStatus, userStatus]);

  useEffect(() => {
    if (!notice) return undefined;

    const timeoutId = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  useEffect(() => {
    setCurrentPage(1);
    setExpandedId(null);
    setEditingItem(null);
    setForm(initialForm);
  }, [branchStatus, userStatus]);

  const startEditing = (item) => {
    setEditingItem(item);
    setForm({
      ...initialForm,
      ...item,
      role: isUsers ? String(item.roleId ?? "") : item.role,
      department: isUsers ? String(item.departmentId ?? "") : item.department,
    });
    setError("");
    setNotice("");
    window.requestAnimationFrame(() => {
      editFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const toggleExpanded = (item) => {
    setExpandedId((currentId) => (currentId === item.id ? null : item.id));
  };

  const cancelEditing = () => {
    setEditingItem(null);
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
      const result = await patchAuth(
        `${config.endpoint}/${editingItem.id}`,
        form,
      );
      setItems((current) =>
        current.map((item) =>
          item.id === editingItem.id
            ? { ...item, pendingEdit: result.pendingEdit ?? item.pendingEdit }
            : item
        )
      );
      setNotice(result.message);
      cancelEditing();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const approveAccount = async (item) => {
    setError("");
    setNotice("");
    setApprovingId(item.id);

    try {
      const result = await postAuth(
        `${config.endpoint}/${item.id}/approve`,
        {},
      );
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, isActive: true } : entry
        )
      );
      setCurrentPage(1);
      setExpandedId(null);
      setNotice(result.message);
      try {
        const directory = await getAuth(config.endpoint);
        setItems(directory.items);
      } catch (refreshError) {
        setError(
          `Account approved, but the list could not refresh: ${refreshError.message}`,
        );
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setApprovingId(null);
    }
  };

  const approvePendingEdit = async (item) => {
    const pendingEdit = item.pendingEdit;
    setError("");
    setNotice("");
    setApprovingEditId(pendingEdit.id);

    try {
      const result = await postAuth(
        `pending-edits/${pendingEdit.id}/approve`,
        {},
      );
      setNotice(result.message);
      try {
        const directory = await getAuth(config.endpoint);
        setItems(directory.items);
      } catch (refreshError) {
        setError(`Edit approved, but the list could not refresh: ${refreshError.message}`);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setApprovingEditId(null);
    }
  };

  const renderPendingEdit = (item) => {
    const pendingEdit = item.pendingEdit;
    if (!pendingEdit) return null;

    return (
      <section className="directory-pending-edit">
        <h3>Pending changes</h3>
        <p>Submitted by {pendingEdit.createdBy || "Not recorded"}</p>
        <dl>
          {Object.entries(pendingEdit.displayChanges).map(([field, value]) => (
            <div key={field}>
              <dt>{field}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {!canApprovePendingEdit(profile, pendingEdit) && (
          <p className="directory-approval-note">
            Another active user must approve these changes.
          </p>
        )}
      </section>
    );
  };

  const renderRowActions = (item) => {
    const showEdit = canEdit && item.isActive && !item.pendingEdit;
    const showApproveAccount = !item.isActive && canApproveAccount(profile, item);
    const showApproveEdit =
      Boolean(item.pendingEdit) &&
      canApprovePendingEdit(profile, item.pendingEdit);
    const awaitingOtherApproval =
      (!item.isActive &&
        !showApproveAccount &&
        profile?.id === item.createdById) ||
      (Boolean(item.pendingEdit) &&
        !showApproveEdit &&
        profile?.id === item.pendingEdit.createdById);

    if (
      !showEdit &&
      !showApproveAccount &&
      !showApproveEdit &&
      !awaitingOtherApproval
    ) {
      return <span className="directory-no-actions">—</span>;
    }

    return (
      <div className="directory-table-actions">
        {showEdit && (
          <button
            type="button"
            className="directory-edit-button"
            onClick={() => startEditing(item)}
          >
            Edit
          </button>
        )}
        {showApproveAccount && (
          <button
            type="button"
            className="directory-approve-button"
            onClick={() => approveAccount(item)}
            disabled={approvingId === item.id}
          >
            {approvingId === item.id ? "Approving..." : "Approve"}
          </button>
        )}
        {showApproveEdit && (
          <button
            type="button"
            className="directory-approve-button"
            onClick={() => approvePendingEdit(item)}
            disabled={approvingEditId === item.pendingEdit.id}
          >
            {approvingEditId === item.pendingEdit.id
              ? "Approving..."
              : "Approve changes"}
          </button>
        )}
        {awaitingOtherApproval && (
          <span className="directory-approval-note">Awaiting approval</span>
        )}
      </div>
    );
  };

  const renderUserFields = () => (
    <>
      <label>
        User Type
        <input value={editingItem.userType} readOnly />
      </label>
      <label>
        Department
        <select
          name="department"
          value={form.department}
          onChange={handleChange}
          required={["department", "super_admin"].includes(editingItem.userType)}
        >
          <option value="">
            {["department", "super_admin"].includes(editingItem.userType)
              ? "Select Department"
              : "No department"}
          </option>
          {catalogOptions.departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Office Code
        <input
          name="officeCode"
          value={form.officeCode}
          onChange={handleChange}
          required
        />
      </label>
      <label>
        Employee Code
        <input
          name="employeeCode"
          value={form.employeeCode}
          onChange={handleChange}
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
  );

  const approvedItems = items.filter((item) => item.isActive);
  const pendingItems = items.filter(
    (item) => !item.isActive || Boolean(item.pendingEdit),
  );
  const filteredItems = isUsers
    ? userStatus === "active"
      ? approvedItems
      : userStatus === "pending"
        ? pendingItems
        : items
    : branchStatus === "active"
      ? approvedItems
      : branchStatus === "pending"
        ? pendingItems
        : items;
  const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), pageCount);
  const visibleItems = filteredItems.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const changePage = (page) => {
    setCurrentPage(page);
    setExpandedId(null);
    cancelEditing();
  };

  const directoryColumns = isUsers
    ? [
        { key: "id", label: "User ID", render: (item) => item.id },
        { key: "name", label: "Name", render: (item) => item.name },
        {
          key: "email",
          label: "Email",
          wrap: true,
          render: (item) => item.email,
        },
        {
          key: "employeeCode",
          label: "Employee Code",
          render: (item) => item.employeeCode || "Not provided",
        },
        {
          key: "department",
          label: "Department",
          render: (item) => item.department || "Not provided",
        },
      ]
    : [
        { key: "id", label: "Branch ID", render: (item) => item.id },
        { key: "name", label: "Branch Name", render: (item) => item.name },
        {
          key: "branchCode",
          label: "Branch Code",
          render: (item) => item.branchCode || "Not provided",
        },
        {
          key: "phone",
          label: "Phone",
          render: (item) => item.phone || "Not provided",
        },
        {
          key: "address",
          label: "Address",
          wrap: true,
          title: (item) => item.address || "Not provided",
          render: (item) => item.address || "Not provided",
        },
      ];

  const renderDetails = (item) => (
    <div
      className="directory-details"
      id={`directory-details-${item.id}`}
    >
      <dl>
        {!isUsers && <div><dt>Email</dt><dd>{item.email}</dd></div>}
        <div><dt>Role</dt><dd>{item.role}</dd></div>
        {isUsers && (
          <>
            <div><dt>User Type</dt><dd>{item.userType}</dd></div>
            <div><dt>Office Code</dt><dd>{item.officeCode}</dd></div>
            <div><dt>Branch Access</dt><dd>{item.branchAccess}</dd></div>
            <div><dt>Phone</dt><dd>{item.phone || "Not provided"}</dd></div>
            <div><dt>Address</dt><dd>{item.address || "Not provided"}</dd></div>
          </>
        )}
        <div>
          <dt>Status</dt>
          <dd>
            {item.isActive
              ? item.pendingEdit
                ? "Active (edit pending approval)"
                : "Approved"
              : "Pending approval"}
          </dd>
        </div>
        <div>
          <dt>Created by</dt>
          <dd>{item.createdBy || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Created at</dt>
          <dd>
            {item.createdAt
              ? new Date(item.createdAt).toLocaleString()
              : "Not recorded"}
          </dd>
        </div>
      </dl>
      {renderPendingEdit(item)}
    </div>
  );

  return (
    <AppShell>
      <main
        className={`registration-page directory-page ${
          isUsers ? "directory-user-page" : ""
        } ${type === "branches" ? "directory-branch-page" : ""}`}
      >
        <section
          className={`registration-card directory-card ${
            isUsers ? "directory-user-card" : ""
          }`}
        >
          <header className="directory-heading">
            <div>
              <h1>{pageTitle}</h1>
              <p className="registration-intro">
                View {pageTitle.toLowerCase()} in the organization.
              </p>
            </div>
            {canAdd && (
              <Link
                className="directory-add-link"
                to={config.addRoute}
              >
                {config.addLabel}
              </Link>
            )}
          </header>

          {!canAdd &&
            !(isUsers ? userStatus === "pending" : branchStatus === "pending") &&
            !loading &&
            !error && (
            <p className="directory-permission-note">
              You have view-only access to {config.title.toLowerCase()}.
            </p>
          )}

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

          {editingItem && canEdit && (
            <form
              ref={editFormRef}
              className="registration-form directory-edit-form"
              onSubmit={handleSubmit}
            >
              <div className="form-section-title">Edit {config.singular}</div>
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
                {isUsers ? (
                  <select
                    name="role"
                    value={form.role}
                    onChange={handleChange}
                    required
                  >
                    <option value="">Select Role</option>
                    {catalogOptions.roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    name="role"
                    value={form.role}
                    onChange={handleChange}
                    required
                  />
                )}
              </label>
              {isUsers ? (
                renderUserFields()
              ) : (
                <label>
                  Branch Code
                  <input
                    name="branchCode"
                    value={form.branchCode}
                    onChange={handleChange}
                    required
                  />
                </label>
              )}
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

          <div>
            {loading ? (
              <p role="status">Loading {pageTitle.toLowerCase()}...</p>
            ) : !error && filteredItems.length ? (
              <div className="directory-branch-table-wrap">
                <table
                  className={`directory-branch-table ${
                    isUsers ? "directory-user-table" : ""
                  }`}
                >
                  <thead>
                    <tr>
                      {directoryColumns.map((column) => (
                        <th scope="col" key={column.key}>
                          {column.label}
                        </th>
                      ))}
                      <th scope="col">{config.singular} Details</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((item) => (
                      <React.Fragment key={item.id}>
                        <tr>
                          {directoryColumns.map((column) => {
                            const cellValue = column.render(item);
                            return (
                              <td
                                key={column.key}
                                title={
                                  column.title ? column.title(item) : undefined
                                }
                              >
                                {column.wrap ? (
                                  <span className="branch-table-address">
                                    {cellValue}
                                  </span>
                                ) : (
                                  cellValue
                                )}
                              </td>
                            );
                          })}
                          <td>
                            <button
                              type="button"
                              className="branch-table-details-toggle"
                              aria-expanded={expandedId === item.id}
                              aria-controls={`directory-details-${item.id}`}
                              onClick={() => toggleExpanded(item)}
                            >
                              <span>Details</span>
                              {item.pendingEdit && (
                                <span className="directory-pending-edit-badge">
                                  Edit pending
                                </span>
                              )}
                              <span
                                className="material-symbols-outlined"
                                aria-hidden="true"
                              >
                                {expandedId === item.id
                                  ? "expand_less"
                                  : "expand_more"}
                              </span>
                            </button>
                          </td>
                          <td>{renderRowActions(item)}</td>
                        </tr>
                        {expandedId === item.id && (
                          <tr className="directory-branch-details-row">
                            <td colSpan={directoryColumns.length + 2}>
                              {renderDetails(item)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !error ? (
              <p
                className={
                  (isUsers ? userStatus === "pending" : branchStatus === "pending")
                    ? "directory-empty-state"
                    : undefined
                }
              >
                {isUsers
                  ? `No ${userStatus === "active" ? "active" : "pending"} users found.`
                  : `No ${pageTitle.toLowerCase()} found.`}
              </p>
            ) : null}

            {!loading && !error && (
              <Pagination
                currentPage={safePage}
                totalItems={filteredItems.length}
                pageSize={pageSize}
                onPageChange={changePage}
                ariaLabel={`${config.title} pages`}
              />
            )}
          </div>
        </section>
      </main>
    </AppShell>
  );
}
