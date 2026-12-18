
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
import { getAuth } from './authApi.js'
import { canManageDirectory } from './directory-permissions.js'

const pageTitles = {
  '/login': 'Sign in | INDEL Insight',
  '/forgot-password': 'Reset password | INDEL Insight',
  '/register': 'User registration | INDEL Insight',
  '/register/user': 'User registration | INDEL Insight',
  '/register/branch': 'Branch registration | INDEL Insight',
  '/dashboard': 'Dashboard | INDEL Insight',
  '/profile': 'View/edit profile | INDEL Insight',
  '/departments': 'Departments | INDEL Insight',
  '/roles': 'Roles | INDEL Insight',
  '/users': 'Users | INDEL Insight',
  '/users/active': 'Active Users | INDEL Insight',
  '/users/pending': 'Pending Users | INDEL Insight',
  '/branches': 'Branches | INDEL Insight',
  '/branches/active': 'Active Branches | INDEL Insight',
  '/branches/pending': 'Pending Branches | INDEL Insight',
}

function AuthenticatedOnly({ children }) {
  const [access, setAccess] = useState('checking')

  useEffect(() => {
    let active = true

    getAuth('access')
      .then((profile) => {
        if (active) {
          setAccess(canManageDirectory(profile) ? 'allowed' : 'denied')
        }
      })
      .catch(() => {
        if (active) setAccess('sign-in')
      })

    return () => {
      active = false
    }
  }, [])

  if (access === 'checking') {
    return <p role="status">Checking access...</p>
  }

  if (access === 'allowed') return children

  return (
    <Navigate
      to={access === 'sign-in' ? '/login' : '/users'}
      replace
    />
  )
}

function PageTitle() {
  const location = useLocation()

  useEffect(() => {
    document.title =
      pageTitles[location.pathname] || 'INDEL Insight'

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
          element={<Navigate to="/users/active" replace />}
        />
        <Route
          path="/users/active"
          element={<DirectoryManagement type="users" userStatus="active" />}
        />
        <Route
          path="/users/pending"
          element={<DirectoryManagement type="users" userStatus="pending" />}
        />
        <Route
          path="/branches"
          element={<Navigate to="/branches/active" replace />}
        />
        <Route
          path="/branches/active"
          element={
            <DirectoryManagement type="branches" branchStatus="active" />
          }
        />
        <Route
          path="/branches/pending"
          element={
            <DirectoryManagement type="branches" branchStatus="pending" />
          }
        />
        <Route
          path="/departments"
          element={<CatalogManagement type="departments" />}
        />
        <Route path="/roles" element={<CatalogManagement type="roles" />} />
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
