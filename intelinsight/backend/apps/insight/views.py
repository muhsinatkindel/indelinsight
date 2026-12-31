import logging
import json
import re
import secrets
import smtplib
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.db.models import Case, F, IntegerField, Q, Value, When
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import (
    require_GET,
    require_http_methods,
    require_POST,
)

from .models import (
    BranchProfile,
    Department,
    PendingEdit,
    PasswordResetChallenge,
    Role,
    RoleMenuPermission,
    State,
    User,
    UserProfile,
    Workstream,
)

from django.contrib.auth import (
    authenticate,
    login,
    logout,
    update_session_auth_hash,
)

logger = logging.getLogger(__name__)
PASSWORD_RESET_MESSAGE = (
    'If an active account with that email exists, a verification code has been sent.'
)
IT_SOFTWARE_DEPARTMENT_NAMES = {
    'it software department',
}

DASHBOARD_ONLY_ROLE_NAMES = {
    'business head',
    'bh',
    'state head',
    'sh',
}

ASSIGNED_BRANCH_FIELD_KEYS = {
    'areaManager',
    'seniorRegionalManager',
    'regionalManager',
    'stateHead',
    'businessHead',
    'operationsHead',
    'stateOperationManager',
}

ASSIGNED_BRANCH_ROLE_NAMES = {
    'area manager',
    'am',
    'senior regional manager',
    'srm',
    'regional manager',
    'rm',
    'state head',
    'sh',
    'business head',
    'bh',
    'operations head',
    'opsh',
    'state operation manager',
    'stops',
}

MENU_OPTIONS = (
    {
        'key': 'dashboard',
        'label': 'Dashboard',
        'group': 'Main Menu',
        'icon': 'dashboard',
        'description': 'View the organization overview dashboard.',
    },
    {
        'key': 'menu_builder',
        'label': 'Menu Builder',
        'group': 'Main Menu',
        'icon': 'widgets',
        'description': 'Configure sidebar access per role.',
        'note': 'Applies to IT Software Department / superuser accounts.',
    },
    {
        'key': 'settings',
        'label': 'Settings',
        'group': 'Settings',
        'icon': 'settings',
        'description': 'Show the Settings menu group in the sidebar.',
    },
    {
        'key': 'users_add',
        'label': 'Add New User',
        'group': 'Users',
        'parent': 'settings',
        'icon': 'person_add',
        'description': 'Access the user registration form.',
        'note': 'Write actions still require IT Software Department.',
    },
    {
        'key': 'users_list',
        'label': 'Users List',
        'group': 'Users',
        'parent': 'settings',
        'icon': 'format_list_bulleted',
        'description': 'View the users directory and assigned branches.',
    },
    {
        'key': 'branches_add',
        'label': 'Add New Branch',
        'group': 'Branches',
        'parent': 'settings',
        'icon': 'add_business',
        'description': 'Access the branch registration form.',
        'note': 'Write actions still require IT Software Department.',
    },
    {
        'key': 'branches_list',
        'label': 'Branch List',
        'group': 'Branches',
        'parent': 'settings',
        'icon': 'format_list_bulleted',
        'description': 'View the branches directory and branch details.',
    },
    {
        'key': 'departments',
        'label': 'Departments',
        'group': 'Organization',
        'parent': 'settings',
        'icon': 'apartment',
        'description': 'View and manage departments.',
    },
    {
        'key': 'roles',
        'label': 'Roles',
        'group': 'Organization',
        'parent': 'settings',
        'icon': 'badge',
        'description': 'View and manage roles.',
    },
    {
        'key': 'workstreams',
        'label': 'Workstreams',
        'group': 'Organization',
        'parent': 'settings',
        'icon': 'account_tree',
        'description': 'View and manage workstreams.',
    },
    {
        'key': 'reset_password',
        'label': 'Reset Password',
        'group': 'Organization',
        'parent': 'settings',
        'icon': 'lock_reset',
        'description': 'Reset another user account password.',
        'note': 'Applies to IT Software Department staff only.',
    },
)

ALL_MENU_KEYS = {option['key'] for option in MENU_OPTIONS}
SETTINGS_CHILD_MENU_KEYS = {
    option['key'] for option in MENU_OPTIONS if option.get('parent') == 'settings'
}


def _default_menus_for_role(role):
    if role is not None and role.name.strip().lower() in DASHBOARD_ONLY_ROLE_NAMES:
        return ['dashboard']
    return [option['key'] for option in MENU_OPTIONS]


def _allowed_menus_for_user(user):
    if not user or not user.is_authenticated or not user.is_active:
        return None
    if user.is_superuser:
        return None
    profile = (
        UserProfile.objects
        .select_related('role')
        .prefetch_related('roles')
        .filter(user=user)
        .first()
    )
    if profile is None:
        return None
    active_roles = _active_user_roles(profile)
    if not active_roles:
        return None
    permissions = RoleMenuPermission.objects.filter(
        role_id__in=[role.pk for role in active_roles],
    )
    if not permissions.exists():
        return None
    allowed = set()
    for perm in permissions:
        raw_keys = perm.enabled_menus if isinstance(perm.enabled_menus, list) else []
        for key in raw_keys:
            if key in ALL_MENU_KEYS:
                allowed.add(key)
    if allowed & SETTINGS_CHILD_MENU_KEYS:
        allowed.add('settings')
    return sorted(allowed)


def _is_dashboard_only_role(user):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.is_superuser:
        return False
    profile = (
        UserProfile.objects
        .select_related('role')
        .prefetch_related('roles')
        .filter(user=user)
        .first()
    )
    if profile is None:
        return False
    return any(
        role.name.strip().lower() in DASHBOARD_ONLY_ROLE_NAMES
        for role in _active_user_roles(profile)
    )


def _is_dashboard_only_user(user):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.is_superuser:
        return False
    return user.user_type == 'branch' or _is_dashboard_only_role(user)


def _is_it_software_user(user):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.is_superuser:
        return True
    if _is_dashboard_only_user(user):
        return False
    profile = getattr(user, 'user_profile', None)
    if profile is None or profile.department is None:
        return False
    return (
        profile.department.status == 'active'
        and profile.department.name.strip().lower() in IT_SOFTWARE_DEPARTMENT_NAMES
    )


def _it_software_branch_error(message):
    return JsonResponse({'error': message}, status=403)

BRANCH_MAPPING_FIELDS = (
    ('businessHead', 'business_head', 'Business Head', 'BH - Business Head', 'BH'),
    ('stateHead', 'state_head', 'State Head', 'SH - State Head', 'SH'),
    (
        'seniorRegionalManager',
        'senior_regional_manager',
        'Senior Regional Manager',
        'SRM - Senior Regional Manager',
        'SRM',
    ),
    (
        'regionalManager',
        'regional_manager',
        'Regional Manager',
        'RM - Regional Manager',
        'RM',
    ),
    ('areaManager', 'area_manager', 'Area Manager', 'AM - Area Manager', 'AM'),
    (
        'operationsHead',
        'operations_head',
        'Operations Head',
        'OPSH - Operations Head',
        'OPSH',
    ),
    (
        'generalManager',
        'general_manager',
        'General Manager',
        'GM - General Manager',
        'GM',
    ),
    (
        'stateOperationManager',
        'state_operation_manager',
        'State Operation Manager',
        'STOPS - State Operation Manager',
        'STOPS',
    ),
    (
        'zonalOperationManager',
        'zonal_operation_manager',
        'Zonal Operation Manager',
        'ZOM - Zonal Operation Manager',
        'ZOM',
    ),
    (
        'areaOperationManager',
        'area_operation_manager',
        'Area Operation Manager',
        'AOM - Area Operation Manager',
        'AOM',
    ),
    (
        'regionalAdmin',
        'regional_admin',
        'Regional Admin',
        'RGAD - Regional Admin',
        'RGAD',
    ),
    (
        'infraAdmin',
        'infra_admin',
        'Infra Admin',
        'INFAD - Infra Admin',
        'INFAD',
    ),
    (
        'itNetworkSupport',
        'it_network_support',
        'IT Network Support',
        'ITSUP - IT Network Support',
        'ITSUP',
    ),
)


def _user_display_name(user):
    if user is None:
        return ''
    profile = getattr(user, 'user_profile', None)
    if profile and profile.name:
        return profile.name
    return user.email


def _active_user_roles(profile):
    if profile is None:
        return []
    assigned = [
        role for role in profile.roles.all() if role.status == 'active'
    ]
    if assigned:
        return sorted(assigned, key=lambda r: r.name.lower())
    if profile.role and profile.role.status == 'active':
        return [profile.role]
    return []


def _parse_active_roles(data):
    raw_roles = data.get('roles')
    raw_items = None
    if raw_roles is not None:
        if not isinstance(raw_roles, list):
            return None, _validation_error_response(
                {'role': 'Roles must be provided as a list.'}
            )
        raw_items = raw_roles
    else:
        single_role = data.get('role')
        raw_items = [single_role] if single_role not in (None, '') else []

    role_ids = []
    seen = set()
    for raw in raw_items:
        if isinstance(raw, bool) or not isinstance(raw, (str, int)):
            return None, _validation_error_response(
                {'role': 'Select valid active roles.'}
            )
        text = str(raw).strip()
        if not text:
            continue
        try:
            role_id = int(text)
        except (TypeError, ValueError):
            return None, _validation_error_response(
                {'role': 'Select valid active roles.'}
            )
        if role_id < 1:
            return None, _validation_error_response(
                {'role': 'Select valid active roles.'}
            )
        if role_id not in seen:
            seen.add(role_id)
            role_ids.append(role_id)

    if not role_ids:
        return None, _validation_error_response(
            {'role': 'Select at least one role.'}
        )

    roles_by_id = {
        role.pk: role
        for role in Role.objects.filter(pk__in=role_ids, status='active')
    }
    if len(roles_by_id) != len(role_ids):
        return None, _validation_error_response(
            {'role': 'Select valid active roles.'}
        )

    return [roles_by_id[role_id] for role_id in role_ids], None


def _resolve_state(data, required=False):
    raw = data.get('state', '')
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        if required:
            return None, JsonResponse(
                {'error': 'Select a state.', 'field': 'state'},
                status=400,
            )
        return None, None
    if isinstance(raw, bool) or not isinstance(raw, (str, int)):
        return None, JsonResponse(
            {'error': 'Select a valid state.', 'field': 'state'},
            status=400,
        )
    try:
        state_id = int(str(raw).strip())
    except (TypeError, ValueError):
        return None, JsonResponse(
            {'error': 'Select a valid state.', 'field': 'state'},
            status=400,
        )
    state = State.objects.filter(pk=state_id).first()
    if state is None:
        return None, JsonResponse(
            {'error': 'Select a valid state.', 'field': 'state'},
            status=400,
        )
    return state, None


