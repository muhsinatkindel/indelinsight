import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuth, patchAuth, postAuth } from "../authApi.js";
import {
  canAddBranches,
  canAddUsers,
  canApproveAccount,
  canApprovePendingEdit,
  canEditBranch,
  canEditUser,
  canManageDirectory,
  isItSoftwareDepartment,
} from "../directory-permissions.js";
import {
  BRANCH_MAPPING_FIELDS,
  BRANCH_MAPPING_GROUPS,
  EMPTY_BRANCH_MAPPING_OPTIONS,
  INITIAL_BRANCH_MAPPING_FORM,
  getAssignableBranchFields,
  hasAssignedBranchRole,
} from "../branch-mapping.js";
import AssignedBranchesTable from "./assigned-branches-table.jsx";
import AppShell from "./app-shell.jsx";
import Pagination from "./pagination.jsx";
import SearchableSelect from "./searchable-select.jsx";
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
  roles: [],
  department: "",
  officeCode: "",
  employeeCode: "",
  branchAccess: "No branch access",
  branchCode: "",
  phone: "",
  state: "",
  address: "",
  ...INITIAL_BRANCH_MAPPING_FORM,
};

const initialUserFilters = {
  name: "",
  email: "",
  employeeCode: "",
  department: "",
  status: "all",
  createdAt: "",
  createdBy: "",
};

