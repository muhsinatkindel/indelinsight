import logging
import json
import secrets
import smtplib
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.db.models import F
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
    User,
    UserProfile,
)


logger = logging.getLogger(__name__)
PASSWORD_RESET_MESSAGE = (
    'If an active account with that email exists, a verification code has been sent.'
)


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
    return None


def _directory_write_access_error(request, action='modify entries'):
    access_error = _directory_access_error(request)
    if access_error:
        return access_error
    if request.user.user_type == 'branch' and not request.user.is_superuser:
        return JsonResponse(
            {
                'error': (
                    'Branch accounts have view-only access and cannot '
                    f'{action}.'
                ),
            },
            status=403,
        )
    return None


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({'csrfToken': get_token(request)})


@require_GET
def registration_options(request):
    access_error = _directory_access_error(request)
    if access_error:
        return access_error
    return JsonResponse({
        'roles': list(
            Role.objects.filter(status='active').values('id', 'name')
        ),
        'departments': list(
            Department.objects.filter(status='active').values('id', 'name')
        ),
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

    return JsonResponse({
        'id': request.user.pk,
        'email': request.user.email,
        'isActive': request.user.is_active,
        'isSuperuser': request.user.is_superuser,
        'userType': request.user.user_type,
        'profileType': profile_type,
        'role': user_profile.role.name if user_profile and user_profile.role else '',
        'roleStatus': (
            user_profile.role.status
            if user_profile and user_profile.role
            else ''
        ),
        'department': (
            user_profile.department.name
            if user_profile and user_profile.department
            else ''
        ),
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
        'createdById': edit.created_by_id,
        'createdBy': edit.created_by.email if edit.created_by_id else '',
        'createdAt': edit.created_at.isoformat(),
        'displayChanges': edit.display_changes,
    }


def _pending_edits_for(target_type, target_ids):
    edits = PendingEdit.objects.filter(
        target_type=target_type,
        target_id__in=target_ids,
        status='pending',
    ).select_related('created_by')
    return {edit.target_id: edit for edit in edits}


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
    access_error = _directory_access_error(request)
    if access_error:
        return access_error

    if request.method == 'GET':
        catalog_items = model.objects.select_related('created_by')
        return JsonResponse({
            'items': [_catalog_item_data(item) for item in catalog_items],
        })

    write_error = _directory_write_access_error(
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


def _edit_catalog_item(request, model, item_id, label):
    access_error = _directory_write_access_error(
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


@require_GET
def list_users(request):
    access_error = _directory_access_error(request)
    if access_error:
        return access_error

    profiles = list(UserProfile.objects.select_related(
        'user',
        'user__created_by',
        'role',
        'department',
    ).order_by('name'))
    pending_edits = _pending_edits_for(
        'user',
        [profile.user_id for profile in profiles],
    )
    return JsonResponse({
        'items': [
            {
                'id': profile.user_id,
                'name': profile.name,
                'email': profile.user.email,
                'userType': profile.user.user_type,
                'role': profile.role.name if profile.role else '',
                'roleId': profile.role_id,
                'department': (
                    profile.department.name
                    if profile.department
                    else (
                        'No department'
                        if profile.user.user_type not in {'department', 'super_admin'}
                        else ''
                    )
                ),
                'departmentId': profile.department_id,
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
                'isActive': profile.user.is_active,
                'pendingEdit': _pending_edit_data(
                    pending_edits.get(profile.user_id)
                ),
            }
            for profile in profiles
        ],
    })


@require_GET
def list_branches(request):
    access_error = _directory_access_error(request)
    if access_error:
        return access_error

    profiles = list(BranchProfile.objects.select_related(
        'user',
        'user__created_by',
    ).order_by('name'))
    pending_edits = _pending_edits_for(
        'branch',
        [profile.user_id for profile in profiles],
    )
    return JsonResponse({
        'items': [
            {
                'id': profile.user_id,
                'name': profile.name,
                'email': profile.user.email,
                'role': profile.role,
                'branchCode': profile.branch_code,
                'address': profile.address,
                'phone': profile.phone_number,
                'createdById': profile.user.created_by_id,
                'createdBy': (
                    profile.user.created_by.email
                    if profile.user.created_by_id
                    else ''
                ),
                'createdAt': profile.user.created_at.isoformat(),
                'isActive': profile.user.is_active,
                'pendingEdit': _pending_edit_data(
                    pending_edits.get(profile.user_id)
                ),
            }
            for profile in profiles
        ],
    })


def _approval_access_error(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse(
            {'error': 'Please sign in with an active account to approve entries.'},
            status=401,
        )
    if request.user.user_type == 'branch' and not request.user.is_superuser:
        return JsonResponse(
            {
                'error': (
                    'Branch accounts have view-only access and cannot '
                    'approve entries.'
                ),
            },
            status=403,
        )
    return None


def _edit_conflict(message):
    return JsonResponse({'error': message}, status=409)


def _pending_edit_approval_error(request, edit):
    if edit.created_by_id == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot approve an edit that you submitted.'},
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
                if 'role' in changes:
                    role = Role.objects.filter(
                        pk=changes['role'],
                        status='active',
                    ).first()
                    if role is None:
                        return _edit_conflict(
                            'The selected role is no longer active; the edit remains pending.'
                        )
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
            elif edit.target_type == 'branch':
                user = get_object_or_404(
                    User.objects.select_for_update(),
                    pk=edit.target_id,
                    user_type='branch',
                    is_active=True,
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
    if user.pk == request.user.pk or user.created_by_id == request.user.pk:
        return JsonResponse(
            {'error': 'You cannot approve an account that you created.'},
            status=403,
        )
    if user.is_active:
        return JsonResponse(
            {'error': f'This {label.lower()} is already approved.'},
            status=409,
        )

    user.is_active = True
    user.save(update_fields=['is_active', 'updated_at'])
    return JsonResponse({'message': f'{label} approved successfully.'})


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
    access_error = _directory_write_access_error(request, 'edit users')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=user_id)
    if not user.is_active:
        return JsonResponse(
            {'error': 'Approve this user account before editing it.'},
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
    fields['role'] = _catalog_id_value(data, 'role')
    missing = [name for name, value in fields.items() if not value]
    if missing:
        return JsonResponse(
            {'error': f"Required fields are missing: {', '.join(missing)}."},
            status=400,
        )

    length_error = _field_length_error(fields, USER_FIELD_LIMITS)
    if length_error:
        return length_error

    role = _active_catalog_item(Role, fields['role'])
    if role is None:
        return JsonResponse({'error': 'Select a valid role.'}, status=400)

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

    proposed = {
        'email': email,
        'name': fields['name'],
        'role': role.pk,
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
        'role': profile.role_id,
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
    if 'role' in changes:
        display_changes['Role'] = role.name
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


@require_http_methods(['PATCH'])
def edit_branch(request, branch_id):
    access_error = _directory_write_access_error(request, 'edit branches')
    if access_error:
        return access_error

    user = get_object_or_404(User, pk=branch_id, user_type='branch')
    if not user.is_active:
        return JsonResponse(
            {'error': 'Approve this branch account before editing it.'},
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
    if not changes:
        return JsonResponse({'message': 'No changes detected.'})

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
}

BRANCH_FIELD_LIMITS = {
    'name': 150,
    'branchName': 150,
    'role': 100,
    'branchCode': 50,
    'email': 254,
    'phone': 15,
}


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
                    'Only @indelmoney.com, @indelmoney.in, and @indelmoney.org '
                    'email addresses can be registered.'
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
    access_error = _directory_write_access_error(request, 'add users')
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
    fields['role'] = _catalog_id_value(data, 'role')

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

    user_type = fields['userType']

    if user_type not in dict(User.USER_TYPES) or user_type == 'branch':
        return JsonResponse(
            {'error': 'Select a valid user type.'},
            status=400
        )
    role = _active_catalog_item(Role, fields['role'])
    if role is None:
        return JsonResponse(
            {'error': 'Select a valid role.'},
            status=400,
        )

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

    password, password_error = _resolve_registration_password(
        data,
        email,
        user_type,
        f"{fields['name']}#{fields['employeeCode']}",
    )
    if password_error:
        return password_error

    try:
        with transaction.atomic():

            user = User.objects.create_user(
                email=email,
                password=password,
                user_type=user_type,
                is_active=False,
                created_by=request.user,
            )

            UserProfile.objects.create(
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
def register_branch(request):
    access_error = _directory_write_access_error(request, 'add branches')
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
                is_active=False,
                created_by=request.user,
            )
            BranchProfile.objects.create(
                user=user,
                name=fields['branchName'],
                role='Branch',
                branch_code=fields['branchCode'],
                address=fields['address'],
                phone_number=fields['phone'],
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
    if (
        pending_user
        and not pending_user.is_active
        and pending_user.check_password(password)
    ):
        return JsonResponse(
            {'error': 'Your account is awaiting approval.'},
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
        },
    })


@require_POST
def logout_user(request):
    logout(request)
    return JsonResponse({'message': 'Signed out successfully.'})


@require_http_methods(['GET', 'POST'])
def account_profile(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({'error': 'Please sign in to view your profile.'}, status=401)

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
                else profile.role.name if profile.role else ''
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
        else:
            response_data.update({
                'roleId': profile.role_id,
                'department': (
                    profile.department.name if profile.department else ''
                ),
                'departmentId': profile.department_id,
                'officeCode': profile.office_code,
                'employeeCode': profile.employee_code,
                'branchAccess': profile.branch_access,
            })
        return JsonResponse(response_data)

    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)

    fields = _required_values(data, ('name', 'address', 'email', 'phone'))
    if is_branch:
        fields.update(_required_values(data, ('role', 'branchCode')))
    else:
        fields.update(_required_values(data, ('officeCode', 'employeeCode')))

    missing = [name for name, value in fields.items() if not value]
    if missing:
        return JsonResponse(
            {'error': f"Required fields are missing: {', '.join(missing)}."},
            status=400,
        )

    length_error = _field_length_error(
        fields,
        BRANCH_FIELD_LIMITS if is_branch else USER_FIELD_LIMITS,
    )
    if length_error:
        return length_error

    email = User.objects.normalize_email(fields['email'])
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)

    domain_error = _registration_email_domain_error(email)
    if domain_error:
        return domain_error

    if User.objects.filter(email__iexact=email).exclude(pk=request.user.pk).exists():
        return JsonResponse({'error': 'An account with this email already exists.'}, status=409)

    if is_branch:
        if BranchProfile.objects.filter(
            name__iexact=fields['name']
        ).exclude(pk=profile.pk).exists():
            return JsonResponse({'error': 'This branch name is already in use.'}, status=409)
        if BranchProfile.objects.filter(
            branch_code__iexact=fields['branchCode']
        ).exclude(pk=profile.pk).exists():
            return JsonResponse({'error': 'This branch code is already in use.'}, status=409)
    elif UserProfile.objects.filter(
        employee_code__iexact=fields['employeeCode']
    ).exclude(pk=profile.pk).exists():
        return JsonResponse({'error': 'This employee code is already in use.'}, status=409)

    if _phone_number_in_use(fields['phone'], exclude_user_id=request.user.pk):
        return JsonResponse({'error': 'This phone number is already in use.'}, status=409)

    branch_access = ''
    if not is_branch:
        branch_access = str(
            data.get('branchAccess', profile.branch_access)
        ).strip()
    if not is_branch and branch_access not in (
        'No branch access',
        'All branches',
        'Assigned branches',
    ):
        return JsonResponse(
            {'error': 'Select a valid branch access option.'},
            status=400,
        )

    if is_branch:
        proposed = {
            'email': email,
            'name': fields['name'],
            'role': fields['role'],
            'branchCode': fields['branchCode'],
            'address': fields['address'],
            'phone': fields['phone'],
        }
        current = {
            'email': request.user.email,
            'name': profile.name,
            'role': profile.role,
            'branchCode': profile.branch_code,
            'address': profile.address,
            'phone': profile.phone_number,
        }
        labels = {
            'email': 'Email',
            'name': 'Branch Name',
            'role': 'Role',
            'branchCode': 'Branch Code',
            'address': 'Address',
            'phone': 'Phone',
        }
        target_type = 'branch'
        label = 'Branch'
    else:
        proposed = {
            'email': email,
            'name': fields['name'],
            'officeCode': fields['officeCode'],
            'employeeCode': fields['employeeCode'],
            'address': fields['address'],
            'phone': fields['phone'],
            'branchAccess': branch_access,
        }
        current = {
            'email': request.user.email,
            'name': profile.name,
            'officeCode': profile.office_code,
            'employeeCode': profile.employee_code,
            'address': profile.address,
            'phone': profile.phone_number,
            'branchAccess': profile.branch_access,
        }
        labels = {
            'email': 'Email',
            'name': 'Name',
            'officeCode': 'Office Code',
            'employeeCode': 'Employee Code',
            'address': 'Address',
            'phone': 'Phone',
            'branchAccess': 'Branch Access',
        }
        target_type = 'user'
        label = 'User'

    changes = {
        field: value
        for field, value in proposed.items()
        if current[field] != value
    }
    if not changes:
        return JsonResponse({'message': 'No changes detected.'})

    display_changes = {
        labels[field]: value for field, value in changes.items()
    }
    return _stage_edit(
        request,
        target_type,
        request.user.pk,
        changes,
        display_changes,
        label,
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
        user.save(update_fields=['password', 'updated_at'])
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
