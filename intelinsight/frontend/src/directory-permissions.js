const IT_SOFTWARE_DEPARTMENTS = new Set([
  "it software department",
]);

export function isActiveAccount(profile) {
  return profile?.isActive === true;
}

export function isItSoftwareDepartment(profile) {
  if (!isActiveAccount(profile)) return false;
  if (profile?.isSuperuser === true) return true;
  const department = (profile?.department || "").trim().toLowerCase();
  return (
    profile?.departmentStatus === "active" &&
    IT_SOFTWARE_DEPARTMENTS.has(department)
  );
}

export function canManageDirectory(profile) {
  return (
    isActiveAccount(profile) &&
    (profile?.isSuperuser === true || profile?.userType !== "branch")
  );
}

export function canApproveAccount(profile, account) {
  const isApproved = account.isApproved ?? account.isActive;
  return (
    canManageDirectory(profile) &&
    profile.id !== account.createdById &&
    profile.id !== account.id &&
    isApproved === false
  );
}

export function canApprovePendingEdit(profile, pendingEdit, account = null) {
  const targetId = account?.id ?? pendingEdit?.targetId;
  const isBranch =
    account?.userType === "branch" || account?.branchCode !== undefined;
  if (
    !canManageDirectory(profile) ||
    profile.id === pendingEdit.createdById ||
    profile.id === targetId
  ) {
    return false;
  }
  if (isBranch) {
    return isItSoftwareDepartment(profile);
  }
  return true;
}

export function canEditBranch(profile, branch) {
  if (!branch || !canManageDirectory(profile)) return false;
  const isInactive = (branch.status || "active") === "inactive";
  if (isInactive || branch.pendingEdit || branch.id === profile?.id) {
    return false;
  }
  return isItSoftwareDepartment(profile);
}