const initialBranchFilters = {
  name: "",
  branchCode: "",
  phone: "",
  address: "",
  status: "all",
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
  const pageTitle = isUsers ? "Users List" : "Branch List";
  const pageDescription = isUsers
    ? "View and manage users in the organization."
    : "View and manage branches in the organization.";
  const [items, setItems] = useState([]);
  const [profile, setProfile] = useState(null);
  const [catalogOptions, setCatalogOptions] = useState({
    roles: [],
    departments: [],
    states: [],
    branchMappingOptions: EMPTY_BRANCH_MAPPING_OPTIONS,
  });
  const [canAdd, setCanAdd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingItem, setEditingItem] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [userFilters, setUserFilters] = useState(initialUserFilters);
  const [branchFilters, setBranchFilters] = useState(initialBranchFilters);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [approvingEditId, setApprovingEditId] = useState(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState(null);
  const editFormRef = useRef(null);
  const [canManage, setCanManage] = useState(false);
  const [assignableBranches, setAssignableBranches] = useState([]);
  const canEdit = canManage;

  const isApprovedAccount = (item) => item.isApproved ?? item.isActive;
  const getAccountStatus = (item) => item.status || "active";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const requests = [
      getAuth(config.endpoint),
      getAuth("access"),
      getAuth("registration-options"),
      ...(isUsers ? [getAuth("branches").catch(() => ({ items: [] }))] : []),
    ];

    Promise.all(requests)
      .then(([directory, profile, options, branchesRes]) => {
        if (active) {
          setItems(directory.items);
          setProfile(profile);
          setCanManage(canManageDirectory(profile));
          setCanAdd(
            isUsers ? canAddUsers(profile) : canAddBranches(profile),
          );
          if (isUsers && branchesRes?.items) {
            setAssignableBranches(branchesRes.items);
          }
          if (options) {
            setCatalogOptions({
              roles: options.roles || [],
              departments: options.departments || [],
              states: options.states || [],
              branchMappingOptions: {
                ...EMPTY_BRANCH_MAPPING_OPTIONS,
                ...(options.branchMappingOptions || {}),
              },
            });
          }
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
    setUserFilters(initialUserFilters);
    setBranchFilters(initialBranchFilters);
    setExpandedId(null);
    setEditingItem(null);
    setForm(initialForm);
  }, [config.endpoint, branchStatus, userStatus]);

  const startEditing = (item) => {
    const mappingValues = isUsers
      ? INITIAL_BRANCH_MAPPING_FORM
      : Object.fromEntries(
        BRANCH_MAPPING_FIELDS.map((field) => [
          field.key,
          String(item[field.idKey] ?? ""),
        ]),
      );
    const existingRoleIds = isUsers
      ? (Array.isArray(item.roleIds) && item.roleIds.length
        ? item.roleIds
        : item.roleId
          ? [item.roleId]
          : []
      ).map(String)
      : [];
    setEditingItem(item);
    setForm({
      ...initialForm,
      ...item,
      role: isUsers ? existingRoleIds[0] || "" : item.role,
      roles: existingRoleIds,
      department: isUsers ? String(item.departmentId ?? "") : item.department,
      state: isUsers ? "" : String(item.stateId ?? ""),
      ...mappingValues,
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

  const handleRoleToggle = (roleId) => {
    const idStr = String(roleId);
    setForm((current) => {
      const exists = current.roles.includes(idStr);
      const nextRoles = exists
        ? current.roles.filter((id) => id !== idStr)
        : [...current.roles, idStr];
      return {
        ...current,
        roles: nextRoles,
        role: nextRoles[0] || "",
      };
    });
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
        current.map((item) => {
          if (item.id !== editingItem.id) return item;
          if (result.item) return result.item;
          return {
            ...item,
            pendingEdit: result.pendingEdit ?? item.pendingEdit,
          };
        })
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
          entry.id === item.id
            ? {
              ...entry,
              isApproved: true,
              isActive: getAccountStatus(entry) === "active",
            }
            : entry,
        ),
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

  const toggleAccountStatus = async (item) => {
    const nextStatus =
      getAccountStatus(item) === "inactive" ? "active" : "inactive";
    setStatusUpdatingId(item.id);
    setError("");
    setNotice("");

    try {
      const result = await patchAuth(`${config.endpoint}/${item.id}/status`, {
        status: nextStatus,
      });
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? {
              ...entry,
              status: result.status ?? nextStatus,
              isActive: result.isActive ?? nextStatus === "active",
              isApproved: result.isApproved ?? isApprovedAccount(entry),
            }
            : entry,
        ),
      );
      if (nextStatus === "inactive") {
        if (expandedId === item.id) {
          setExpandedId(null);
        }
        if (editingItem?.id === item.id) {
          cancelEditing();
        }
      }
      setNotice(result.message);
    } catch (requestError) {
      if (requestError.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setError(requestError.message);
    } finally {
      setStatusUpdatingId(null);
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

  const formatAuditTimestamp = (value) =>
    value ? new Date(value).toLocaleString() : "Not recorded";

  const renderPendingEdit = (item) => {
    const pendingEdit = item.pendingEdit;
    if (!pendingEdit) return null;

    return (
      <section className="directory-pending-edit">
        <h3>Pending changes</h3>
        <dl>
          <div>
            <dt>Created by</dt>
            <dd>{pendingEdit.createdBy || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Created at</dt>
            <dd>{formatAuditTimestamp(pendingEdit.createdAt)}</dd>
          </div>
          <div>
            <dt>Approved by</dt>
            <dd>{pendingEdit.approvedBy || "Pending approval"}</dd>
          </div>
          <div>
            <dt>Approved at</dt>
            <dd>
              {pendingEdit.approvedAt
                ? formatAuditTimestamp(pendingEdit.approvedAt)
                : "Pending approval"}
            </dd>
          </div>
          {Object.entries(pendingEdit.displayChanges).map(([field, value]) => (
            <div key={field}>
              <dt>{field}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {!canApprovePendingEdit(profile, pendingEdit, item) && (
          <p className="directory-approval-note">
            Another active user in the IT Software Department must approve these changes.
          </p>
        )}
      </section>
    );
  };

  const renderLatestApprovedEdit = (item) => {
    const latestEdit = item.latestEdit;
    if (!latestEdit) return null;

    return (
      <section className="directory-pending-edit">
        <h3>Last approved edit</h3>
        <dl>
          <div>
            <dt>Created by</dt>
            <dd>{latestEdit.createdBy || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Created at</dt>
            <dd>{formatAuditTimestamp(latestEdit.createdAt)}</dd>
          </div>
          <div>
            <dt>Approved by</dt>
            <dd>{latestEdit.approvedBy || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Approved at</dt>
            <dd>{formatAuditTimestamp(latestEdit.approvedAt)}</dd>
          </div>
          {Object.entries(latestEdit.displayChanges).map(([field, value]) => (
            <div key={field}>
              <dt>{field}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  };

  const renderRowActions = (item) => {
    const isApproved = isApprovedAccount(item);
    const isInactive = getAccountStatus(item) === "inactive";
    const showEdit = isUsers
      ? canEditUser(profile, item)
      : canEditBranch(profile, item);
    const showApproveAccount = !isApproved && canApproveAccount(profile, item);
    const showApproveEdit =
      Boolean(item.pendingEdit) &&
      !isInactive &&
      canApprovePendingEdit(profile, item.pendingEdit, item);
    const showStatusToggle =
      isItSoftwareDepartment(profile) &&
      isApproved &&
      item.id !== profile?.id &&
      !item.pendingEdit;
    const awaitingOtherApproval =
      canEdit &&
      ((!isApproved && !showApproveAccount) ||
        (Boolean(item.pendingEdit) && !isInactive && !showApproveEdit));

    if (
      !showEdit &&
      !showApproveAccount &&
      !showApproveEdit &&
      !showStatusToggle &&
      !awaitingOtherApproval
    ) {
      return <span className="directory-no-actions">—</span>;
    }

    return (
      <div className="directory-table-actions">
        {showEdit && (
          <button
            type="button"
            className="directory-edit-button is-icon-only"
            onClick={() => startEditing(item)}
            aria-label={isUsers ? "Edit user" : "Edit branch"}
            title="Edit"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              edit
            </span>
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
        {showStatusToggle && (
          <button
            type="button"
            className={`directory-status-toggle ${isInactive ? "is-active-action" : "is-restrict-action"}`}
            disabled={statusUpdatingId === item.id}
            onClick={() => toggleAccountStatus(item)}
          >
            {statusUpdatingId === item.id
              ? "Updating..."
              : isInactive
                ? "Active"
                : "Restrict"}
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
        <SearchableSelect
          name="department"
          value={form.department}
          onChange={handleChange}
          required={["department", "super_admin"].includes(editingItem.userType)}
          placeholder={
            ["department", "super_admin"].includes(editingItem.userType)
              ? "Select Department"
              : "No department"
          }
          searchPlaceholder="Search departments..."
          options={[
            {
              value: "",
              label: ["department", "super_admin"].includes(editingItem.userType)
                ? "Select Department"
                : "No department",
            },
            ...catalogOptions.departments.map((department) => ({
              value: String(department.id),
              label: department.name,
            })),
          ]}
        />
      </label>
      <label>
        Office Code
        <input
          name="officeCode"
          inputMode="numeric"
          pattern="[0-9]*"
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
        <SearchableSelect
          name="branchAccess"
          value={form.branchAccess}
          onChange={handleChange}
          searchPlaceholder="Search access scope..."
          options={[
            { value: "No branch access", label: "No branch access" },
            { value: "All branches", label: "All branches" },
            { value: "Assigned branches", label: "Assigned branches" },
          ]}
        />
      </label>
    </>
  );

  const byNewestDesc = (first, second) => {
    const firstTime = first.createdAt ? new Date(first.createdAt).getTime() : 0;
    const secondTime = second.createdAt
      ? new Date(second.createdAt).getTime()
      : 0;
    if (secondTime !== firstTime) return secondTime - firstTime;
    return (second.id || 0) - (first.id || 0);
  };

  const isPendingItem = (item) =>
    !isApprovedAccount(item) || Boolean(item.pendingEdit);
  const sortedItems = [...items].sort(byNewestDesc);
  const activeItems = sortedItems.filter(
    (item) => getAccountStatus(item) === "active",
  );
  const inactiveItems = sortedItems.filter(
    (item) => getAccountStatus(item) === "inactive",
  );
  const orderedActiveItems = activeItems;
  const activeTabItems = isUsers
    ? userStatus === "active"
      ? orderedActiveItems.filter(isApprovedAccount)
      : userStatus === "pending"
        ? orderedActiveItems.filter(isPendingItem)
        : orderedActiveItems
    : branchStatus === "active"
      ? orderedActiveItems.filter(isApprovedAccount)
      : branchStatus === "pending"
        ? orderedActiveItems.filter(isPendingItem)
        : orderedActiveItems;
  const toLocalDateKey = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const matchesStatusSelect = (item, selectedStatus) => {
    if (selectedStatus === "all") return true;
    const isInactive = getAccountStatus(item) === "inactive";
    if (selectedStatus === "inactive") return isInactive;
    if (selectedStatus === "active") return !isInactive;
    if (selectedStatus === "approved") return !isInactive && isApprovedAccount(item);
    if (selectedStatus === "pending") return !isInactive && isPendingItem(item);
    return true;
  };

  const allOrderedItems = sortedItems;
  const approvedItems = orderedActiveItems.filter(isApprovedAccount);
  const pendingItems = orderedActiveItems.filter(isPendingItem);

  const userDepartmentOptions = Array.from(
    new Set([
      ...catalogOptions.departments.map((d) => d.name),
      ...items.map((item) => item.department).filter(Boolean),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const userCreatedByOptions = Array.from(
    new Set(items.map((item) => item.createdBy).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const filteredItems = isUsers
    ? allOrderedItems.filter((item) => {
      const nameQ = userFilters.name.trim().toLowerCase();
      const emailQ = userFilters.email.trim().toLowerCase();
      const empQ = userFilters.employeeCode.trim().toLowerCase();
      return (
        (!nameQ || (item.name || "").toLowerCase().includes(nameQ)) &&
        (!emailQ || (item.email || "").toLowerCase().includes(emailQ)) &&
        (!empQ || (item.employeeCode || "").toLowerCase().includes(empQ)) &&
        (!userFilters.department ||
          (item.department || "") === userFilters.department) &&
        matchesStatusSelect(item, userFilters.status) &&
        (!userFilters.createdAt ||
          toLocalDateKey(item.createdAt) === userFilters.createdAt) &&
        (!userFilters.createdBy ||
          (item.createdBy || "") === userFilters.createdBy)
      );
    })
    : allOrderedItems.filter((item) => {
      const nameQ = branchFilters.name.trim().toLowerCase();
      const codeQ = branchFilters.branchCode.trim().toLowerCase();
      const phoneQ = branchFilters.phone.trim().toLowerCase();
      const addressQ = branchFilters.address.trim().toLowerCase();
      return (
        (!nameQ || (item.name || "").toLowerCase().includes(nameQ)) &&
        (!codeQ || (item.branchCode || "").toLowerCase().includes(codeQ)) &&
        (!phoneQ || (item.phone || "").toLowerCase().includes(phoneQ)) &&
        (!addressQ || (item.address || "").toLowerCase().includes(addressQ)) &&
        matchesStatusSelect(item, branchFilters.status)
      );
    });

  const hasActiveFilters = isUsers
    ? Object.entries(userFilters).some(([key, value]) =>
      key === "status" ? value !== "all" : Boolean(value.trim()),
    )
    : Object.entries(branchFilters).some(([key, value]) =>
      key === "status" ? value !== "all" : Boolean(value.trim()),
    );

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

  const updateUserFilter = (field, value) => {
    setUserFilters((current) => ({ ...current, [field]: value }));
    setCurrentPage(1);
    setExpandedId(null);
    if (field === "status") cancelEditing();
  };

  const updateBranchFilter = (field, value) => {
    setBranchFilters((current) => ({ ...current, [field]: value }));
    setCurrentPage(1);
    setExpandedId(null);
    if (field === "status") cancelEditing();
  };

  const clearFilters = () => {
    if (isUsers) {
      setUserFilters(initialUserFilters);
    } else {
      setBranchFilters(initialBranchFilters);
    }
    setCurrentPage(1);
    setExpandedId(null);
  };

  const statusColumn = {
    key: "status",
    label: "Status",
    render: (item) => {
      const isInactive = getAccountStatus(item) === "inactive";
      const isApproved = isApprovedAccount(item);
      const badgeClass = isInactive
        ? "is-inactive"
        : isPendingItem(item)
          ? "is-pending"
          : "is-approved";
      const labelText = isInactive
        ? "Inactive"
        : !isApproved
          ? "Pending"
          : item.pendingEdit
            ? "Edit pending"
            : "Approved";

      return (
        <span className={`directory-status-badge ${badgeClass}`}>
          <span className="directory-status-dot" aria-hidden="true" />
          <span>{labelText}</span>
        </span>
      );
    },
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
        render: (item) => {
          const deptName = item.department?.trim();
          return (
            <span className="directory-dept-pill">
              {deptName || "No department"}
            </span>
          );
        },
      },
      statusColumn,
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
      statusColumn,
    ];

  const renderDetails = (item) => (
    <div
      className="directory-details"
      id={`directory-details-${item.id}`}
    >
      {!isUsers && (
        <div className="directory-details-link-row">
          <Link
            className="directory-open-page-link"
            to={`/branches/${item.id}`}
          >
            <span>Open full branch page</span>
            <span className="material-symbols-outlined" aria-hidden="true">
              open_in_new
            </span>
          </Link>
        </div>
      )}
      <dl>
        {!isUsers && (
          <>
            <div><dt>Email</dt><dd>{item.email}</dd></div>
            <div><dt>State</dt><dd>{item.state || "Not provided"}</dd></div>
          </>
        )}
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
            {getAccountStatus(item) === "inactive"
              ? "Inactive"
              : isApprovedAccount(item)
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
          <dd>{formatAuditTimestamp(item.createdAt)}</dd>
        </div>
        <div>
          <dt>Approved by</dt>
          <dd>
            {item.approvedBy ||
              (isApprovedAccount(item) ? "Not recorded" : "Pending approval")}
          </dd>
        </div>
        <div>
          <dt>Approved at</dt>
          <dd>
            {item.approvedAt
              ? formatAuditTimestamp(item.approvedAt)
              : isApprovedAccount(item)
                ? "Not recorded"
                : "Pending approval"}
          </dd>
        </div>
      </dl>
      {isUsers &&
        (hasAssignedBranchRole(item) ||
          (item.assignedBranches || []).length > 0) && (
          <AssignedBranchesTable
            branches={item.assignedBranches || []}
            canAssign={
              isItSoftwareDepartment(profile) && item.id !== profile?.id
            }
          userId={item.id}
          allBranches={assignableBranches}
          assignableFields={getAssignableBranchFields(item)}
            onAssigned={(nextBranches, assignment) => {
              setItems((current) =>
                current.map((entry) =>
                  entry.id === item.id
                    ? { ...entry, assignedBranches: nextBranches }
                    : entry,
                ),
              );
              if (assignment?.branchId && assignment?.roleField) {
                setAssignableBranches((current) =>
                  current.map((branch) =>
                    String(branch.id) === String(assignment.branchId)
                      ? {
                          ...branch,
                          [assignment.roleField.idKey]: item.id,
                          [assignment.roleField.key]: item.name || item.email,
                        }
                      : branch,
                  ),
                );
              }
            }}
        />
      )}
      {!isUsers &&
        BRANCH_MAPPING_GROUPS.map((group) => (
          <section className="directory-pending-edit" key={group.key}>
            <h3>{group.title} Mapping</h3>
            <dl>
              {group.fields.map((field) => (
                <div key={field.key}>
                  <dt>{field.label}</dt>
                  <dd>{item[field.key] || field.emptyLabel}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      {renderPendingEdit(item)}
      {renderLatestApprovedEdit(item)}
    </div>
  );

  return (
    <AppShell>
      <main
        className={`registration-page directory-page ${isUsers ? "directory-user-page" : ""
          } ${type === "branches" ? "directory-branch-page" : ""}`}
      >
        <section
          className={`registration-card directory-card ${isUsers ? "directory-user-card" : ""
            }`}
        >
          <header className="directory-heading directory-hero-header">
            <div className="directory-title-group">
              <span
                className={`directory-title-icon ${isUsers ? "is-users" : "is-branches"}`}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined">
                  {isUsers ? "group" : "domain"}
                </span>
              </span>
              <div>
                <h1>{pageTitle}</h1>
                <p className="registration-intro">{pageDescription}</p>
              </div>
            </div>
            {canAdd && (
              <Link
                className="directory-add-link"
                to={config.addRoute}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  {isUsers ? "person_add" : "add_business"}
                </span>
                <span>{config.addLabel}</span>
              </Link>
            )}
          </header>

          {!loading && !error && (
            <div className="directory-stat-strip" role="region" aria-label={`${config.title} summary`}>
              {[
                { key: "all", label: `Total ${config.title}`, value: allOrderedItems.length, icon: isUsers ? "groups" : "apartment", tone: "is-total" },
                { key: "approved", label: "Approved", value: approvedItems.length, icon: "verified", tone: "is-approved" },
                { key: "pending", label: "Approval Pending", value: pendingItems.length, icon: "pending_actions", tone: "is-pending" },
                { key: "inactive", label: "Inactive", value: inactiveItems.length, icon: "block", tone: "is-inactive" },
              ].map((stat) => {
                const currentStatus = isUsers ? userFilters.status : branchFilters.status;
                const isSelected = currentStatus === stat.key;
                return (
                  <button
                    key={stat.key}
                    type="button"
                    className={`directory-stat-card ${stat.tone} ${isSelected ? "is-selected" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() =>
                      isUsers
                        ? updateUserFilter("status", stat.key)
                        : updateBranchFilter("status", stat.key)
                    }
                  >
                    <span className="directory-stat-icon" aria-hidden="true">
                      <span className="material-symbols-outlined">{stat.icon}</span>
                    </span>
                    <span className="directory-stat-meta">
                      <span className="directory-stat-label">{stat.label}</span>
                      <strong className="directory-stat-value">{stat.value}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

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
              {isUsers ? (
                <div className="role-multi-select directory-address">
                  <span className="role-multi-label">
                    Roles
                    {form.roles.length > 0 && (
                      <span className="role-multi-count">
                        {" "}
                        ({form.roles.length} selected)
                      </span>
                    )}
                  </span>
                  <div
                    className="role-checkbox-list"
                    role="group"
                    aria-label="Roles"
                  >
                    {catalogOptions.roles.map((role) => {
                      const idStr = String(role.id);
                      const checked = form.roles.includes(idStr);
                      return (
                        <label
                          key={role.id}
                          className={`role-checkbox-item ${checked ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleRoleToggle(role.id)}
                          />
                          <span>{role.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <label>
                  Role
                  <input
                    name="role"
                    value={form.role}
                    onChange={handleChange}
                    required
                  />
                </label>
              )}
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
              {!isUsers && (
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
                      ...catalogOptions.states.map((stateItem) => ({
                        value: String(stateItem.id),
                        label: stateItem.name,
                      })),
                    ]}
                  />
                </label>
              )}
              {!isUsers &&
                BRANCH_MAPPING_GROUPS.map((group) => (
                  <React.Fragment key={group.key}>
                    <div className="form-section-title">
                      {group.title} Mapping
                    </div>
                    {group.fields.map((field) => {
                      const options =
                        catalogOptions.branchMappingOptions[field.key] || [];
                      const currentId = editingItem[field.idKey];
                      const currentName = editingItem[field.key];
                      const hasCurrentInOptions =
                        !currentId ||
                        options.some(
                          (person) => String(person.id) === String(currentId),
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

          <div>
            {!loading && !error && (
              isUsers ? (
                <div
                  className="directory-filter-grid directory-filter-users"
                  role="region"
                  aria-label="Filter users"
                >
                  <label className="directory-filter-field">
                    Name
                    <input
                      type="text"
                      value={userFilters.name}
                      onChange={(event) =>
                        updateUserFilter("name", event.target.value)
                      }
                      placeholder="Filter by name..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Email
                    <input
                      type="text"
                      value={userFilters.email}
                      onChange={(event) =>
                        updateUserFilter("email", event.target.value)
                      }
                      placeholder="Filter by email..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Employee Code
                    <input
                      type="text"
                      value={userFilters.employeeCode}
                      onChange={(event) =>
                        updateUserFilter("employeeCode", event.target.value)
                      }
                      placeholder="Filter by emp code..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Department
                    <SearchableSelect
                      compact
                      value={userFilters.department}
                      onChange={(event) =>
                        updateUserFilter("department", event.target.value)
                      }
                      placeholder="All Departments"
                      searchPlaceholder="Search departments..."
                      options={[
                        { value: "", label: "All Departments" },
                        ...userDepartmentOptions.map((dept) => ({
                          value: dept,
                          label: dept,
                        })),
                      ]}
                    />
                  </label>
                  <label className="directory-filter-field">
                    Status
                    <SearchableSelect
                      compact
                      value={userFilters.status}
                      onChange={(event) =>
                        updateUserFilter("status", event.target.value)
                      }
                      searchPlaceholder="Search status..."
                      options={[
                        { value: "all", label: `All (${allOrderedItems.length})` },
                        {
                          value: "active",
                          label: `Active (${activeTabItems.length})`,
                        },
                        {
                          value: "approved",
                          label: `Approved (${approvedItems.length})`,
                        },
                        {
                          value: "pending",
                          label: `Pending / Edit pending (${pendingItems.length})`,
                        },
                        {
                          value: "inactive",
                          label: `Inactive (${inactiveItems.length})`,
                        },
                      ]}
                    />
                  </label>
                  <label className="directory-filter-field">
                    Created At
                    <input
                      type="date"
                      value={userFilters.createdAt}
                      onChange={(event) =>
                        updateUserFilter("createdAt", event.target.value)
                      }
                    />
                  </label>
                  <label className="directory-filter-field">
                    Created By
                    <SearchableSelect
                      compact
                      value={userFilters.createdBy}
                      onChange={(event) =>
                        updateUserFilter("createdBy", event.target.value)
                      }
                      placeholder="All Creators"
                      searchPlaceholder="Search creators..."
                      options={[
                        { value: "", label: "All Creators" },
                        ...userCreatedByOptions.map((creator) => ({
                          value: creator,
                          label: creator,
                        })),
                      ]}
                    />
                  </label>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="directory-filter-clear"
                      onClick={clearFilters}
                    >
                      Clear
                    </button>
                  )}
                </div>
              ) : (
                <div
                  className="directory-filter-grid directory-filter-branches"
                  role="region"
                  aria-label="Filter branches"
                >
                  <label className="directory-filter-field">
                    Branch Name
                    <input
                      type="text"
                      value={branchFilters.name}
                      onChange={(event) =>
                        updateBranchFilter("name", event.target.value)
                      }
                      placeholder="Filter by branch name..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Branch Code
                    <input
                      type="text"
                      value={branchFilters.branchCode}
                      onChange={(event) =>
                        updateBranchFilter("branchCode", event.target.value)
                      }
                      placeholder="Filter by branch code..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Phone
                    <input
                      type="text"
                      value={branchFilters.phone}
                      onChange={(event) =>
                        updateBranchFilter("phone", event.target.value)
                      }
                      placeholder="Filter by phone..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Address
                    <input
                      type="text"
                      value={branchFilters.address}
                      onChange={(event) =>
                        updateBranchFilter("address", event.target.value)
                      }
                      placeholder="Filter by address..."
                    />
                  </label>
                  <label className="directory-filter-field">
                    Status
                    <SearchableSelect
                      compact
                      value={branchFilters.status}
                      onChange={(event) =>
                        updateBranchFilter("status", event.target.value)
                      }
                      searchPlaceholder="Search status..."
                      options={[
                        { value: "all", label: `All (${allOrderedItems.length})` },
                        {
                          value: "active",
                          label: `Active (${activeTabItems.length})`,
                        },
                        {
                          value: "approved",
                          label: `Approved (${approvedItems.length})`,
                        },
                        {
                          value: "pending",
                          label: `Pending / Edit pending (${pendingItems.length})`,
                        },
                        {
                          value: "inactive",
                          label: `Inactive (${inactiveItems.length})`,
                        },
                      ]}
                    />
                  </label>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="directory-filter-clear"
                      onClick={clearFilters}
                    >
                      Clear
                    </button>
                  )}
                </div>
              )
            )}
            {loading ? (
              <p role="status">Loading {pageTitle.toLowerCase()}...</p>
            ) : !error && filteredItems.length ? (
              <div className="directory-branch-table-wrap">
                <table
                  className={`directory-branch-table ${isUsers ? "directory-user-table" : ""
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
                            <div className="branch-table-details-cell">
                              <button
                                type="button"
                                className="branch-table-details-toggle is-icon-only"
                                aria-expanded={expandedId === item.id}
                                aria-controls={`directory-details-${item.id}`}
                                aria-label={
                                  expandedId === item.id
                                    ? `Hide ${isUsers ? "user" : "branch"} details`
                                    : `Show ${isUsers ? "user" : "branch"} details`
                                }
                                title={
                                  expandedId === item.id
                                    ? "Hide details"
                                    : "View details"
                                }
                                onClick={() => toggleExpanded(item)}
                              >
                                <span
                                  className="material-symbols-outlined"
                                  aria-hidden="true"
                                >
                                  {expandedId === item.id
                                    ? "visibility_off"
                                    : "visibility"}
                                </span>
                              </button>
                              {isUsers && item.pendingEdit && (
                                <span className="directory-pending-edit-badge">
                                  Edit pending
                                </span>
                              )}
                            </div>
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
              <p>
                {hasActiveFilters
                  ? isUsers
                    ? "No users match the selected filters."
                    : "No branches match the selected filters."
                  : isUsers
                    ? "No users found."
                    : "No branches found."}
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
