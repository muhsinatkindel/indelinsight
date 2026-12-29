import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { postAuth } from "../authApi.js";
import SearchableSelect from "./searchable-select.jsx";
import "./directory-management.css";

export default function AssignedBranchesTable({
  branches = [],
  title = "Assigned Branches",
  emptyText = "No branches assigned.",
  canAssign = false,
  userId = null,
  allBranches = [],
  assignableFields = [],
  onAssigned = null,
}) {
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selectedRoleKey, setSelectedRoleKey] = useState(
    assignableFields[0]?.key || "",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState("");
  const [assignNotice, setAssignNotice] = useState("");

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredBranches = useMemo(() => {
    if (!normalizedQuery) return branches;
    return branches.filter((branch) => {
      const isBranchInactive = branch.status === "inactive";
      const isBranchApproved = branch.isApproved ?? true;
      const statusText = isBranchInactive
        ? "inactive"
        : isBranchApproved
          ? "approved"
          : "pending";
      const rolesText = (branch.roles || [])
        .map((r) => `${r.code || ""} ${r.role || ""}`)
        .join(" ");
      const searchable = [
        branch.name || "",
        branch.branchCode || "",
        rolesText,
        statusText,
      ]
        .join(" ")
        .toLowerCase();
      return searchable.includes(normalizedQuery);
    });
  }, [branches, normalizedQuery]);

  useEffect(() => {
    if (
      assignableFields.length > 0 &&
      !assignableFields.some((f) => f.key === selectedRoleKey)
    ) {
      setSelectedRoleKey(assignableFields[0].key);
    }
  }, [assignableFields, selectedRoleKey]);

  const activeField =
    assignableFields.find((f) => f.key === selectedRoleKey) ||
    assignableFields[0] ||
    null;

  const assignedForActiveRole = useMemo(() => {
    if (!activeField) return new Set();
    return new Set(
      branches
        .filter((branch) =>
          (branch.roles || []).some(
            (r) =>
              String(r.code || "").toLowerCase() ===
              activeField.shortLabel.toLowerCase(),
          ),
        )
        .map((branch) => String(branch.id)),
    );
  }, [branches, activeField]);

  const availableBranchOptions = useMemo(() => {
    return allBranches
      .filter((branch) => (branch.status || "active") === "active")
      .filter((branch) => !assignedForActiveRole.has(String(branch.id)))
      .map((branch) => {
        const currentAssigneeId = activeField
          ? branch[activeField.idKey]
          : null;
        const currentAssigneeName = activeField
          ? branch[activeField.key]
          : "";
        const takenByOther =
          currentAssigneeId !== null &&
          currentAssigneeId !== undefined &&
          String(currentAssigneeId) !== String(userId);
        const baseLabel = `${branch.name}${branch.branchCode ? ` (${branch.branchCode})` : ""}`;
        return {
          value: String(branch.id),
          label: takenByOther
            ? `${baseLabel} — Assigned to ${currentAssigneeName || "another user"}`
            : baseLabel,
          disabled: takenByOther,
        };
      });
  }, [allBranches, assignedForActiveRole, activeField, userId]);

  const handleAssign = async () => {
    if (!selectedBranchId || !activeField || !userId || assigning) return;
    setAssigning(true);
    setAssignError("");
    setAssignNotice("");

    try {
      const result = await postAuth(`users/${userId}/assign-branch`, {
        branchId: Number(selectedBranchId),
        roleKey: activeField.key,
      });
      setSelectedBranchId("");
      setAssignNotice(result.message || "Branch assigned successfully.");
      if (onAssigned && Array.isArray(result.assignedBranches)) {
        onAssigned(result.assignedBranches, {
          branchId: Number(selectedBranchId),
          roleField: activeField,
        });
      }
    } catch (requestError) {
      setAssignError(requestError.message || "Failed to assign branch.");
    } finally {
      setAssigning(false);
    }
  };

  const showAssignPanel = canAssign && userId && assignableFields.length > 0;

  return (
    <section className="directory-pending-edit assigned-branches-section">
      <div className="assigned-branches-header">
        <h3>
          {title} (
          {normalizedQuery
            ? `${filteredBranches.length} of ${branches.length}`
            : branches.length}
          )
        </h3>
        {branches.length > 0 && (
          <div className="assigned-branch-search">
            <span
              className="material-symbols-outlined assigned-branch-search-icon"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search assigned branches..."
              aria-label="Search assigned branches"
              className="assigned-branch-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="assigned-branch-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear assigned branch search"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {branches.length > 0 ? (
        filteredBranches.length > 0 ? (
          <div className="branch-detail-table-wrap">
            <table className="branch-detail-table">
              <thead>
                <tr>
                  <th scope="col">Branch Name</th>
                  <th scope="col">Branch Code</th>
                  <th scope="col">Assigned As</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredBranches.map((branch) => {
                  const isBranchInactive = branch.status === "inactive";
                  const isBranchApproved = branch.isApproved ?? true;
                  const badgeClass = isBranchInactive
                    ? "is-inactive"
                    : isBranchApproved
                      ? "is-approved"
                      : "is-pending";
                  const labelText = isBranchInactive
                    ? "Inactive"
                    : isBranchApproved
                      ? "Approved"
                      : "Pending";
                  return (
                    <tr key={branch.id}>
                      <td>
                        <Link
                          to={`/branches/${branch.id}`}
                          className="directory-assigned-branch-link"
                        >
                          {branch.name}
                        </Link>
                      </td>
                      <td>{branch.branchCode || "Not provided"}</td>
                      <td>
                        {(branch.roles || [])
                          .map((r) => `${r.code} - ${r.role}`)
                          .join(", ")}
                      </td>
                      <td>
                        <span className={`directory-status-badge ${badgeClass}`}>
                          <span
                            className="directory-status-dot"
                            aria-hidden="true"
                          />
                          <span>{labelText}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="directory-empty-state">
            No assigned branches match &ldquo;{searchQuery.trim()}&rdquo;.
          </p>
        )
      ) : (
        <p className="directory-empty-state">{emptyText}</p>
      )}

      {showAssignPanel && (
        <div className="assigned-branch-assign-box">
          <div className="assigned-branch-assign-bar">
            {assignableFields.length > 1 && (
              <div className="assigned-branch-field">
                <span className="assigned-branch-field-label">Assign As</span>
                <SearchableSelect
                  compact
                  value={selectedRoleKey}
                  onChange={(event) => {
                    setSelectedRoleKey(event.target.value);
                    setSelectedBranchId("");
                    setAssignError("");
                    setAssignNotice("");
                  }}
                  searchPlaceholder="Search designation..."
                  options={assignableFields.map((field) => ({
                    value: field.key,
                    label: field.label,
                  }))}
                />
              </div>
            )}
            <div className="assigned-branch-field is-branch">
              <span className="assigned-branch-field-label">
                Add Branch
                {assignableFields.length === 1 && activeField
                  ? ` (${activeField.shortLabel} - ${activeField.roleName})`
                  : ""}
              </span>
              <SearchableSelect
                compact
                value={selectedBranchId}
                onChange={(event) => {
                  setSelectedBranchId(event.target.value);
                  setAssignError("");
                  setAssignNotice("");
                }}
                placeholder={
                  availableBranchOptions.length
                    ? "Select branch to assign..."
                    : "All active branches already assigned"
                }
                searchPlaceholder="Search branches..."
                disabled={assigning || availableBranchOptions.length === 0}
                options={[
                  {
                    value: "",
                    label: availableBranchOptions.length
                      ? "Select branch to assign..."
                      : "All active branches already assigned",
                  },
                  ...availableBranchOptions,
                ]}
              />
            </div>
            <button
              type="button"
              className="assigned-branch-assign-btn"
              onClick={handleAssign}
              disabled={!selectedBranchId || assigning}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                add_business
              </span>
              <span>{assigning ? "Assigning..." : "Assign Branch"}</span>
            </button>
          </div>
          {assignError && (
            <p className="assigned-branch-feedback is-error" role="alert">
              {assignError}
            </p>
          )}
          {assignNotice && (
            <p className="assigned-branch-feedback is-success" role="status">
              {assignNotice}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
