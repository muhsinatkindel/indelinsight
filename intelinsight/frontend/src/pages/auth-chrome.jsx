import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, postAuth } from "../authApi.js";
import { canManageDirectory } from "../directory-permissions.js";
import "./auth-chrome.css";

function getAccountInitials(email) {
  if (!email) return "";
  const localPart = email.split("@")[0]?.trim() || "";
  const parts = localPart.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return localPart.slice(0, 2).toUpperCase();
}

function formatHeaderDateTime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours24 = date.getHours();
  const hours = pad(hours24 % 12 || 12);
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const period = hours24 >= 12 ? "PM" : "AM";
  return `${day}-${month}-${year} ${hours}:${minutes}:${seconds} ${period}`;
}

export function AuthHeader({ showAccountMenu = false }) {
  const navigate = useNavigate();
  const accountMenuRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [canViewProfile, setCanViewProfile] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const closeMenuOnOutsideClick = (event) => {
      if (!accountMenuRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const closeMenuOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeMenuOnOutsideClick);
    document.addEventListener("keydown", closeMenuOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeMenuOnOutsideClick);
      document.removeEventListener("keydown", closeMenuOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!showAccountMenu || accountEmail) return undefined;

    let active = true;
    setAccountLoading(true);
    setAccountError("");

    getAuth("access")
      .then((account) => {
        if (active) {
          setAccountEmail(account.email || "");
          setCanViewProfile(canManageDirectory(account));
        }
      })
      .catch((error) => {
        if (active && menuOpen) setAccountError(error.message);
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });

    return () => {
      active = false;
    };
  }, [showAccountMenu, menuOpen, accountEmail]);

  const avatarInitials = getAccountInitials(accountEmail);
  const accountLabel = accountEmail ? accountEmail.split("@")[0] : "";

  const handleSignOut = async () => {
    setLogoutError("");
    try {
      await postAuth("logout", {});
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(error.message);
    }
  };

  return (
    <header className="login-header">
      <div className="login-brand">
        <img
          src="/images/insight_logo2.png"
          alt="INDEL MONEY Logo"
          className="brand-logo"
        />
        <div className="header-datetime" aria-live="off">
          <span
            className="material-symbols-outlined header-datetime-icon"
            aria-hidden="true"
          >
            calendar_month
          </span>
          <span>{formatHeaderDateTime(now)}</span>
        </div>
      </div>
      {showAccountMenu && (
        <div className="account-menu" ref={accountMenuRef}>
          <button
            type="button"
            className="account-menu-trigger"
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((isOpen) => !isOpen);
              setLogoutError("");
            }}
          >
            <span className="account-avatar" aria-hidden="true">
              {avatarInitials ? (
                <span>{avatarInitials}</span>
              ) : (
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 12a4.25 4.25 0 1 0 0-8.5A4.25 4.25 0 0 0 12 12Zm0 2c-3.87 0-7 2.01-7 4.5 0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5 0-2.49-3.13-4.5-7-4.5Z" />
                </svg>
              )}
              <span className="account-avatar-status" />
            </span>
            {accountLabel && (
              <span className="account-menu-label">{accountLabel}</span>
            )}
            <svg
              className={`account-menu-chevron ${menuOpen ? "is-open" : ""}`}
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 8 4 4 4-4" />
            </svg>
          </button>
          {menuOpen && (
            <div className="account-menu-popup" role="menu">
              <div className="account-menu-identity" role="presentation">
                <span className="account-menu-identity-avatar" aria-hidden="true">
                  {avatarInitials || "IN"}
                </span>
                <div className="account-menu-identity-text">
                  <span className="account-menu-signed-in">Signed in</span>
                  {accountLoading ? (
                    <p className="account-menu-email">Loading account...</p>
                  ) : accountError ? (
                    <p className="account-menu-error" role="alert">
                      {accountError}
                    </p>
                  ) : (
                    <p className="account-menu-email">
                      {accountEmail || "Email unavailable"}
                    </p>
                  )}
                </div>
              </div>
              <div className="account-menu-actions">
                {canViewProfile && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/profile");
                    }}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      person
                    </span>
                    <span>View profile</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="is-signout"
                  onClick={handleSignOut}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    logout
                  </span>
                  <span>Sign out</span>
                </button>
              </div>
              {logoutError && (
                <p className="account-menu-error" role="alert">
                  {logoutError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </header>
  );
}

export function AppFooter({ className = "" }) {
  return (
    <footer className={`app-footer ${className}`.trim()}>
      © 2026 Indel Insight | Designed And Developed By INDEL IT
    </footer>
  );
}