def _branch_mapping_candidates(role_name, short_label=''):
    name_match = Q(name__iexact=role_name)
    if short_label:
        name_match |= Q(name__iexact=short_label)
    matching_roles = Role.objects.filter(name_match, status='active')
    return UserProfile.objects.filter(
        Q(roles__in=matching_roles) | Q(role__in=matching_roles),
        user__is_active=True,
        user__is_approved=True,
        user__status='active',
    ).exclude(
        user__user_type='branch',
    ).select_related('user').distinct().order_by('name')


def _branch_mapping_options():
    return {
        payload_key: [
            {
                'id': profile.user_id,
                'name': profile.name,
                'employeeCode': profile.employee_code,
                'email': profile.user.email,
            }
            for profile in _branch_mapping_candidates(role_name, short_label)
        ]
        for payload_key, _attr, role_name, _label, short_label in BRANCH_MAPPING_FIELDS
    }


def _resolve_branch_mapping_users(data, only_present=False):
    resolved = {}
    errors = {}
    for payload_key, model_attr, role_name, _label, short_label in BRANCH_MAPPING_FIELDS:
        if only_present and payload_key not in data:
            continue
        raw = data.get(payload_key, '')
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            resolved[payload_key] = (model_attr, None, role_name, short_label)
            continue
        if isinstance(raw, bool) or not isinstance(raw, (str, int)):
            errors[payload_key] = f'Select a valid active {role_name} ({short_label}).'
            continue
        try:
            user_id = int(str(raw).strip())
        except (TypeError, ValueError):
            errors[payload_key] = f'Select a valid active {role_name} ({short_label}).'
            continue
        if user_id < 1:
            errors[payload_key] = f'Select a valid active {role_name} ({short_label}).'
            continue
        candidate = _branch_mapping_candidates(role_name, short_label).filter(
            user_id=user_id,
        ).first()
        if candidate is None:
            errors[payload_key] = f'Select a valid active {role_name} ({short_label}).'
            continue
        resolved[payload_key] = (model_attr, candidate.user, role_name, short_label)

    if errors:
        first_field, first_error = next(iter(errors.items()))
        return None, JsonResponse(
            {
                'error': first_error,
                'field': first_field,
                'fieldErrors': errors,
            },
            status=400,
        )
    return resolved, None


def _branch_mapping_data(profile):
    data = {}
    for payload_key, model_attr, _role_name, _label, _short in BRANCH_MAPPING_FIELDS:
        assigned_user = getattr(profile, model_attr, None)
        data[f'{payload_key}Id'] = getattr(profile, f'{model_attr}_id', None)
        data[payload_key] = _user_display_name(assigned_user)
    return data


def _json_data(request):
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _required_values(data, names):
    return {
        name: data.get(name, '').strip()
        if isinstance(data.get(name, ''), str)
        else ''
        for name in names
    }


def _catalog_id_value(data, name):
    value = data.get(name, '')
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        return ''
    return str(value).strip()


def _active_catalog_item(model, value):
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        return None
    try:
        item_id = int(value)
    except (TypeError, ValueError):
        return None
    if item_id < 1:
        return None
    return model.objects.filter(pk=item_id, status='active').first()


def _directory_access_error(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in to view users and branches.'},
            status=401,
        )
    if _is_dashboard_only_user(request.user):
        return JsonResponse(
            {
                'error': 'Branch, Business Head, and State Head accounts can only access the dashboard.',
            },
            status=403,
        )
    return None


def _menu_or_directory_access_error(request, *menu_keys):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in to view users and branches.'},
            status=401,
        )
    if request.user.is_superuser:
        return None
    if request.user.user_type == 'branch':
        return JsonResponse(
            {'error': 'Branch accounts can only access the dashboard.'},
            status=403,
        )
    allowed_menus = _allowed_menus_for_user(request.user)
    if allowed_menus is not None:
        if any(key in allowed_menus for key in menu_keys):
            return None
        return JsonResponse(
            {'error': 'You do not have permission to access this section.'},
            status=403,
        )
    return _directory_access_error(request)


def _directory_write_access_error(request, action='modify entries'):
    access_error = _directory_access_error(request)
    if access_error:
        return access_error
    if _is_dashboard_only_user(request.user):
        return JsonResponse(
            {
                'error': (
                    'Branch, Business Head, and State Head accounts have view-only access and cannot '
                    f'{action}.'
                ),
            },
            status=403,
        )
    return None


def _it_software_write_access_error(request, action='modify entries'):
    access_error = _directory_write_access_error(request, action)
    if access_error:
        return access_error
    if not _is_it_software_user(request.user):
        return _it_software_branch_error(
            f'Only active users in the IT Software Department can {action}.'
        )
    return None


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({'csrfToken': get_token(request)})


@require_GET
def registration_options(request):
    access_error = _menu_or_directory_access_error(
        request,
        'users_list',
        'users_add',
        'branches_list',
        'branches_add',
        'departments',
        'roles',
        'workstreams',
    )
    if access_error:
        return access_error
    return JsonResponse({
        'roles': list(
            Role.objects.filter(status='active').values('id', 'name')
        ),
        'departments': list(
            Department.objects.filter(status='active').values('id', 'name')
        ),
        'states': list(
            State.objects.values('id', 'name')
        ),
        'branchMappingOptions': _branch_mapping_options(),
    })


@require_GET
def account_access(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in to view account access.'},
            status=401,
        )

    user_profile = UserProfile.objects.filter(user=request.user).first()
    branch_profile = BranchProfile.objects.filter(user=request.user).first()
    profile_type = (
        'user' if user_profile else 'branch' if branch_profile else None
    )

    active_roles = _active_user_roles(user_profile)
    active_department = (
        user_profile.department
        if user_profile
        and user_profile.department
        and user_profile.department.status == 'active'
        else None
    )

    return JsonResponse({
        'id': request.user.pk,
        'email': request.user.email,
        'name': (
            user_profile.name
            if user_profile
            else branch_profile.name if branch_profile else ''
        ),
        'isActive': request.user.is_active,
        'isSuperuser': request.user.is_superuser,
        'mustChangePassword': request.user.must_change_password,
        'isDashboardOnly': _is_dashboard_only_user(request.user),
        'allowedMenus': _allowed_menus_for_user(request.user),
        'userType': request.user.user_type,
        'profileType': profile_type,
        'role': ', '.join(r.name for r in active_roles),
        'roles': [r.name for r in active_roles],
        'roleIds': [r.pk for r in active_roles],
        'roleStatus': (
            'active'
            if active_roles
            else (
                user_profile.role.status
                if user_profile and user_profile.role
                else ''
            )
        ),
        'department': active_department.name if active_department else '',
        'departmentStatus': (
            user_profile.department.status
            if user_profile and user_profile.department
            else ''
        ),
    })


def _pending_edit_data(edit):
    if edit is None:
        return None
    return {
        'id': edit.pk,
        'targetId': edit.target_id,
        'createdById': edit.created_by_id,
        'createdBy': edit.created_by.email if edit.created_by_id else '',
        'createdAt': edit.created_at.isoformat(),
        'approvedById': edit.approved_by_id,
        'approvedBy': edit.approved_by.email if edit.approved_by_id else '',
        'approvedAt': edit.approved_at.isoformat() if edit.approved_at else '',
        'displayChanges': edit.display_changes,
    }


def _pending_edits_for(target_type, target_ids):
    edits = PendingEdit.objects.filter(
        target_type=target_type,
        target_id__in=target_ids,
        status='pending',
    ).select_related('created_by', 'approved_by')
    return {edit.target_id: edit for edit in edits}


def _latest_approved_edits_for(target_type, target_ids):
    edits = PendingEdit.objects.filter(
        target_type=target_type,
        target_id__in=target_ids,
        status='approved',
    ).select_related('created_by', 'approved_by').order_by(
        '-approved_at',
        '-id',
    )
    latest = {}
    for edit in edits:
        if edit.target_id not in latest:
            latest[edit.target_id] = edit
    return latest


def _stage_edit(request, target_type, target_id, changes, display_changes, label):
    try:
        with transaction.atomic():
            edit = PendingEdit.objects.create(
                target_type=target_type,
                target_id=target_id,
                changes=changes,
                display_changes=display_changes,
                created_by=request.user,
            )
    except IntegrityError:
        return JsonResponse(
            {'error': 'An edit is already awaiting approval for this record.'},
            status=409,
        )

    return JsonResponse(
        {
            'message': f'{label} changes submitted for approval.',
            'pendingEdit': _pending_edit_data(edit),
        },
        status=202,
    )


def _catalog_item_data(item):
    return {
        'id': item.pk,
        'name': item.name,
        'createdById': item.created_by_id,
        'createdBy': item.created_by.email if item.created_by_id else '',
        'createdAt': item.created_at.isoformat(),
        'status': item.status,
    }


def _manage_catalog_items(request, model, label):
    if request.method == 'GET':
        access_error = _menu_or_directory_access_error(
            request,
            f'{label.lower()}s',
        )
    else:
        access_error = _directory_access_error(request)
    if access_error:
        return access_error

    if request.method == 'GET':
        catalog_items = model.objects.select_related('created_by').annotate(
            is_inactive=Case(
                When(status='inactive', then=Value(1)),
                default=Value(0),
                output_field=IntegerField(),
            ),
        ).order_by(
            'is_inactive',
            '-created_at',
            '-id',
        )
        return JsonResponse({
            'items': [_catalog_item_data(item) for item in catalog_items],
        })

    write_error = _it_software_write_access_error(
        request,
        f'add {label.lower()}s',
    )
    if write_error:
        return write_error

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    name = data.get('name')
    if not isinstance(name, str) or not name.strip():
        return JsonResponse(
            {'error': f'{label} name is required.'},
            status=400,
        )

    name = name.strip()
    max_length = model._meta.get_field('name').max_length
    if len(name) > max_length:
        return JsonResponse(
            {'error': f'{label} name cannot exceed {max_length} characters.'},
            status=400,
        )

    if model.objects.filter(name__iexact=name).exists():
        return JsonResponse(
            {'error': f'This {label.lower()} already exists.'},
            status=409,
        )

    try:
        item = model.objects.create(
            name=name,
            created_by=request.user,
            status='active',
        )
    except IntegrityError:
        return JsonResponse(
            {'error': f'This {label.lower()} already exists.'},
            status=409,
        )

    return JsonResponse(
        {
            'item': _catalog_item_data(item),
            'message': f'{label} added successfully.',
        },
        status=201,
    )


@require_http_methods(['GET', 'POST'])
def manage_departments(request):
    return _manage_catalog_items(request, Department, 'Department')


@require_http_methods(['GET', 'POST'])
def manage_roles(request):
    return _manage_catalog_items(request, Role, 'Role')


@require_http_methods(['GET', 'POST'])
def manage_workstreams(request):
    return _manage_catalog_items(request, Workstream, 'Workstream')


