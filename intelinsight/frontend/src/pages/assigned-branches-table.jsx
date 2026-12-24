import React from "react";
import { Link } from "react-router-dom";
import "./directory-management.css";

export default function AssignedBranchesTable({
  branches = [],
  title = "Assigned Branches",
  emptyText = "No branches assigned.",
}) {
  return (
    <section className="directory-pending-edit assigned-branches-section">
      <h3>
        {title} ({branches.length})
      </h3>
      {branches.length > 0 ? (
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
              {branches.map((branch) => {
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
        <p className="directory-empty-state">{emptyText}</p>
      )}
    </section>
  );
}
