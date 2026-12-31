from django.urls import path
from . import views

urlpatterns = [
    path('csrf/', views.csrf_token, name='csrf-token'),
    path(
        'registration-options/',
        views.registration_options,
        name='registration-options',
    ),
    path('access/', views.account_access, name='account-access'),
    path('departments/', views.manage_departments, name='departments'),
    path(
        'departments/<int:department_id>/',
        views.edit_department,
        name='edit-department',
    ),
    path(
        'departments/<int:department_id>/status/',
        views.toggle_department_status,
        name='department-status',
    ),
    path('roles/', views.manage_roles, name='roles'),
    path(
        'roles/<int:role_id>/',
        views.edit_role,
        name='edit-role',
    ),
    path(
        'roles/<int:role_id>/status/',
        views.toggle_role_status,
        name='role-status',
    ),
    path('workstreams/', views.manage_workstreams, name='workstreams'),
    path('menu-builder/', views.menu_builder_overview, name='menu-builder'),
    path(
        'menu-builder/<int:role_id>/',
        views.update_role_menu_permissions,
        name='update-role-menu-permissions',
    ),
    path(
        'workstreams/<int:workstream_id>/',
        views.edit_workstream,
        name='edit-workstream',
    ),
    path(
        'workstreams/<int:workstream_id>/status/',
        views.toggle_workstream_status,
        name='workstream-status',
    ),
    path(
        'pending-edits/<int:edit_id>/approve/',
        views.approve_pending_edit,
        name='approve-pending-edit',
    ),
    path('users/', views.list_users, name='users'),
    path(
        'users/reset-password/',
        views.admin_reset_user_password,
        name='admin-reset-user-password',
    ),
    path(
        'users/<int:user_id>/approve/',
        views.approve_user,
        name='approve-user',
    ),
    path(
        'users/<int:user_id>/status/',
        views.toggle_user_status,
        name='user-status',
    ),
    path(
        'users/<int:user_id>/assign-branch/',
        views.assign_branch_to_user,
        name='assign-branch-to-user',
    ),
    path('users/<int:user_id>/', views.edit_user, name='edit-user'),
    path('branches/', views.list_branches, name='branches'),
    path(
        'branches/<int:branch_id>/approve/',
        views.approve_branch,
        name='approve-branch',
    ),
    path(
        'branches/<int:branch_id>/status/',
        views.toggle_branch_status,
        name='branch-status',
    ),
    path(
        'branches/<int:branch_id>/',
        views.edit_branch,
        name='edit-branch',
    ),
    path('register/user/', views.register_user, name='register-user'),
    path(
        'register/branch/validate/',
        views.validate_branch_registration,
        name='validate-branch-registration',
    ),
    path('register/branch/', views.register_branch, name='register-branch'),
    path('login/', views.login_user, name='login'),
    path('logout/', views.logout_user, name='logout'),
    path('profile/', views.account_profile, name='account-profile'),
    path(
        'password/first-login-update/',
        views.first_login_password_update,
        name='first-login-password-update',
    ),
    path(
        'password-reset/request/',
        views.request_password_reset,
        name='password-reset-request',
    ),
    path(
        'password-reset/verify/',
        views.verify_password_reset_otp,
        name='password-reset-verify',
    ),
    path(
        'password-reset/complete/',
        views.complete_password_reset,
        name='password-reset-complete',
    ),
]