def _edit_catalog_item(request, model, item_id, label):
    access_error = _it_software_write_access_error(
        request,
        f'edit {label.lower()}s',
    )
    if access_error:
        return access_error

    item = get_object_or_404(model, pk=item_id)

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    name = data.get('name')
    if not isinstance(name, str) or not name.strip():
        return JsonResponse(
            {'error': f'{label} name is required.'},
            status=400,
        )
    name = name.strip()
    max_length = model._meta.get_field('name').max_length
    if len(name) > max_length:
        return JsonResponse(
            {'error': f'{label} name cannot exceed {max_length} characters.'},
            status=400,
        )
    if model.objects.filter(name__iexact=name).exclude(pk=item.pk).exists():
        return JsonResponse(
            {'error': f'This {label.lower()} already exists.'},
            status=409,
        )
    if name == item.name:
        return JsonResponse({
            'item': _catalog_item_data(item),
            'message': 'No changes detected.',
        })

    item.name = name
    try:
        item.save(update_fields=['name'])
    except IntegrityError:
        return JsonResponse(
            {'error': f'This {label.lower()} already exists.'},
            status=409,
        )

    return JsonResponse({
        'item': _catalog_item_data(item),
        'message': f'{label} updated successfully.',
    })


@require_http_methods(['PATCH'])
def edit_department(request, department_id):
    return _edit_catalog_item(
        request,
        Department,
        department_id,
        'Department',
    )


@require_http_methods(['PATCH'])
def edit_role(request, role_id):
    return _edit_catalog_item(
        request,
        Role,
        role_id,
        'Role',
    )


@require_http_methods(['PATCH'])
def edit_workstream(request, workstream_id):
    return _edit_catalog_item(
        request,
        Workstream,
        workstream_id,
        'Workstream',
    )


def _parse_requested_status(request):
    data = _json_data(request)
    if data is None:
        return None, JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )
    next_status = data.get('status')
    if not isinstance(next_status, str) or next_status not in {'active', 'inactive'}:
        return None, JsonResponse(
            {'error': "Status must be 'active' or 'inactive'."},
            status=400,
        )
    return next_status, None


def _toggle_catalog_status(request, model, item_id, label):
    access_error = _it_software_write_access_error(
        request,
        f'update {label.lower()} status',
    )
    if access_error:
        return access_error

    item = get_object_or_404(model, pk=item_id)
    next_status, status_error = _parse_requested_status(request)
    if status_error:
        return status_error

    if item.status == next_status:
        return JsonResponse({
            'item': _catalog_item_data(item),
            'message': f'{label} is already {next_status}.',
        })

    item.status = next_status
    item.save(update_fields=['status'])
    return JsonResponse({
        'item': _catalog_item_data(item),
        'message': f'{label} marked as {next_status}.',
    })


@require_http_methods(['PATCH'])
def toggle_department_status(request, department_id):
    return _toggle_catalog_status(
        request,
        Department,
        department_id,
        'Department',
    )


@require_http_methods(['PATCH'])
def toggle_role_status(request, role_id):
    return _toggle_catalog_status(
        request,
        Role,
        role_id,
        'Role',
    )


@require_http_methods(['PATCH'])
def toggle_workstream_status(request, workstream_id):
    return _toggle_catalog_status(
        request,
        Workstream,
        workstream_id,
        'Workstream',
    )


def _assigned_branches_for_users(user_ids):
    if not user_ids:
        return {}
    assigned = {user_id: [] for user_id in user_ids}
    profiles = (
        UserProfile.objects
        .select_related('role')
        .prefetch_related('roles')
        .filter(user_id__in=user_ids)
    )
    eligible_user_ids = {
        profile.user_id
        for profile in profiles
        if any(
            role.name.strip().lower() in ASSIGNED_BRANCH_ROLE_NAMES
            for role in _active_user_roles(profile)
        )
    }
    if not eligible_user_ids:
        return assigned

    allowed_fields = [
        field
        for field in BRANCH_MAPPING_FIELDS
        if field[0] in ASSIGNED_BRANCH_FIELD_KEYS
    ]
    mapping_filter = Q()
    for (
        _payload_key,
        model_attr,
        _role_name,
        _label,
        _short,
    ) in allowed_fields:
        mapping_filter |= Q(**{f'{model_attr}_id__in': eligible_user_ids})

    branches = BranchProfile.objects.filter(
        mapping_filter,
    ).select_related('user').order_by('name')

    for branch in branches:
        roles_by_user = {}
        for (
            _payload_key,
            model_attr,
            role_name,
            _label,
            short_label,
        ) in allowed_fields:
            mapped_id = getattr(branch, f'{model_attr}_id', None)
            if mapped_id in eligible_user_ids:
                roles_by_user.setdefault(mapped_id, []).append({
                    'code': short_label,
                    'role': role_name,
                })
        for mapped_id, roles in roles_by_user.items():
            assigned[mapped_id].append({
                'id': branch.user_id,
                'name': branch.name,
                'branchCode': branch.branch_code,
                'status': branch.user.status,
                'isApproved': branch.user.is_approved,
                'roles': roles,
            })
    return assigned


def _eligible_branch_assignment_fields(profile):
    role_names = {
        role.name.strip().lower()
        for role in _active_user_roles(profile)
    }
    eligible = []
    for field in BRANCH_MAPPING_FIELDS:
        payload_key, _model_attr, role_name, _label, short_label = field
        if payload_key not in ASSIGNED_BRANCH_FIELD_KEYS:
            continue
        if (
            role_name.strip().lower() in role_names
            or short_label.strip().lower() in role_names
        ):
            eligible.append(field)
    return eligible


@require_POST
def assign_branch_to_user(request, user_id):
    access_error = _it_software_write_access_error(request, 'assign branches')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=user_id)
    if user.pk == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot assign branches to your own account.'},
            status=403,
        )
    profile = get_object_or_404(
        UserProfile.objects.select_related('role').prefetch_related('roles'),
        user=user,
    )
    eligible_fields = _eligible_branch_assignment_fields(profile)
    if not eligible_fields:
        return JsonResponse(
            {
                'error': (
                    'Branches can only be assigned to AM, SRM, RM, SH, BH, '
                    'OPSH, and STOPS users.'
                ),
            },
            status=400,
        )

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    raw_branch_id = data.get('branchId')
    try:
        branch_id = int(raw_branch_id)
    except (TypeError, ValueError):
        return JsonResponse(
            {'error': 'Select a valid branch.'},
            status=400,
        )

    raw_role_key = data.get('roleKey')
    selected_field = None
    if isinstance(raw_role_key, str) and raw_role_key.strip():
        requested_key = raw_role_key.strip()
        for field in eligible_fields:
            if field[0] == requested_key:
                selected_field = field
                break
        if selected_field is None:
            return JsonResponse(
                {'error': 'Select a valid designation for this user.'},
                status=400,
            )
    elif len(eligible_fields) == 1:
        selected_field = eligible_fields[0]
    else:
        return JsonResponse(
            {'error': 'Select which designation to assign this branch under.'},
            status=400,
        )

    branch = (
        BranchProfile.objects
        .select_related('user')
        .filter(user_id=branch_id, user__user_type='branch')
        .first()
    )
    if branch is None:
        return JsonResponse({'error': 'Branch not found.'}, status=404)
    if branch.user.status != 'active':
        return JsonResponse(
            {'error': 'Activate this branch before assigning it.'},
            status=409,
        )

    _payload_key, model_attr, _role_name, label, _short_label = selected_field
    current_assignee_id = getattr(branch, f'{model_attr}_id')
    if current_assignee_id == user.pk:
        return JsonResponse({
            'message': f'{branch.name} is already assigned as {label}.',
            'assignedBranches': _assigned_branches_for_users([user.pk]).get(
                user.pk,
                [],
            ),
        })
    if current_assignee_id is not None:
        current_assignee = getattr(branch, model_attr, None)
        assignee_name = _user_display_name(current_assignee) or 'another user'
        return JsonResponse(
            {
                'error': (
                    f'{branch.name} is already assigned to {assignee_name} '
                    f'as {label}.'
                ),
            },
            status=409,
        )

    setattr(branch, model_attr, user)
    branch.save(update_fields=[model_attr])

    return JsonResponse({
        'message': f'{branch.name} assigned as {label}.',
        'assignedBranches': _assigned_branches_for_users([user.pk]).get(
            user.pk,
            [],
        ),
    })


@require_GET
def list_users(request):
    access_error = _menu_or_directory_access_error(request, 'users_list')
    if access_error:
        return access_error

    profiles = list(UserProfile.objects.select_related(
        'user',
        'user__created_by',
        'user__approved_by',
        'role',
        'department',
    ).prefetch_related('roles').annotate(
        is_inactive=Case(
            When(user__status='inactive', then=Value(1)),
            default=Value(0),
            output_field=IntegerField(),
        ),
    ).order_by('is_inactive', '-user__created_at', '-user_id'))
    user_ids = [profile.user_id for profile in profiles]
    pending_edits = _pending_edits_for('user', user_ids)
    latest_approved_edits = _latest_approved_edits_for('user', user_ids)
    include_assigned_branches = _is_it_software_user(request.user)
    assigned_branches = (
        _assigned_branches_for_users(user_ids)
        if include_assigned_branches
        else {}
    )
    items = []
    for profile in profiles:
        active_roles = _active_user_roles(profile)
        items.append({
            'id': profile.user_id,
            'name': profile.name,
            'email': profile.user.email,
            'userType': profile.user.user_type,
            'role': ', '.join(r.name for r in active_roles),
            'roleId': active_roles[0].pk if active_roles else None,
            'roles': [{'id': r.pk, 'name': r.name} for r in active_roles],
            'roleIds': [r.pk for r in active_roles],
            'department': (
                profile.department.name
                if profile.department and profile.department.status == 'active'
                else (
                    'No department'
                    if profile.user.user_type not in {'department', 'super_admin'}
                    else ''
                )
            ),
            'departmentId': (
                profile.department_id
                if profile.department and profile.department.status == 'active'
                else None
            ),
            'officeCode': profile.office_code,
            'employeeCode': profile.employee_code,
            'address': profile.address,
            'phone': profile.phone_number,
            'branchAccess': profile.branch_access,
            'createdById': profile.user.created_by_id,
            'createdBy': (
                profile.user.created_by.email
                if profile.user.created_by_id
                else ''
            ),
            'createdAt': profile.user.created_at.isoformat(),
            'approvedById': profile.user.approved_by_id,
            'approvedBy': (
                profile.user.approved_by.email
                if profile.user.approved_by_id
                else ''
            ),
            'approvedAt': (
                profile.user.approved_at.isoformat()
                if profile.user.approved_at
                else ''
            ),
            'isActive': profile.user.is_active,
            'isApproved': profile.user.is_approved,
            'status': profile.user.status,
            'assignedBranches': assigned_branches.get(profile.user_id, []),
            'pendingEdit': _pending_edit_data(
                pending_edits.get(profile.user_id)
            ),
            'latestEdit': _pending_edit_data(
                latest_approved_edits.get(profile.user_id)
            ),
        })
    return JsonResponse({'items': items})


