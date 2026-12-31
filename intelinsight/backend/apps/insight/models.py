
from django.db import models
from django.contrib.auth.models import (
    AbstractBaseUser,
    BaseUserManager,
    PermissionsMixin
)


class Role(models.Model):

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('inactive', 'Inactive'),
    ]

    name = models.CharField(max_length=100, unique=True)

    created_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='created_roles',
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='active'
    )

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Department(models.Model):

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('inactive', 'Inactive'),
    ]

    name = models.CharField(max_length=150, unique=True)

    created_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='created_departments',
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='active'
    )

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Workstream(models.Model):

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('inactive', 'Inactive'),
    ]

    name = models.CharField(max_length=150, unique=True)

    created_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='created_workstreams',
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='active'
    )

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class OfficeType(models.Model):
    type = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = 'office_type'
        ordering = ['type']

    def __str__(self):
        return self.type


class BranchAccess(models.Model):
    access = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = 'branch_access'
        ordering = ['access']

    def __str__(self):
        return self.access


class State(models.Model):
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = 'state'
        ordering = ['name']

    def __str__(self):
        return self.name


class CustomUserManager(BaseUserManager):

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Email is required")

        if 'is_approved' not in extra_fields and 'is_active' in extra_fields:
            extra_fields['is_approved'] = bool(extra_fields['is_active'])

        extra_fields.setdefault('is_approved', True)
        extra_fields.setdefault('status', 'active')
        if 'is_active' not in extra_fields:
            extra_fields['is_active'] = (
                bool(extra_fields['is_approved'])
                and extra_fields['status'] == 'active'
            )

        email = self.normalize_email(email)

        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)

        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_approved", True)
        extra_fields.setdefault("status", "active")
        extra_fields.setdefault("is_active", True)

        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):

    USER_TYPES = [
        ('department', 'Department'),
        ('admin', 'Admin'),
        ('super_admin', 'Super Admin'),
        ('manager', 'Manager'),
        ('branch', 'Branch'),
    ]

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('inactive', 'Inactive'),
    ]

    email = models.EmailField(unique=True)

    user_type = models.CharField(
        max_length=20,
        choices=USER_TYPES
    )

    is_active = models.BooleanField(default=True)
    is_approved = models.BooleanField(default=True)
    must_change_password = models.BooleanField(default=False)
    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='active',
    )
    is_staff = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        related_name='created_accounts',
        blank=True,
        null=True,
    )
    approved_by = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        related_name='approved_accounts',
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(blank=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = CustomUserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['user_type']

    def __str__(self):
        return self.email


class UserProfile(models.Model):

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='user_profile'
    )

    name = models.CharField(max_length=150)

    role = models.ForeignKey(
        Role,
        on_delete=models.PROTECT,
        related_name='user_profiles',
        blank=True,
        null=True,
    )

    roles = models.ManyToManyField(
        Role,
        related_name='assigned_user_profiles',
        blank=True,
    )

    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name='user_profiles',
        blank=True,
        null=True,
    )

    office_code = models.CharField(max_length=50, blank=True, default='')

    employee_code = models.CharField(
        max_length=50,
        unique=True
    )

    address = models.TextField()

    phone_number = models.CharField(max_length=15)

    branch_access = models.CharField(
        max_length=50,
        default='No branch access'
    )

    def __str__(self):
        return self.name


class BranchProfile(models.Model):

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='branch_profile'
    )

    name = models.CharField(max_length=150)

    role = models.CharField(max_length=100)

    branch_code = models.CharField(
        max_length=50,
        unique=True
    )

    address = models.TextField(blank=True, default='')

    phone_number = models.CharField(max_length=15, blank=True, default='')

    state = models.ForeignKey(
        State,
        on_delete=models.SET_NULL,
        related_name='branches',
        blank=True,
        null=True,
    )

    business_head = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='business_head_branches',
        blank=True,
        null=True,
    )

    state_head = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='state_head_branches',
        blank=True,
        null=True,
    )

    senior_regional_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='senior_regional_manager_branches',
        blank=True,
        null=True,
    )

    regional_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='regional_manager_branches',
        blank=True,
        null=True,
    )

    area_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='area_manager_branches',
        blank=True,
        null=True,
    )

    operations_head = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='operations_head_branches',
        blank=True,
        null=True,
    )

    general_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='general_manager_branches',
        blank=True,
        null=True,
    )

    state_operation_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='state_operation_manager_branches',
        blank=True,
        null=True,
    )

    zonal_operation_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='zonal_operation_manager_branches',
        blank=True,
        null=True,
    )

    area_operation_manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='area_operation_manager_branches',
        blank=True,
        null=True,
    )

    regional_admin = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='regional_admin_branches',
        blank=True,
        null=True,
    )

    infra_admin = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='infra_admin_branches',
        blank=True,
        null=True,
    )

    it_network_support = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='it_network_support_branches',
        blank=True,
        null=True,
    )

    def __str__(self):
        return self.name


class PendingEdit(models.Model):
    TARGET_CHOICES = [
        ('user', 'User'),
        ('branch', 'Branch'),
        ('role', 'Role'),
        ('department', 'Department'),
    ]

    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
    ]

    target_type = models.CharField(max_length=12, choices=TARGET_CHOICES)
    target_id = models.PositiveBigIntegerField()
    changes = models.JSONField()
    display_changes = models.JSONField()
    created_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='submitted_edits',
        blank=True,
        null=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='pending',
    )
    approved_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='approved_edits',
        blank=True,
        null=True,
    )
    approved_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['target_type', 'target_id'],
                condition=models.Q(status='pending'),
                name='uniq_pending_edit_per_target',
            ),
        ]


class PasswordResetChallenge(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='password_reset_challenge',
    )
    otp_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    verified_at = models.DateTimeField(blank=True, null=True)
    reset_token_hash = models.CharField(max_length=128, blank=True)
    reset_token_expires_at = models.DateTimeField(blank=True, null=True)
    used_at = models.DateTimeField(blank=True, null=True)

class PasswordResetOTP(models.Model):

    email = models.EmailField(db_index=True)

    otp_hash = models.CharField(max_length=256)

    created_at = models.DateTimeField(auto_now_add=True)

    expires_at = models.DateTimeField()

    attempts = models.PositiveIntegerField(default=0)

    is_used = models.BooleanField(default=False)

    def __str__(self):
        return self.email


class RoleMenuPermission(models.Model):
    role = models.OneToOneField(
        Role,
        on_delete=models.CASCADE,
        related_name='menu_permission',
    )
    enabled_menus = models.JSONField(default=list, blank=True)
    updated_by = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='updated_role_menu_permissions',
        blank=True,
        null=True,
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['role__name']

    def __str__(self):
        return f'Menu permissions for {self.role.name}'