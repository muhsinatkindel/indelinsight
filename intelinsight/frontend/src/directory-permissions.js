const IT_SOFTWARE_DEPARTMENTS = new Set([
  "it software department",
]);

const DASHBOARD_ONLY_ROLES = new Set([
  "business head",
  "bh",
  "state head",
  "sh",
]);

export function isActiveAccount(profile) {
  return profile?.isActive === true;
}

export function isDashboardOnlyRole(profile) {
  if (!profile) return false;
  if (profile.isSuperuser === true) return false;
  if (profile.isDashboardOnly === true) return true;
  const roleNames = Array.isArray(profile.roles)
    ? profile.roles.map((r) => (typeof r === "string" ? r : r?.name || ""))
    : profile.role
      ? String(profile.role).split(",")
      : [];
  return roleNames.some((name) =>
    DASHBOARD_ONLY_ROLES.has(String(name).trim().toLowerCase()),
  );
}

export function isDashboardOnlyAccount(profile) {
  if (!profile) return false;
  if (profile.isSuperuser === true) return false;
  return profile.userType === "branch" || isDashboardOnlyRole(profile);
}

export function isItSoftwareDepartment(profile) {
  if (!isActiveAccount(profile) || isDashboardOnlyAccount(profile)) {
    return false;
  }
  if (profile?.isSuperuser === true) return true;
  const department = (profile?.department || "").trim().toLowerCase();
  return (
    profile?.departmentStatus === "active" &&
    IT_SOFTWARE_DEPARTMENTS.has(department)
  );
}

export function canResetUserPassword(profile) {
  if (!isActiveAccount(profile) || isDashboardOnlyAccount(profile)) {
    return false;
  }
  const department = (profile?.department || "").trim().toLowerCase();
  return (
    profile?.departmentStatus === "active" &&
    IT_SOFTWARE_DEPARTMENTS.has(department)
  );
}

export function isMenuEnabled(profile, key) {
  if (!profile) return false;
  if (profile.isSuperuser === true) return true;
  if (!Array.isArray(profile.allowedMenus)) return true;
  return profile.allowedMenus.includes(key);
}

export function hasMenuAccess(profile, key) {
  if (!isActiveAccount(profile)) return false;
  if (profile?.isSuperuser === true) return true;
  if (profile?.userType === "branch") return key === "dashboard";
  if (Array.isArray(profile?.allowedMenus)) {
    return profile.allowedMenus.includes(key);
  }
  if (isDashboardOnlyAccount(profile)) return key === "dashboard";
  return true;
}

export function canAccessMenuBuilder(profile) {
  if (!canManageDirectory(profile) || !isItSoftwareDepartment(profile)) {
    return false;
  }
  if (profile?.isSuperuser === true) return true;
  return isMenuEnabled(profile, "menu_builder");
}

export function canManageDirectory(profile) {
  return isActiveAccount(profile) && !isDashboardOnlyAccount(profile);
}

export function canAddUsers(profile) {
  return canManageDirectory(profile) && isItSoftwareDepartment(profile);
}

export function canAddBranches(profile) {
  return canManageDirectory(profile) && isItSoftwareDepartment(profile);
}

export function canManageCatalog(profile) {
  return canManageDirectory(profile) && isItSoftwareDepartment(profile);
}

export function canApproveAccount(profile, account) {
  const isApproved = account.isApproved ?? account.isActive;
  return (
    canManageDirectory(profile) &&
    isItSoftwareDepartment(profile) &&
    profile.id !== account.createdById &&
    profile.id !== account.id &&
    isApproved === false
  );
}

export function canApprovePendingEdit(profile, pendingEdit, account = null) {
  const targetId = account?.id ?? pendingEdit?.targetId;
  if (
    !canManageDirectory(profile) ||
    !isItSoftwareDepartment(profile) ||
    profile.id === pendingEdit.createdById ||
    profile.id === targetId
  ) {
    return false;
  }
  return true;
}

export function canEditUser(profile, user) {
  if (!user || !canManageDirectory(profile)) return false;
  const isApproved = user.isApproved ?? user.isActive;
  const isInactive = (user.status || "active") === "inactive";
  if (
    !isApproved ||
    isInactive ||
    user.pendingEdit ||
    user.id === profile?.id
  ) {
    return false;
  }
  return isItSoftwareDepartment(profile);
}

export function canEditBranch(profile, branch) {
  if (!branch || !canManageDirectory(profile)) return false;
  const isInactive = (branch.status || "active") === "inactive";
  if (isInactive || branch.pendingEdit || branch.id === profile?.id) {
    return false;
  }
  return isItSoftwareDepartment(profile);
}