def _serialize_branch(profile, pending_edit=None, latest_edit=None):
    return {
        'id': profile.user_id,
        'name': profile.name,
        'email': profile.user.email,
        'role': profile.role,
        'branchCode': profile.branch_code,
        'address': profile.address,
        'phone': profile.phone_number,
        'stateId': profile.state_id,
        'state': profile.state.name if profile.state_id else '',
        **_branch_mapping_data(profile),
        'createdById': profile.user.created_by_id,
        'createdBy': (
            profile.user.created_by.email
            if profile.user.created_by_id
            else ''
        ),
        'createdAt': profile.user.created_at.isoformat(),
        'approvedById': profile.user.approved_by_id,
        'approvedBy': (
            profile.user.approved_by.email
            if profile.user.approved_by_id
            else ''
        ),
        'approvedAt': (
            profile.user.approved_at.isoformat()
            if profile.user.approved_at
            else ''
        ),
        'isActive': profile.user.is_active,
        'isApproved': profile.user.is_approved,
        'status': profile.user.status,
        'pendingEdit': _pending_edit_data(pending_edit),
        'latestEdit': _pending_edit_data(latest_edit),
    }


def _branch_queryset():
    return BranchProfile.objects.select_related(
        'user',
        'user__created_by',
        'user__approved_by',
        'state',
        'business_head__user_profile',
        'state_head__user_profile',
        'senior_regional_manager__user_profile',
        'regional_manager__user_profile',
        'area_manager__user_profile',
        'operations_head__user_profile',
        'general_manager__user_profile',
        'state_operation_manager__user_profile',
        'zonal_operation_manager__user_profile',
        'area_operation_manager__user_profile',
        'regional_admin__user_profile',
        'infra_admin__user_profile',
        'it_network_support__user_profile',
    )


@require_GET
def list_branches(request):
    access_error = _menu_or_directory_access_error(request, 'branches_list')
    if access_error:
        return access_error

    profiles = list(_branch_queryset().annotate(
        is_inactive=Case(
            When(user__status='inactive', then=Value(1)),
            default=Value(0),
            output_field=IntegerField(),
        ),
    ).order_by('is_inactive', '-user__created_at', '-user_id'))
    branch_ids = [profile.user_id for profile in profiles]
    pending_edits = _pending_edits_for('branch', branch_ids)
    latest_approved_edits = _latest_approved_edits_for('branch', branch_ids)
    return JsonResponse({
        'items': [
            _serialize_branch(
                profile,
                pending_edits.get(profile.user_id),
                latest_approved_edits.get(profile.user_id),
            )
            for profile in profiles
        ],
    })


def _approval_access_error(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in with an active account to approve entries.'},
            status=401,
        )
    if _is_dashboard_only_user(request.user):
        return JsonResponse(
            {
                'error': (
                    'Branch, Business Head, and State Head accounts have view-only access and cannot '
                    'approve entries.'
                ),
            },
            status=403,
        )
    if not _is_it_software_user(request.user):
        return _it_software_branch_error(
            'Only another active user in the IT Software Department can approve entries.'
        )
    return None


def _edit_conflict(message):
    return JsonResponse({'error': message}, status=409)


def _pending_edit_approval_error(request, edit):
    if not _is_it_software_user(request.user):
        return _it_software_branch_error(
            'Only another active user in the IT Software Department can approve edits.'
        )
    if edit.created_by_id == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot approve an edit that you submitted.'},
            status=403,
        )
    if (
        edit.target_type in {'user', 'branch'}
        and edit.target_id == request.user.pk
    ):
        return JsonResponse(
            {
                'error': (
                    'You cannot approve an edit to your own account. '
                    'Another active user in the IT Software Department must approve these changes.'
                ),
            },
            status=403,
        )
    if edit.status != 'pending':
        return _edit_conflict('This edit has already been processed.')
    return None


@require_POST
def approve_pending_edit(request, edit_id):
    access_error = _approval_access_error(request)
    if access_error:
        return access_error

    edit = get_object_or_404(PendingEdit, pk=edit_id)
    edit_error = _pending_edit_approval_error(request, edit)
    if edit_error:
        return edit_error

    try:
        with transaction.atomic():
            edit = PendingEdit.objects.select_for_update().get(pk=edit_id)
            edit_error = _pending_edit_approval_error(request, edit)
            if edit_error:
                return edit_error

            changes = edit.changes
            if edit.target_type == 'user':
                user = get_object_or_404(
                    User.objects.select_for_update(),
                    pk=edit.target_id,
                    is_active=True,
                )
                profile = get_object_or_404(
                    UserProfile.objects.select_for_update(),
                    user=user,
                )
                email = changes.get('email', user.email)
                employee_code = changes.get(
                    'employeeCode',
                    profile.employee_code,
                )
                if 'email' in changes and User.objects.filter(
                    email__iexact=email,
                ).exclude(pk=user.pk).exists():
                    return _edit_conflict(
                        'This email is already in use; the edit remains pending.'
                    )
                if 'employeeCode' in changes and UserProfile.objects.filter(
                    employee_code__iexact=employee_code,
                ).exclude(pk=profile.pk).exists():
                    return _edit_conflict(
                        'This employee code is already in use; the edit remains pending.'
                    )
                phone = changes.get('phone', profile.phone_number)
                if 'phone' in changes and _phone_number_in_use(
                    phone,
                    exclude_user_id=user.pk,
                ):
                    return _edit_conflict(
                        'This phone number is already in use; the edit remains pending.'
                    )

                role = profile.role
                updated_roles = None
                if 'roles' in changes:
                    requested_role_ids = changes['roles']
                    roles_by_id = {
                        r.pk: r
                        for r in Role.objects.filter(
                            pk__in=requested_role_ids,
                            status='active',
                        )
                    }
                    if len(roles_by_id) != len(set(requested_role_ids)):
                        return _edit_conflict(
                            'One or more selected roles are no longer active; the edit remains pending.'
                        )
                    updated_roles = [
                        roles_by_id[role_id] for role_id in requested_role_ids
                    ]
                    role = updated_roles[0]
                elif 'role' in changes:
                    role = Role.objects.filter(
                        pk=changes['role'],
                        status='active',
                    ).first()
                    if role is None:
                        return _edit_conflict(
                            'The selected role is no longer active; the edit remains pending.'
                        )
                    updated_roles = [role]
                department = profile.department
                if 'department' in changes:
                    department_id = changes['department']
                    department = (
                        Department.objects.filter(
                            pk=department_id,
                            status='active',
                        ).first()
                        if department_id is not None
                        else None
                    )
                    if department_id is not None and department is None:
                        return _edit_conflict(
                            'The selected department is no longer active; the edit remains pending.'
                        )

                user.email = email
                user.save(update_fields=['email', 'updated_at'])
                profile_values = {
                    'name': changes.get('name', profile.name),
                    'role': role,
                    'department': department,
                    'office_code': changes.get(
                        'officeCode',
                        profile.office_code,
                    ),
                    'employee_code': employee_code,
                    'address': changes.get('address', profile.address),
                    'phone_number': changes.get(
                        'phone',
                        profile.phone_number,
                    ),
                    'branch_access': changes.get(
                        'branchAccess',
                        profile.branch_access,
                    ),
                }
                for field, value in profile_values.items():
                    setattr(profile, field, value)
                profile.save()
                if updated_roles is not None:
                    profile.roles.set(updated_roles)
            elif edit.target_type == 'branch':
                user = get_object_or_404(
                    User.objects.select_for_update(),
                    pk=edit.target_id,
                    user_type='branch',
                    status='active',
                )
                profile = get_object_or_404(
                    BranchProfile.objects.select_for_update(),
                    user=user,
                )
                email = changes.get('email', user.email)
                branch_code = changes.get(
                    'branchCode',
                    profile.branch_code,
                )
                branch_name = changes.get('name', profile.name)
                phone = changes.get('phone', profile.phone_number)
                if 'email' in changes and User.objects.filter(
                    email__iexact=email,
                ).exclude(pk=user.pk).exists():
                    return _edit_conflict(
                        'This email is already in use; the edit remains pending.'
                    )
                if 'name' in changes and BranchProfile.objects.filter(
                    name__iexact=branch_name,
                ).exclude(pk=profile.pk).exists():
                    return _edit_conflict(
                        'This branch name is already in use; the edit remains pending.'
                    )
                if 'branchCode' in changes and BranchProfile.objects.filter(
                    branch_code__iexact=branch_code,
                ).exclude(pk=profile.pk).exists():
                    return _edit_conflict(
                        'This branch code is already in use; the edit remains pending.'
                    )
                if 'phone' in changes and _phone_number_in_use(
                    phone,
                    exclude_user_id=user.pk,
                ):
                    return _edit_conflict(
                        'This phone number is already in use; the edit remains pending.'
                    )

                mapping_updates = {}
                for (
                    payload_key,
                    model_attr,
                    role_name,
                    _label,
                    short_label,
                ) in BRANCH_MAPPING_FIELDS:
                    if payload_key not in changes:
                        continue
                    target_user_id = changes[payload_key]
                    if target_user_id is None:
                        mapping_updates[model_attr] = None
                    else:
                        candidate = _branch_mapping_candidates(
                            role_name,
                            short_label,
                        ).filter(
                            user_id=target_user_id,
                        ).first()
                        if candidate is None:
                            return _edit_conflict(
                                f'The selected {role_name} ({short_label}) is no longer active; '
                                'the edit remains pending.'
                            )
                        mapping_updates[model_attr] = candidate.user

                user.email = email
                user.save(update_fields=['email', 'updated_at'])
                profile.name = changes.get('name', profile.name)
                profile.role = changes.get('role', profile.role)
                profile.branch_code = branch_code
                profile.address = changes.get('address', profile.address)
                profile.phone_number = changes.get(
                    'phone',
                    profile.phone_number,
                )
                if 'state' in changes:
                    state_id = changes['state']
                    if state_id is None:
                        profile.state = None
                    else:
                        next_state = State.objects.filter(pk=state_id).first()
                        if next_state is None:
                            return _edit_conflict(
                                'The selected state is no longer available; '
                                'the edit remains pending.'
                            )
                        profile.state = next_state
                for model_attr, assigned_user in mapping_updates.items():
                    setattr(profile, model_attr, assigned_user)
                profile.save()
            else:
                return _edit_conflict('This edit type is not supported.')

            edit.status = 'approved'
            edit.approved_by = request.user
            edit.approved_at = timezone.now()
            edit.save(update_fields=['status', 'approved_by', 'approved_at'])
    except IntegrityError:
        return _edit_conflict(
            'One or more values are already in use; the edit remains pending.'
        )

    return JsonResponse({'message': 'Edit approved successfully.'})


