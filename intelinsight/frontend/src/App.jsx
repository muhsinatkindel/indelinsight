
import React, { useEffect, useState } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom'

import Login from './pages/login.jsx'
import UserRegister from './pages/user_register.jsx'
import BranchRegister from './pages/branch_register.jsx'
import ForgotPassword from './pages/forgot-password.jsx'
import Dashboard from './pages/dashboard.jsx'
import Profile from './pages/profile.jsx'
import CatalogManagement from './pages/catalog-management.jsx'
import DirectoryManagement from './pages/directory-management.jsx'
import BranchDetails from './pages/branch-details.jsx'
import ResetUserPassword from './pages/reset-user-password.jsx'
import MenuBuilder from './pages/menu-builder.jsx'
import { getAuth } from './authApi.js'
import {
  canManageDirectory,
  hasMenuAccess,
} from './directory-permissions.js'

const pageTitles = {
  '/login': 'Sign in | INDEL Insight',
  '/forgot-password': 'Reset password | INDEL Insight',
  '/register': 'User registration | INDEL Insight',
  '/register/user': 'User registration | INDEL Insight',
  '/register/branch': 'Branch registration | INDEL Insight',
  '/dashboard': 'Dashboard | INDEL Insight',
  '/profile': 'View profile | INDEL Insight',
  '/departments': 'Departments | INDEL Insight',
  '/roles': 'Roles | INDEL Insight',
  '/workstreams': 'Workstreams | INDEL Insight',
  '/menu-builder': 'Menu Builder | INDEL Insight',
  '/reset-password': 'Reset User Password | INDEL Insight',
  '/users': 'Users List | INDEL Insight',
  '/users/active': 'Users List | INDEL Insight',
  '/users/pending': 'Users List | INDEL Insight',
  '/branches': 'Branch List | INDEL Insight',
  '/branches/active': 'Branch List | INDEL Insight',
  '/branches/pending': 'Branch List | INDEL Insight',
  '/approvals/users': 'Users List | INDEL Insight',
  '/approvals/branches': 'Branch List | INDEL Insight',
}

function AuthenticatedOnly({ children, menuKey = null }) {
  const [access, setAccess] = useState('checking')

  useEffect(() => {
    let active = true

    getAuth('access')
      .then((profile) => {
        if (active) {
          const allowed = menuKey
            ? hasMenuAccess(profile, menuKey)
            : canManageDirectory(profile)
          setAccess(allowed ? 'allowed' : 'denied')
        }
      })
      .catch(() => {
        if (active) setAccess('sign-in')
      })

    return () => {
      active = false
    }
  }, [menuKey])

  if (access === 'checking') {
    return <p role="status">Checking access...</p>
  }

  if (access === 'allowed') return children

  return (
    <Navigate
      to={access === 'sign-in' ? '/login' : '/dashboard'}
      replace
    />
  )
}

function PageTitle() {
  const location = useLocation()

  useEffect(() => {
    document.title =
      pageTitles[location.pathname] ||
      (location.pathname.startsWith('/branches/')
        ? 'Branch Details | INDEL Insight'
        : 'INDEL Insight')

    let favicon = document.querySelector('link[rel="icon"]')
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.appendChild(favicon)
    }
    favicon.type = 'image/png'
    favicon.href = '/images/insight_logo.png'
  }, [location.pathname])

  return null
}

function AppRoutes() {
  return (
    <>
      <PageTitle />
      <Routes>

        {/* Default Route */}
        <Route path="/" element={<Navigate to="/login" replace />} />

        {/* Login */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Registration */}
        <Route
          path="/register"
          element={
            <AuthenticatedOnly>
              <UserRegister />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/register/user"
          element={
            <AuthenticatedOnly>
              <UserRegister />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/register/branch"
          element={
            <AuthenticatedOnly>
              <BranchRegister />
            </AuthenticatedOnly>
          }
        />

        {/* Dashboard */}
        <Route path="/dashboard" element={<Dashboard />} />
        <Route
          path="/users"
          element={
            <AuthenticatedOnly menuKey="users_list">
              <DirectoryManagement type="users" />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/users/active"
          element={<Navigate to="/users" replace />}
        />
        <Route
          path="/users/pending"
          element={<Navigate to="/users" replace />}
        />
        <Route
          path="/branches"
          element={
            <AuthenticatedOnly menuKey="branches_list">
              <DirectoryManagement type="branches" />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/branches/:branchId"
          element={
            <AuthenticatedOnly menuKey="branches_list">
              <BranchDetails />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/branches/active"
          element={<Navigate to="/branches" replace />}
        />
        <Route
          path="/branches/pending"
          element={<Navigate to="/branches" replace />}
        />
        <Route
          path="/approvals/users"
          element={<Navigate to="/users" replace />}
        />
        <Route
          path="/approvals/branches"
          element={<Navigate to="/branches" replace />}
        />
        <Route
          path="/departments"
          element={
            <AuthenticatedOnly menuKey="departments">
              <CatalogManagement type="departments" />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/roles"
          element={
            <AuthenticatedOnly menuKey="roles">
              <CatalogManagement type="roles" />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/workstreams"
          element={
            <AuthenticatedOnly menuKey="workstreams">
              <CatalogManagement type="workstreams" />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/menu-builder"
          element={
            <AuthenticatedOnly>
              <MenuBuilder />
            </AuthenticatedOnly>
          }
        />
        <Route
          path="/reset-password"
          element={
            <AuthenticatedOnly>
              <ResetUserPassword />
            </AuthenticatedOnly>
          }
        />
        <Route path="/profile" element={<Profile />} />

        {/* Invalid Routes */}
        <Route path="*" element={<Navigate to="/login" replace />} />

      </Routes>
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

export default App
