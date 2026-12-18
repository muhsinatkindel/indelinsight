export function isActiveAccount(profile) {
  return profile?.isActive === true;
}

export function canManageDirectory(profile) {
  return (
    isActiveAccount(profile) &&
    (profile?.isSuperuser === true || profile?.userType !== "branch")
  );
}

export function canApproveAccount(profile, account) {
  return (
    canManageDirectory(profile) &&
    profile.id !== account.createdById &&
    profile.id !== account.id &&
    account.isActive === false
  );
}

export function canApprovePendingEdit(profile, pendingEdit) {
  return (
    canManageDirectory(profile) &&
    profile.id !== pendingEdit.createdById
  );
}