def _approve_account(request, user, label):
    if not _is_it_software_user(request.user):
        return _it_software_branch_error(
            'Only another active user in the IT Software Department can approve entries.'
        )
    if user.pk == request.user.pk or user.created_by_id == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot approve an account that you created.'},
            status=403,
        )
    if user.is_approved:
        return JsonResponse(
            {'error': f'This {label.lower()} is already approved.'},
            status=409,
        )

    user.is_approved = True
    user.is_active = user.status == 'active'
    user.approved_by = request.user
    user.approved_at = timezone.now()
    user.save(update_fields=[
        'is_approved',
        'is_active',
        'approved_by',
        'approved_at',
        'updated_at',
    ])
    return JsonResponse({'message': f'{label} approved successfully.'})


def _toggle_account_status(request, user, label):
    if user.pk == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot change the status of your own account.'},
            status=400,
        )
    if not user.is_approved:
        return JsonResponse(
            {'error': f'Approve this {label.lower()} account before changing its status.'},
            status=409,
        )

    next_status, status_error = _parse_requested_status(request)
    if status_error:
        return status_error

    if user.status == next_status:
        return JsonResponse({
            'status': user.status,
            'isActive': user.is_active,
            'isApproved': user.is_approved,
            'message': f'{label} is already {next_status}.',
        })

    user.status = next_status
    user.is_active = next_status == 'active'
    user.save(update_fields=['status', 'is_active', 'updated_at'])
    return JsonResponse({
        'status': user.status,
        'isActive': user.is_active,
        'isApproved': user.is_approved,
        'message': f'{label} marked as {next_status}.',
    })


@require_http_methods(['PATCH'])
def toggle_user_status(request, user_id):
    access_error = _it_software_write_access_error(request, 'update user status')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=user_id, user_type__in=[
        'department',
        'admin',
        'super_admin',
        'manager',
    ])
    get_object_or_404(UserProfile, user=user)
    return _toggle_account_status(request, user, 'User')


@require_http_methods(['PATCH'])
def toggle_branch_status(request, branch_id):
    access_error = _it_software_write_access_error(request, 'update branch status')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=branch_id, user_type='branch')
    get_object_or_404(BranchProfile, user=user)
    return _toggle_account_status(request, user, 'Branch')


@require_POST
def approve_user(request, user_id):
    access_error = _approval_access_error(request)
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=user_id, user_type__in=[
        'department',
        'admin',
        'super_admin',
        'manager',
    ])
    get_object_or_404(UserProfile, user=user)
    return _approve_account(request, user, 'User')


@require_POST
def approve_branch(request, branch_id):
    access_error = _approval_access_error(request)
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=branch_id, user_type='branch')
    get_object_or_404(BranchProfile, user=user)
    return _approve_account(request, user, 'Branch')


@require_http_methods(['PATCH'])
def edit_user(request, user_id):
    access_error = _it_software_write_access_error(request, 'edit users')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=user_id)
    if user.pk == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot edit your own account details.'},
            status=403,
        )
    if not user.is_approved:
        return JsonResponse(
            {'error': 'Approve this user account before editing it.'},
            status=409,
        )
    if user.status != 'active':
        return JsonResponse(
            {'error': 'Activate this user account before editing it.'},
            status=409,
        )
    profile = get_object_or_404(UserProfile, user=user)
    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    fields = _required_values(data, (
        'name',
        'officeCode',
        'employeeCode',
        'address',
        'email',
        'phone',
        'branchAccess',
    ))
    missing = [name for name, value in fields.items() if not value]
    if missing:
        return JsonResponse(
            {'error': f"Required fields are missing: {', '.join(missing)}."},
            status=400,
        )

    length_error = _field_length_error(fields, USER_FIELD_LIMITS)
    if length_error:
        return length_error

    office_code_error = _validate_office_code(fields['officeCode'])
    if office_code_error:
        return _validation_error_response({'officeCode': office_code_error})

    roles, role_error = _parse_active_roles(data)
    if role_error:
        return role_error
    role = roles[0]

    department = None
    if user.user_type in {'department', 'super_admin'}:
        department_value = data.get('department')
        department = _active_catalog_item(Department, department_value)
        if department is None:
            return JsonResponse(
                {'error': 'Select a valid department.'},
                status=400,
            )

    email = User.objects.normalize_email(fields['email'])
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)

    domain_error = _registration_email_domain_error(email)
    if domain_error:
        return domain_error

    if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
        return JsonResponse(
            {'error': 'An account with this email already exists.'},
            status=409,
        )
    if UserProfile.objects.filter(
        employee_code__iexact=fields['employeeCode']
    ).exclude(pk=profile.pk).exists():
        return JsonResponse(
            {'error': 'This employee code is already in use.'},
            status=409,
        )
    if _phone_number_in_use(fields['phone'], exclude_user_id=user.pk):
        return JsonResponse(
            {'error': 'This phone number is already in use.'},
            status=409,
        )

    allowed_access = {
        'No branch access',
        'All branches',
        'Assigned branches',
    }
    if fields['branchAccess'] not in allowed_access:
        return JsonResponse(
            {'error': 'Select a valid branch access option.'},
            status=400,
        )

    current_active_roles = _active_user_roles(profile)
    current_role_ids = sorted(r.pk for r in current_active_roles)
    proposed_role_ids = sorted(r.pk for r in roles)
    proposed = {
        'email': email,
        'name': fields['name'],
        'department': department.pk if department else None,
        'officeCode': fields['officeCode'],
        'employeeCode': fields['employeeCode'],
        'address': fields['address'],
        'phone': fields['phone'],
        'branchAccess': fields['branchAccess'],
    }
    current = {
        'email': user.email,
        'name': profile.name,
        'department': profile.department_id,
        'officeCode': profile.office_code,
        'employeeCode': profile.employee_code,
        'address': profile.address,
        'phone': profile.phone_number,
        'branchAccess': profile.branch_access,
    }
    changes = {
        field: value
        for field, value in proposed.items()
        if current[field] != value
    }
    if current_role_ids != proposed_role_ids:
        changes['roles'] = [r.pk for r in roles]
        changes['role'] = role.pk
    if not changes:
        return JsonResponse({'message': 'No changes detected.'})

    labels = {
        'email': 'Email',
        'name': 'Name',
        'officeCode': 'Office Code',
        'employeeCode': 'Employee Code',
        'address': 'Address',
        'phone': 'Phone',
        'branchAccess': 'Branch Access',
    }
    display_changes = {
        labels[field]: value
        for field, value in changes.items()
        if field in labels
    }
    if 'roles' in changes:
        display_changes['Role'] = ', '.join(r.name for r in roles)
    if 'department' in changes:
        display_changes['Department'] = (
            department.name if department else 'No department'
        )

    return _stage_edit(
        request,
        'user',
        user.pk,
        changes,
        display_changes,
        'User',
    )


@require_http_methods(['GET', 'PATCH'])
def edit_branch(request, branch_id):
    if request.method == 'GET':
        access_error = _menu_or_directory_access_error(request, 'branches_list')
        if access_error:
            return access_error
        profile = get_object_or_404(
            _branch_queryset(),
            user_id=branch_id,
            user__user_type='branch',
        )
        pending_edit = _pending_edits_for('branch', [profile.user_id]).get(
            profile.user_id
        )
        latest_edit = _latest_approved_edits_for(
            'branch',
            [profile.user_id],
        ).get(profile.user_id)
        return JsonResponse({
            'item': _serialize_branch(profile, pending_edit, latest_edit),
        })

    access_error = _it_software_write_access_error(request, 'edit branches')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=branch_id, user_type='branch')
    if user.pk == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot edit your own account details.'},
            status=403,
        )
    is_creator_before_approval = (
        not user.is_approved and user.created_by_id == request.user.pk
    )
    if user.status != 'active':
        return JsonResponse(
            {'error': 'Activate this branch account before editing it.'},
            status=409,
        )
    profile = get_object_or_404(BranchProfile, user=user)
    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    fields = _required_values(data, (
        'name',
        'role',
        'branchCode',
        'address',
        'phone',
        'email',
    ))
    missing = [name for name, value in fields.items() if not value]
    if missing:
        return JsonResponse(
            {'error': f"Required fields are missing: {', '.join(missing)}."},
            status=400,
        )

    length_error = _field_length_error(fields, BRANCH_FIELD_LIMITS)
    if length_error:
        return length_error

    format_errors = _validate_branch_registration_fields(fields, name_field='name')
    if format_errors:
        return _validation_error_response(format_errors)

    email = User.objects.normalize_email(fields['email'])
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)

    domain_error = _registration_email_domain_error(email)
    if domain_error:
        return domain_error

    if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
        return JsonResponse(
            {'error': 'An account with this email already exists.'},
            status=409,
        )
    if BranchProfile.objects.filter(
        name__iexact=fields['name']
    ).exclude(pk=profile.pk).exists():
        return JsonResponse(
            {'error': 'This branch name is already in use.'},
            status=409,
        )
    if BranchProfile.objects.filter(
        branch_code__iexact=fields['branchCode']
    ).exclude(pk=profile.pk).exists():
        return JsonResponse(
            {'error': 'This branch code is already in use.'},
            status=409,
        )
    if _phone_number_in_use(fields['phone'], exclude_user_id=user.pk):
        return JsonResponse(
            {'error': 'This phone number is already in use.'},
            status=409,
        )

    mapping_resolved, mapping_error = _resolve_branch_mapping_users(
        data,
        only_present=True,
    )
    if mapping_error:
        return mapping_error

    state_provided = 'state' in data
    resolved_state = profile.state
    if state_provided:
        resolved_state, state_error = _resolve_state(data, required=False)
        if state_error:
            return state_error

    proposed = {
        'email': email,
        'name': fields['name'],
        'role': fields['role'],
        'branchCode': fields['branchCode'],
        'address': fields['address'],
        'phone': fields['phone'],
    }
    current = {
        'email': user.email,
        'name': profile.name,
        'role': profile.role,
        'branchCode': profile.branch_code,
        'address': profile.address,
        'phone': profile.phone_number,
    }
    changes = {
        field: value
        for field, value in proposed.items()
        if current[field] != value
    }

    labels = {
        'email': 'Email',
        'name': 'Branch Name',
        'role': 'Role',
        'branchCode': 'Branch Code',
        'address': 'Address',
        'phone': 'Phone',
    }
    display_changes = {
        labels[field]: value for field, value in changes.items()
    }
    if state_provided:
        next_state_id = resolved_state.pk if resolved_state else None
        if profile.state_id != next_state_id:
            changes['state'] = next_state_id
            display_changes['State'] = (
                resolved_state.name if resolved_state else 'No state'
            )
    mapping_labels = {
        payload_key: label
        for payload_key, _attr, _role, label, _short in BRANCH_MAPPING_FIELDS
    }
    for payload_key, (
        model_attr,
        assigned_user,
        _role_name,
        short_label,
    ) in mapping_resolved.items():
        current_id = getattr(profile, f'{model_attr}_id', None)
        next_id = assigned_user.pk if assigned_user else None
        if current_id != next_id:
            changes[payload_key] = next_id
            display_changes[mapping_labels[payload_key]] = (
                _user_display_name(assigned_user)
                if assigned_user
                else f'No {short_label}'
            )

    if not changes:
        return JsonResponse({'message': 'No changes detected.'})

    if is_creator_before_approval:
        with transaction.atomic():
            user.email = email
            user.save(update_fields=['email', 'updated_at'])
            profile.name = fields['name']
            profile.role = fields['role']
            profile.branch_code = fields['branchCode']
            profile.address = fields['address']
            profile.phone_number = fields['phone']
            if state_provided:
                profile.state = resolved_state
            for (
                _payload_key,
                (model_attr, assigned_user, _role_name, _short_label),
            ) in mapping_resolved.items():
                setattr(profile, model_attr, assigned_user)
            profile.save()
        refreshed_profile = _branch_queryset().get(pk=profile.pk)
        return JsonResponse({
            'message': 'Branch updated successfully.',
            'item': _serialize_branch(refreshed_profile),
        })

    return _stage_edit(
        request,
        'branch',
        user.pk,
        changes,
        display_changes,
        'Branch',
    )



USER_FIELD_LIMITS = {
    'name': 150,
    'email': 254,
    'phone': 15,
    'officeCode': 50,
    'employeeCode': 50,
    'address': 500,
}

BRANCH_FIELD_LIMITS = {
    'name': 150,
    'branchName': 150,
    'role': 100,
    'branchCode': 50,
    'email': 254,
    'phone': 15,
    'address': 500,
}

PERSON_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z\s.'-]*$")
BRANCH_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\s.'&()-]*$")
CODE_RE = re.compile(r"^[A-Za-z0-9/_-]+$")
DIGITS_ONLY_RE = re.compile(r"^[0-9]+$")
PHONE_CHARS_RE = re.compile(r"^\+?[0-9\s-]+$")


def _validate_office_code(raw):
    value = (raw or '').strip()
    if not value:
        return 'Office code is required.'
    if len(value) > USER_FIELD_LIMITS['officeCode']:
        return f"Office code cannot exceed {USER_FIELD_LIMITS['officeCode']} characters."
    if not DIGITS_ONLY_RE.match(value):
        return 'Office code must contain numbers only.'
    return ''


def _validation_error_response(field_errors, status=400):
    first_field, first_error = next(iter(field_errors.items()))
    return JsonResponse(
        {
            'error': first_error,
            'field': first_field,
            'fieldErrors': field_errors,
        },
        status=status,
    )


def _validate_phone(value):
    if not value:
        return 'Phone number is required.'
    if len(value) > 15:
        return 'Phone number cannot exceed 15 characters.'
    if not PHONE_CHARS_RE.match(value):
        return 'Phone number can only contain digits, spaces, hyphens, and an optional leading +.'
    digits = re.sub(r'\D', '', value)
    if len(digits) < 10 or len(digits) > 15:
        return 'Enter a valid phone number with 10 to 15 digits.'
    return ''


def _validate_address(value):
    if not value:
        return 'Address is required.'
    if len(value) < 5:
        return 'Address must be at least 5 characters.'
    if len(value) > 500:
        return 'Address cannot exceed 500 characters.'
    return ''


def _validate_code(value, label, min_len=2, max_len=50):
    if not value:
        return f'{label} is required.'
    if len(value) < min_len:
        return f'{label} must be at least {min_len} characters.'
    if len(value) > max_len:
        return f'{label} cannot exceed {max_len} characters.'
    if not CODE_RE.match(value):
        return f'{label} can only contain letters, digits, hyphens, underscores, and slashes.'
    return ''


def _validate_user_registration_fields(fields):
    errors = {}
    name = fields['name']
    if not name:
        errors['name'] = 'Full name is required.'
    elif len(name) < 2:
        errors['name'] = 'Full name must be at least 2 characters.'
    elif len(name) > USER_FIELD_LIMITS['name']:
        errors['name'] = f"Full name cannot exceed {USER_FIELD_LIMITS['name']} characters."
    elif not PERSON_NAME_RE.match(name):
        errors['name'] = "Full name can only contain letters, spaces, dots, hyphens, and apostrophes."

    employee_code_error = _validate_code(fields['employeeCode'], 'Employee code', min_len=2, max_len=USER_FIELD_LIMITS['employeeCode'])
    if employee_code_error:
        errors['employeeCode'] = employee_code_error

    office_code_error = _validate_office_code(fields['officeCode'])
    if office_code_error:
        errors['officeCode'] = office_code_error

    phone_error = _validate_phone(fields['phone'])
    if phone_error:
        errors['phone'] = phone_error

    address_error = _validate_address(fields['address'])
    if address_error:
        errors['address'] = address_error

    return errors


def _validate_branch_registration_fields(fields, name_field='branchName'):
    errors = {}
    branch_name = fields.get(name_field, '')
    if not branch_name:
        errors[name_field] = 'Branch name is required.'
    elif len(branch_name) < 2:
        errors[name_field] = 'Branch name must be at least 2 characters.'
    elif len(branch_name) > BRANCH_FIELD_LIMITS[name_field]:
        errors[name_field] = f"Branch name cannot exceed {BRANCH_FIELD_LIMITS[name_field]} characters."
    elif not BRANCH_NAME_RE.match(branch_name):
        errors[name_field] = 'Branch name contains invalid characters.'

    branch_code_error = _validate_code(fields['branchCode'], 'Branch code', min_len=1, max_len=BRANCH_FIELD_LIMITS['branchCode'])
    if branch_code_error:
        errors['branchCode'] = branch_code_error

    phone_error = _validate_phone(fields['phone'])
    if phone_error:
        errors['phone'] = phone_error

    address_error = _validate_address(fields['address'])
    if address_error:
        errors['address'] = address_error

    return errors


def _field_length_error(fields, field_limits):
    too_long = [
        name for name, limit in field_limits.items()
        if name in fields and len(fields[name]) > limit
    ]
    if too_long:
        return JsonResponse(
            {'error': f"These fields exceed their maximum length: {', '.join(too_long)}."},
            status=400,
        )
    return None


def _phone_number_in_use(phone, exclude_user_id=None):
    user_profiles = UserProfile.objects.filter(phone_number__iexact=phone)
    branch_profiles = BranchProfile.objects.filter(phone_number__iexact=phone)
    if exclude_user_id is not None:
        user_profiles = user_profiles.exclude(user_id=exclude_user_id)
        branch_profiles = branch_profiles.exclude(user_id=exclude_user_id)
    return user_profiles.exists() or branch_profiles.exists()


def _duplicate_field_response(field_errors):
    first_field, first_error = next(iter(field_errors.items()))
    return JsonResponse(
        {
            'error': first_error,
            'field': first_field,
            'fieldErrors': field_errors,
        },
        status=409,
    )


def _registration_email_domain_error(email):
    if not _is_allowed_organization_email(email):
        return JsonResponse(
            {
                'error': (
                    'Only @indelmoney.com, @indelmoney.in, @indelmoney.org, '
                    'and @indelmoney.net email addresses can be registered.'
                ),
                'field': 'email',
            },
            status=400,
        )
    return None


def _resolve_registration_password(data, email, user_type, default_password):
    raw_password = data.get('password')
    if raw_password is not None and not isinstance(raw_password, str):
        return None, JsonResponse(
            {'error': 'Password must be a text string.'},
            status=400,
        )
    if isinstance(raw_password, str) and raw_password:
        try:
            validate_password(
                raw_password,
                User(email=email, user_type=user_type),
            )
        except ValidationError as error:
            return None, JsonResponse(
                {'error': ' '.join(error.messages)},
                status=400,
            )
        return raw_password, None
    return default_password, None


@require_POST
def register_user(request):
    access_error = _it_software_write_access_error(request, 'add users')
    if access_error:
        return access_error

    data = _json_data(request)

    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400
        )

    fields = _required_values(data, (
        'name',
        'userType',
        'employeeCode',
        'address',
        'email',
        'phone',
        'officeCode',
    ))

    missing = [
        name for name, value in fields.items() if not value
    ]

    if missing:
        return JsonResponse({
            'error': f"Required fields are missing: {', '.join(missing)}."
        }, status=400)

    length_error = _field_length_error(fields, USER_FIELD_LIMITS)
    if length_error:
        return length_error

    format_errors = _validate_user_registration_fields(fields)
    if format_errors:
        return _validation_error_response(format_errors)

    user_type = fields['userType']

    if user_type not in dict(User.USER_TYPES) or user_type == 'branch':
        return JsonResponse(
            {'error': 'Select a valid user type.'},
            status=400
        )
    roles, role_error = _parse_active_roles(data)
    if role_error:
        return role_error
    role = roles[0]

    department = None
    if user_type in {'department', 'super_admin'}:
        department_value = data.get('department')
        department = _active_catalog_item(Department, department_value)
        if department is None:
            return JsonResponse(
                {'error': 'Select a valid department.'},
                status=400,
            )

    branch_access = str(
        data.get('branchAccess', 'No branch access')
    ).strip()

    allowed_access = [
        'No branch access',
        'All branches',
        'Assigned branches',
    ]

    if branch_access not in allowed_access:
        return JsonResponse(
            {'error': 'Select a valid branch access option.'},
            status=400
        )

    email = User.objects.normalize_email(fields['email'])

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse(
            {'error': 'Enter a valid email address.'},
            status=400
        )

    domain_error = _registration_email_domain_error(email)
    if domain_error:
        return domain_error

    duplicate_errors = {}
    if User.objects.filter(email__iexact=email).exists():
        duplicate_errors['email'] = 'An account with this email already exists.'
    if UserProfile.objects.filter(
        employee_code__iexact=fields['employeeCode']
    ).exists():
        duplicate_errors['employeeCode'] = 'This employee code is already in use.'
    if _phone_number_in_use(fields['phone']):
        duplicate_errors['phone'] = 'This phone number is already in use.'
    if duplicate_errors:
        return _duplicate_field_response(duplicate_errors)

    default_user_name = ''.join(fields['name'].split())
    password, password_error = _resolve_registration_password(
        data,
        email,
        user_type,
        f"{default_user_name}#{fields['employeeCode']}",
    )
    if password_error:
        return password_error

    try:
        with transaction.atomic():

            user = User.objects.create_user(
                email=email,
                password=password,
                user_type=user_type,
                is_approved=False,
                status='active',
                is_active=False,
                must_change_password=True,
                created_by=request.user,
            )

            profile = UserProfile.objects.create(
                user=user,
                name=fields['name'],
                role=role,
                department=department,
                office_code=fields['officeCode'],
                employee_code=fields['employeeCode'],
                address=fields['address'],
                phone_number=fields['phone'],
                branch_access=branch_access,
            )
            profile.roles.set(roles)

    except IntegrityError:
        return JsonResponse(
            {'error': 'This email or employee code is already in use.'},
            status=409
        )

    return JsonResponse({
        'message': 'User created and is awaiting approval.',
        'defaultPassword': password,
    }, status=201)


@require_POST
def validate_branch_registration(request):
    access_error = _it_software_write_access_error(request, 'add branches')
    if access_error:
        return access_error

    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    fields = _required_values(data, (
        'branchName',
        'branchCode',
        'email',
        'phone',
        'address',
    ))

    field_errors = _validate_branch_registration_fields(fields)

    email = User.objects.normalize_email(fields['email']) if fields['email'] else ''
    if not email:
        field_errors['email'] = 'Email ID is required.'
    elif len(email) > BRANCH_FIELD_LIMITS['email']:
        field_errors['email'] = f"Email ID cannot exceed {BRANCH_FIELD_LIMITS['email']} characters."
    else:
        try:
            validate_email(email)
        except ValidationError:
            field_errors['email'] = 'Enter a valid email address.'
        else:
            if not _is_allowed_organization_email(email):
                field_errors['email'] = (
                    'Only @indelmoney.com, @indelmoney.in, @indelmoney.org, '
                    'and @indelmoney.net email addresses can be registered.'
                )

    if field_errors:
        return _validation_error_response(field_errors, status=400)

    if 'state' in data or State.objects.exists():
        _state, state_error = _resolve_state(data, required=State.objects.exists())
        if state_error:
            return state_error

    duplicate_errors = {}
    if BranchProfile.objects.filter(
        name__iexact=fields['branchName']
    ).exists():
        duplicate_errors['branchName'] = 'This branch name is already in use.'
    if User.objects.filter(email__iexact=email).exists():
        duplicate_errors['email'] = 'An account with this email already exists.'
    if BranchProfile.objects.filter(
        branch_code__iexact=fields['branchCode']
    ).exists():
        duplicate_errors['branchCode'] = 'This branch code is already in use.'
    if _phone_number_in_use(fields['phone']):
        duplicate_errors['phone'] = 'This phone number is already in use.'
    if duplicate_errors:
        return _duplicate_field_response(duplicate_errors)

    return JsonResponse({'valid': True})


@require_POST
def register_branch(request):
    access_error = _it_software_write_access_error(request, 'add branches')
    if access_error:
        return access_error

    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    fields = _required_values(data, (
        'branchName',
        'branchCode',
        'email',
        'phone',
        'address',
    ))
    missing = [name for name, value in fields.items() if not value]
    if missing:
        return JsonResponse(
            {'error': f"Required fields are missing: {', '.join(missing)}."},
            status=400,
        )

    length_error = _field_length_error(fields, BRANCH_FIELD_LIMITS)
    if length_error:
        return length_error

    format_errors = _validate_branch_registration_fields(fields)
    if format_errors:
        return _validation_error_response(format_errors)

    email = User.objects.normalize_email(fields['email'])
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)

    domain_error = _registration_email_domain_error(email)
    if domain_error:
        return domain_error

    duplicate_errors = {}
    if BranchProfile.objects.filter(
        name__iexact=fields['branchName']
    ).exists():
        duplicate_errors['branchName'] = 'This branch name is already in use.'
    if User.objects.filter(email__iexact=email).exists():
        duplicate_errors['email'] = 'An account with this email already exists.'
    if BranchProfile.objects.filter(
        branch_code__iexact=fields['branchCode']
    ).exists():
        duplicate_errors['branchCode'] = 'This branch code is already in use.'
    if _phone_number_in_use(fields['phone']):
        duplicate_errors['phone'] = 'This phone number is already in use.'
    if duplicate_errors:
        return _duplicate_field_response(duplicate_errors)

    mapping_resolved, mapping_error = _resolve_branch_mapping_users(data)
    if mapping_error:
        return mapping_error

    resolved_state, state_error = _resolve_state(
        data,
        required='state' in data,
    )
    if state_error:
        return state_error

    default_branch_name = ''.join(fields['branchName'].split()).lower()
    password, password_error = _resolve_registration_password(
        data,
        email,
        'branch',
        f"{default_branch_name}#{fields['branchCode']}",
    )
    if password_error:
        return password_error

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                email=email,
                password=password,
                user_type='branch',
                is_approved=False,
                status='active',
                is_active=False,
                must_change_password=True,
                created_by=request.user,
            )
            BranchProfile.objects.create(
                user=user,
                name=fields['branchName'],
                role='Branch',
                branch_code=fields['branchCode'],
                address=fields['address'],
                phone_number=fields['phone'],
                state=resolved_state,
                **{
                    model_attr: assigned_user
                    for model_attr, assigned_user, _role, _short in mapping_resolved.values()
                },
            )
    except IntegrityError:
        return JsonResponse(
            {'error': 'This email or branch code is already in use.'},
            status=409,
        )

    return JsonResponse(
        {
            'message': 'Branch created and is awaiting approval.',
            'defaultPassword': password,
        },
        status=201,
    )


@require_POST
def login_user(request):
    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    email = User.objects.normalize_email(
        str(data.get('email', '')).strip()
    )
    password = data.get('password')
    if not email or not isinstance(password, str) or not password:
        return JsonResponse({'error': 'Email and password are required.'}, status=400)
    remember = data.get('remember', False)
    if not isinstance(remember, bool):
        return JsonResponse(
            {'error': 'Remember me must be a boolean value.'},
            status=400,
        )

    pending_user = User.objects.filter(email__iexact=email).first()
    if pending_user and pending_user.check_password(password):
        if not pending_user.is_approved:
            return JsonResponse(
                {'error': 'Your account is awaiting approval.'},
                status=403,
            )
        if pending_user.status != 'active':
            return JsonResponse(
                {'error': 'Your account is inactive. Please contact an administrator.'},
                status=403,
            )

    user = authenticate(request, email=email, password=password)
    if user is None:
        return JsonResponse({'error': 'Invalid email or password.'}, status=401)

    login(request, user)
    request.session.set_expiry(60 * 60 * 24 * 14 if remember else 0)
    return JsonResponse({
        'message': 'Signed in successfully.',
        'user': {
            'email': user.email,
            'userType': user.user_type,
            'mustChangePassword': user.must_change_password,
        },
    })


@require_POST
def logout_user(request):
    logout(request)
    return JsonResponse({'message': 'Signed out successfully.'})


@require_http_methods(['GET', 'POST', 'PATCH'])
def account_profile(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({'error': 'Please sign in to view your profile.'}, status=401)
    if _is_dashboard_only_user(request.user):
        return JsonResponse(
            {'error': 'Branch, Business Head, and State Head accounts cannot view profile.'},
            status=403,
        )

    is_branch = request.user.user_type == 'branch'
    profile_model = BranchProfile if is_branch else UserProfile
    profile = profile_model.objects.filter(user=request.user).first()
    if profile is None:
        return JsonResponse({'error': 'No profile is associated with this account.'}, status=404)

    if request.method == 'GET':
        response_data = {
            'id': request.user.pk,
            'isActive': request.user.is_active,
            'isSuperuser': request.user.is_superuser,
            'email': request.user.email,
            'userType': request.user.user_type,
            'profileType': 'branch' if is_branch else 'user',
            'name': profile.name,
            'role': (
                profile.role
                if is_branch
                else (
                    profile.role.name
                    if profile.role and profile.role.status == 'active'
                    else ''
                )
            ),
            'address': profile.address,
            'phone': profile.phone_number,
        }
        pending_edit = PendingEdit.objects.filter(
            target_type='branch' if is_branch else 'user',
            target_id=request.user.pk,
            status='pending',
        ).select_related('created_by').first()
        response_data['pendingEdit'] = _pending_edit_data(pending_edit)
        if is_branch:
            response_data['branchCode'] = profile.branch_code
            response_data.update(_branch_mapping_data(profile))
        else:
            active_roles = _active_user_roles(profile)
            response_data['role'] = ', '.join(r.name for r in active_roles)
            response_data.update({
                'roleId': active_roles[0].pk if active_roles else None,
                'roles': [{'id': r.pk, 'name': r.name} for r in active_roles],
                'roleIds': [r.pk for r in active_roles],
                'department': (
                    profile.department.name
                    if profile.department and profile.department.status == 'active'
                    else ''
                ),
                'departmentId': (
                    profile.department_id
                    if profile.department and profile.department.status == 'active'
                    else None
                ),
                'officeCode': profile.office_code,
                'employeeCode': profile.employee_code,
                'branchAccess': profile.branch_access,
                'assignedBranches': _assigned_branches_for_users(
                    [request.user.pk]
                ).get(request.user.pk, []),
            })
        return JsonResponse(response_data)

    return JsonResponse(
        {
            'error': (
                'You cannot edit your own account details. '
                'Another active user in the IT Software Department must submit the edit, '
                'and a third active user in the IT Software Department must approve it.'
            ),
        },
        status=403,
    )


def _is_allowed_organization_email(email):
    domain = email.rsplit('@', 1)[-1].strip().lower() if '@' in email else ''
    allowed_domains = {
        item.strip().lower().lstrip('@')
        for item in (
            getattr(settings, 'PASSWORD_RESET_ALLOWED_DOMAINS', None)
            or getattr(settings, 'ALLOWED_ORGANIZATION_DOMAINS', ())
        )
        if isinstance(item, str) and item.strip()
    }
    return domain in allowed_domains


def _password_reset_domain_error(email):
    if not _is_allowed_organization_email(email):
        return JsonResponse(
            {'error': 'Password reset is only available for organization email addresses.'},
            status=400,
        )
    return None


@require_POST
def request_password_reset(request):
    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    email = User.objects.normalize_email(
        _required_values(data, ('email',))['email']
    )
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)

    domain_error = _password_reset_domain_error(email)
    if domain_error:
        return domain_error

    if not settings.EMAIL_HOST_PASSWORD:
        logger.error('EMAIL_HOST_PASSWORD is not configured for password reset emails.')
        return JsonResponse(
            {'error': 'Password reset email is currently unavailable. Please contact an administrator.'},
            status=503,
        )

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if user is None:
        return JsonResponse({'message': PASSWORD_RESET_MESSAGE})

    now = timezone.now()
    otp = f'{secrets.randbelow(1_000_000):06d}'
    otp_hash = make_password(otp)
    PasswordResetChallenge.objects.update_or_create(
        user=user,
        defaults={
            'otp_hash': otp_hash,
            'created_at': now,
            'expires_at': now + timedelta(minutes=10),
            'attempts': 0,
            'verified_at': None,
            'reset_token_hash': '',
            'reset_token_expires_at': None,
            'used_at': None,
        },
    )

    try:
        sent = send_mail(
            'Your INDEL Insight password reset code',
            (
                f'Your password reset code is {otp}.\n\n'
                'This code expires in 10 minutes. If you did not request a '
                'password reset, you can ignore this email.'
            ),
            settings.DEFAULT_FROM_EMAIL,
            [user.email],
            fail_silently=False,
        )
    except (OSError, smtplib.SMTPException):
        logger.exception('Could not send a password reset email.')
        PasswordResetChallenge.objects.filter(
            user=user,
            otp_hash=otp_hash,
        ).delete()
        return JsonResponse(
            {'error': 'Could not send the verification email. Please try again later.'},
            status=503,
        )

    if sent != 1:
        PasswordResetChallenge.objects.filter(
            user=user,
            otp_hash=otp_hash,
        ).delete()
        return JsonResponse(
            {'error': 'Could not send the verification email. Please try again later.'},
            status=503,
        )

    return JsonResponse({'message': PASSWORD_RESET_MESSAGE})


@require_POST
def verify_password_reset_otp(request):
    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    email = User.objects.normalize_email(
        _required_values(data, ('email',))['email']
    )
    domain_error = _password_reset_domain_error(email)
    if domain_error:
        return domain_error

    otp = _required_values(data, ('otp',))['otp']
    if len(otp) != 6 or not otp.isdigit():
        return JsonResponse({'error': 'Enter the six-digit verification code.'}, status=400)

    now = timezone.now()
    with transaction.atomic():
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        challenge = (
            PasswordResetChallenge.objects.select_for_update()
            .filter(user=user, used_at__isnull=True)
            .first()
            if user
            else None
        )
        if (
            challenge is None
            or challenge.expires_at <= now
            or challenge.attempts >= 5
        ):
            return JsonResponse(
                {'error': 'The verification code is invalid or expired.'},
                status=400,
            )

        if not check_password(otp, challenge.otp_hash):
            PasswordResetChallenge.objects.filter(pk=challenge.pk).update(
                attempts=F('attempts') + 1
            )
            return JsonResponse(
                {'error': 'The verification code is invalid or expired.'},
                status=400,
            )

        reset_token = secrets.token_urlsafe(32)
        challenge.verified_at = now
        challenge.reset_token_hash = make_password(reset_token)
        challenge.reset_token_expires_at = now + timedelta(minutes=10)
        challenge.save(update_fields=[
            'verified_at',
            'reset_token_hash',
            'reset_token_expires_at',
        ])

    return JsonResponse({'resetToken': reset_token})


@require_POST
def complete_password_reset(request):
    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    email = User.objects.normalize_email(
        _required_values(data, ('email',))['email']
    )
    domain_error = _password_reset_domain_error(email)
    if domain_error:
        return domain_error

    reset_token = data.get('resetToken')
    password = data.get('password')
    confirm_password = data.get('confirmPassword')
    if not isinstance(reset_token, str) or not reset_token:
        return JsonResponse({'error': 'Verify the email code before resetting your password.'}, status=400)
    if not isinstance(password, str) or not password:
        return JsonResponse({'error': 'Password is required.'}, status=400)
    if password != confirm_password:
        return JsonResponse({'error': 'Passwords do not match.'}, status=400)

    now = timezone.now()
    with transaction.atomic():
        user = User.objects.select_for_update().filter(
            email__iexact=email,
            is_active=True,
        ).first()
        challenge = (
            PasswordResetChallenge.objects.select_for_update()
            .filter(user=user, used_at__isnull=True)
            .first()
            if user
            else None
        )
        if (
            challenge is None
            or challenge.verified_at is None
            or challenge.reset_token_expires_at is None
            or challenge.reset_token_expires_at <= now
            or not check_password(reset_token, challenge.reset_token_hash)
        ):
            return JsonResponse(
                {'error': 'The password reset session is invalid or expired. Request a new code.'},
                status=400,
            )

        try:
            validate_password(password, user)
        except ValidationError as error:
            return JsonResponse({'error': ' '.join(error.messages)}, status=400)

        user.set_password(password)
        user.must_change_password = False
        user.save(update_fields=['password', 'must_change_password', 'updated_at'])
        challenge.used_at = now
        challenge.otp_hash = ''
        challenge.reset_token_hash = ''
        challenge.save(update_fields=[
            'used_at',
            'otp_hash',
            'reset_token_hash',
        ])

    return JsonResponse({
        'message': 'Password reset successfully. You can now sign in with your new password.'
    })


@require_POST
def admin_reset_user_password(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in to reset user passwords.'},
            status=401,
        )
    profile = getattr(request.user, 'user_profile', None)
    is_it_dept = (
        not _is_dashboard_only_user(request.user)
        and profile is not None
        and profile.department is not None
        and profile.department.status == 'active'
        and profile.department.name.strip().lower() in IT_SOFTWARE_DEPARTMENT_NAMES
    )
    if not is_it_dept:
        return JsonResponse(
            {'error': 'Only active IT Software Department staff can reset user passwords.'},
            status=403,
        )

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    email = User.objects.normalize_email(
        str(data.get('email', '')).strip()
    )
    password = data.get('password')

    if not email:
        return JsonResponse({'error': 'Email is required.'}, status=400)
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse(
            {'error': 'Enter a valid email address.'},
            status=400,
        )
    if not isinstance(password, str) or not password:
        return JsonResponse({'error': 'Password is required.'}, status=400)

    target_user = User.objects.filter(email__iexact=email).first()
    if target_user is None:
        return JsonResponse(
            {'error': 'No account found with that email address.'},
            status=404,
        )
    if target_user.pk == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot reset your own password from this page.'},
            status=403,
        )
    if target_user.is_superuser and not request.user.is_superuser:
        return JsonResponse(
            {'error': 'Only a superuser can reset another superuser password.'},
            status=403,
        )

    try:
        validate_password(password, target_user)
    except ValidationError as error:
        return JsonResponse({'error': ' '.join(error.messages)}, status=400)

    with transaction.atomic():
        target_user.set_password(password)
        target_user.save(update_fields=['password', 'updated_at'])
        PasswordResetChallenge.objects.filter(
            user=target_user,
            used_at__isnull=True,
        ).update(
            used_at=timezone.now(),
            otp_hash='',
            reset_token_hash='',
        )

    return JsonResponse({
        'message': f'Password updated successfully for {target_user.email}.',
    })


@require_POST
def first_login_password_update(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in to update your password.'},
            status=401,
        )
    if not request.user.must_change_password:
        return JsonResponse(
            {'error': 'A default password update is not required for this account.'},
            status=400,
        )

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    password = data.get('password')
    confirm_password = data.get('confirmPassword')
    if not isinstance(password, str) or not password:
        return JsonResponse({'error': 'Password is required.'}, status=400)
    if password != confirm_password:
        return JsonResponse({'error': 'Passwords do not match.'}, status=400)
    if request.user.check_password(password):
        return JsonResponse(
            {'error': 'New password must be different from your default password.'},
            status=400,
        )

    try:
        validate_password(password, request.user)
    except ValidationError as error:
        return JsonResponse({'error': ' '.join(error.messages)}, status=400)

    request.user.set_password(password)
    request.user.must_change_password = False
    request.user.save(update_fields=['password', 'must_change_password', 'updated_at'])
    update_session_auth_hash(request, request.user)

    return JsonResponse({
        'message': 'Password updated successfully. Use your new password for future logins.',
    })


def _serialize_role_menu_permission(role, permission=None):
    defaults = _default_menus_for_role(role)
    if permission is not None and isinstance(permission.enabled_menus, list):
        enabled = [
            key for key in permission.enabled_menus if key in ALL_MENU_KEYS
        ]
        if set(enabled) & SETTINGS_CHILD_MENU_KEYS and 'settings' not in enabled:
            enabled.append('settings')
        return {
            'id': role.pk,
            'name': role.name,
            'configured': True,
            'enabledMenus': sorted(set(enabled)),
            'defaultMenus': defaults,
            'updatedAt': permission.updated_at.isoformat() if permission.updated_at else '',
            'updatedBy': permission.updated_by.email if permission.updated_by_id else '',
        }
    return {
        'id': role.pk,
        'name': role.name,
        'configured': False,
        'enabledMenus': defaults,
        'defaultMenus': defaults,
        'updatedAt': '',
        'updatedBy': '',
    }


@require_GET
def menu_builder_overview(request):
    write_error = _it_software_write_access_error(
        request,
        'manage menu permissions',
    )
    if write_error:
        return write_error

    roles = list(Role.objects.filter(status='active').order_by('name'))
    permissions = {
        perm.role_id: perm
        for perm in RoleMenuPermission.objects.select_related('updated_by').filter(
            role_id__in=[role.pk for role in roles],
        )
    }
    return JsonResponse({
        'menus': list(MENU_OPTIONS),
        'roles': [
            _serialize_role_menu_permission(role, permissions.get(role.pk))
            for role in roles
        ],
    })


@require_POST
def update_role_menu_permissions(request, role_id):
    write_error = _it_software_write_access_error(
        request,
        'manage menu permissions',
    )
    if write_error:
        return write_error

    role = Role.objects.filter(pk=role_id, status='active').first()
    if role is None:
        return JsonResponse({'error': 'Active role not found.'}, status=404)

    data = _json_data(request)
    if data is None:
        return JsonResponse(
            {'error': 'Request body must be valid JSON.'},
            status=400,
        )

    if data.get('action') == 'reset':
        RoleMenuPermission.objects.filter(role=role).delete()
        return JsonResponse({
            'message': f'Menu permissions reset to default for {role.name}.',
            'role': _serialize_role_menu_permission(role, None),
        })

    raw_menus = data.get('enabledMenus')
    if not isinstance(raw_menus, list):
        return JsonResponse(
            {'error': 'enabledMenus must be a list of menu keys.'},
            status=400,
        )

    cleaned = set()
    for item in raw_menus:
        if not isinstance(item, str) or item not in ALL_MENU_KEYS:
            return JsonResponse(
                {'error': f'Invalid menu option: {item}'},
                status=400,
            )
        cleaned.add(item)

    # Keep settings group in sync with its children
    if 'settings' not in cleaned:
        cleaned -= SETTINGS_CHILD_MENU_KEYS

    permission, _ = RoleMenuPermission.objects.update_or_create(
        role=role,
        defaults={
            'enabled_menus': sorted(cleaned),
            'updated_by': request.user,
        },
    )
    return JsonResponse({
        'message': f'Menu permissions saved for {role.name}.',
        'role': _serialize_role_menu_permission(role, permission),
    })
