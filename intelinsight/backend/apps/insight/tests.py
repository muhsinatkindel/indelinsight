import json
import re

from django.core import mail
from django.test import override_settings
from django.test import Client, TestCase

from .models import (
    BranchProfile,
    Department,
    PendingEdit,
    PasswordResetChallenge,
    Role,
    User,
    UserProfile,
)


class SharedAuthApiTests(TestCase):
    def get_role(self, name):
        return Role.objects.get_or_create(name=name)[0]

    def get_department(self, name):
        return Department.objects.get_or_create(name=name)[0]

    def post_json(self, path, data):
        return self.client.post(
            path,
            data=json.dumps(data),
            content_type='application/json',
        )

    def patch_json(self, path, data):
        return self.client.patch(
            path,
            data=json.dumps(data),
            content_type='application/json',
        )

    def authenticate_directory_manager(
        self,
        client=None,
        user_type='department',
        role='Department',
        department='IT Software Department',
    ):
        user = User.objects.create_user(
            email='directory-manager@indelmoney.com',
            password='A-strong-example-password-99',
            user_type=user_type,
        )
        UserProfile.objects.create(
            user=user,
            name='Directory Manager',
            role=self.get_role(role),
            department=self.get_department(department),
            office_code='OFF-MANAGER',
            employee_code='EMP-MANAGER',
            address='1 Manager Street',
            phone_number='5551234000',
        )
        (client or self.client).force_login(user)
        return user

    def create_it_software_employee(
        self,
        email,
        user_type='manager',
        role='Employee',
    ):
        user = User.objects.create_user(
            email=email,
            password='A-strong-example-password-100',
            user_type=user_type,
        )
        UserProfile.objects.create(
            user=user,
            name='IT Software Employee',
            role=self.get_role(role),
            department=self.get_department('IT Software Department'),
            office_code='OFF-IT',
            employee_code=f'EMP-{email.split("@")[0]}',
            address='2 IT Street',
            phone_number='5551234001',
        )
        return user

    def test_registration_options_return_database_roles_and_departments(self):
        Role.objects.create(name='Branch Manager')
        Role.objects.create(name='Employee')
        Department.objects.create(name='Operations')
        Department.objects.create(name='Finance')
        Department.objects.create(
            name='Pending Department',
            status='inactive',
        )
        Role.objects.create(name='Disabled Role', status='inactive')

        self.assertEqual(self.client.get('/api/registration-options/').status_code, 401)
        viewer = User.objects.create_user(
            email='options-viewer@indelmoney.com',
            password='A-strong-example-password-98',
            user_type='department',
        )
        self.client.force_login(viewer)

        response = self.client.get('/api/registration-options/')

        self.assertEqual(response.status_code, 200)
        options = response.json()
        self.assertEqual(
            options['roles'],
            [
                {'id': Role.objects.get(name='Branch Manager').pk, 'name': 'Branch Manager'},
                {'id': Role.objects.get(name='Employee').pk, 'name': 'Employee'},
            ],
        )
        self.assertEqual(
            options['departments'],
            [
                {'id': Department.objects.get(name='Finance').pk, 'name': 'Finance'},
                {'id': Department.objects.get(name='Operations').pk, 'name': 'Operations'},
            ],
        )

    def test_active_users_can_add_catalog_items_directly_as_active(self):
        forbidden = self.post_json('/api/departments/', {
            'name': 'Operations',
        })
        self.assertEqual(forbidden.status_code, 401)

        creator = User.objects.create_user(
            email='catalog-creator@example.com',
            password='A-strong-example-password-97',
            user_type='manager',
        )
        self.client.force_login(creator)

        department_response = self.post_json('/api/departments/', {
            'name': 'Operations',
        })
        role_response = self.post_json('/api/roles/', {
            'name': 'Branch Manager',
        })
        self.assertEqual(department_response.status_code, 201)
        self.assertEqual(role_response.status_code, 201)
        self.assertEqual(self.client.get('/api/departments/').status_code, 200)
        self.assertEqual(self.client.get('/api/roles/').status_code, 200)
        department_item = department_response.json()['item']
        role_item = role_response.json()['item']
        self.assertEqual(department_item['status'], 'active')
        self.assertEqual(role_item['status'], 'active')
        self.assertEqual(
            Department.objects.get(name='Operations').status,
            'active',
        )
        self.assertEqual(Role.objects.get(name='Branch Manager').status, 'active')
        self.assertIn(
            'Operations',
            [
                item['name']
                for item in self.client.get('/api/departments/').json()['items']
            ],
        )
        self.assertEqual(
            self.client.get('/api/roles/').json()['items'][0]['name'],
            'Branch Manager',
        )

        options = self.client.get('/api/registration-options/').json()
        self.assertIn(
            {'id': Department.objects.get(name='Operations').pk, 'name': 'Operations'},
            options['departments'],
        )
        self.assertIn(
            {'id': Role.objects.get(name='Branch Manager').pk, 'name': 'Branch Manager'},
            options['roles'],
        )
        self.assertIn(
            {'id': role_item['id'], 'name': 'Branch Manager'},
            options['roles'],
        )

    def test_any_active_user_can_register_and_view_users_and_branches(self):
        creator = User.objects.create_user(
            email='regular-admin@example.com',
            password='A-strong-example-password-112',
            user_type='admin',
        )
        role = Role.objects.create(name='General Employee', status='active')
        department = Department.objects.create(
            name='General Operations',
            status='active',
        )
        self.client.force_login(creator)

        user_response = self.post_json('/api/register/user/', {
            'name': 'New Employee',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-REGULAR',
            'employeeCode': 'EMP-REGULAR',
            'address': '5 Regular Street',
            'email': 'new-employee-regular@indelmoney.com',
            'phone': '5551234015',
            'password': 'A-strong-example-password-115',
        })
        branch_response = self.post_json('/api/register/branch/', {
            'branchName': 'Regular Branch',
            'role': 'Branch Office',
            'branchCode': 'BR-REGULAR',
            'email': 'regular-branch@indelmoney.com',
            'phone': '5551234016',
            'address': '6 Regular Street',
            'password': 'A-strong-example-password-116',
        })

        self.assertEqual(user_response.status_code, 201)
        self.assertEqual(branch_response.status_code, 201)
        self.assertEqual(self.client.get('/api/users/').status_code, 200)
        self.assertEqual(self.client.get('/api/branches/').status_code, 200)
        self.assertEqual(self.client.get('/api/departments/').status_code, 200)
        self.assertEqual(self.client.get('/api/roles/').status_code, 200)
        self.assertEqual(
            User.objects.get(email='new-employee-regular@indelmoney.com').created_by,
            creator,
        )
        self.assertEqual(
            User.objects.get(email='regular-branch@indelmoney.com').created_by,
            creator,
        )

    def test_all_active_account_types_see_all_users_and_creator_cannot_approve(self):
        role = self.get_role('Organization User')
        department = self.get_department('Operations')
        viewers = []

        for user_type in ('department', 'admin', 'super_admin', 'manager'):
            viewer = User.objects.create_user(
                email=f'{user_type}-viewer@example.com',
                password='A-strong-example-password-118',
                user_type=user_type,
            )
            UserProfile.objects.create(
                user=viewer,
                name=f'{user_type} Viewer',
                role=role,
                department=department,
                office_code=f'OFF-{user_type}',
                employee_code=f'EMP-{user_type}',
                address='1 Organization Street',
                phone_number='5551234018',
            )
            viewers.append(viewer)

        creator = viewers[0]
        pending_user = User.objects.create_user(
            email='pending-visible@example.com',
            password='A-strong-example-password-119',
            user_type='manager',
            is_active=False,
            created_by=creator,
        )
        UserProfile.objects.create(
            user=pending_user,
            name='Pending Visible User',
            role=role,
            department=department,
            office_code='OFF-PENDING-VISIBLE',
            employee_code='EMP-PENDING-VISIBLE',
            address='2 Organization Street',
            phone_number='5551234019',
        )

        expected_ids = {viewer.pk for viewer in viewers} | {pending_user.pk}
        for viewer in viewers:
            self.client.force_login(viewer)
            response = self.client.get('/api/users/')
            self.assertEqual(response.status_code, 200)
            self.assertTrue(
                expected_ids.issubset(
                    {item['id'] for item in response.json()['items']}
                )
            )

        self.client.force_login(creator)
        self.assertEqual(
            self.post_json(
                f'/api/users/{pending_user.pk}/approve/',
                {},
            ).status_code,
            403,
        )

        self.client.force_login(viewers[1])
        self.assertEqual(
            self.post_json(
                f'/api/users/{pending_user.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        listed_user = next(
            item
            for item in self.client.get('/api/users/').json()['items']
            if item['id'] == pending_user.pk
        )
        self.assertTrue(listed_user['isActive'])

    def test_django_superuser_can_add_users_branches_roles_and_departments(self):
        superuser = User.objects.create_superuser(
            email='root@example.com',
            password='A-strong-example-password-106',
            user_type='super_admin',
        )
        self.client.force_login(superuser)

        access_response = self.client.get('/api/access/')
        self.assertEqual(access_response.status_code, 200)
        self.assertTrue(access_response.json()['isSuperuser'])

        department_response = self.post_json('/api/departments/', {
            'name': 'IT Software Department',
        })
        role_response = self.post_json('/api/roles/', {
            'name': 'Department',
        })
        self.assertEqual(department_response.status_code, 201)
        self.assertEqual(role_response.status_code, 201)
        department_id = department_response.json()['item']['id']
        role_id = role_response.json()['item']['id']
        self.assertEqual(
            Department.objects.get(pk=department_id).status,
            'active',
        )
        self.assertEqual(Role.objects.get(pk=role_id).status, 'active')

        approver = User.objects.create_user(
            email='other-approver@indelmoney.com',
            password='A-strong-example-password-109',
            user_type='admin',
        )

        self.client.force_login(superuser)
        user_response = self.post_json('/api/register/user/', {
            'name': 'New Employee',
            'role': role_response.json()['item']['id'],
            'userType': 'department',
            'department': department_response.json()['item']['id'],
            'officeCode': 'OFF-ROOT',
            'employeeCode': 'EMP-ROOT',
            'address': '5 Root Street',
            'email': 'new-employee@indelmoney.com',
            'phone': '5551234005',
            'password': 'A-strong-example-password-107',
        })
        branch_response = self.post_json('/api/register/branch/', {
            'branchName': 'Root Branch',
            'role': 'Branch Office',
            'branchCode': 'BR-ROOT',
            'email': 'root-branch@indelmoney.com',
            'phone': '5551234006',
            'address': '6 Root Street',
            'password': 'A-strong-example-password-108',
        })

        self.assertEqual(user_response.status_code, 201)
        self.assertEqual(branch_response.status_code, 201)
        created_user = User.objects.get(email='new-employee@indelmoney.com')
        self.assertEqual(
            created_user.created_by,
            superuser,
        )
        self.assertEqual(
            User.objects.get(email='root-branch@indelmoney.com').created_by,
            superuser,
        )
        self.assertEqual(
            self.post_json(
                f'/api/users/{created_user.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        created_branch = User.objects.get(email='root-branch@indelmoney.com')
        self.assertEqual(
            self.post_json(
                f'/api/branches/{created_branch.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(
                f'/api/users/{created_user.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.post_json(
                f'/api/branches/{created_branch.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        created_user.refresh_from_db()
        created_branch.refresh_from_db()
        self.assertTrue(created_user.is_active)
        self.assertTrue(created_branch.is_active)
        login_response = self.post_json('/api/login/', {
            'email': created_user.email,
            'password': 'A-strong-example-password-107',
        })
        self.assertEqual(login_response.status_code, 200)

    def test_user_registration_creates_login_and_profile(self):
        creator = self.authenticate_directory_manager()
        role = self.get_role('Area Manager')
        department = self.get_department('Operations')
        response = self.post_json('/api/register/user/', {
            'name': 'Alex Example',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-101',
            'employeeCode': 'EMP-101',
            'address': '10 Example Street',
            'email': 'alex@indelmoney.com',
            'phone': '5551234567',
            'branchAccess': 'No branch access',
            'password': 'A-strong-example-password-94',
        })

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email='alex@indelmoney.com')
        self.assertTrue(user.check_password('A-strong-example-password-94'))
        self.assertFalse(user.is_active)
        self.assertEqual(user.created_by, creator)
        self.assertIsNotNone(user.created_at)
        self.assertEqual(user.user_type, 'department')
        self.assertEqual(user.user_profile.name, 'Alex Example')
        self.assertEqual(user.user_profile.department_id, department.pk)
        self.assertEqual(user.user_profile.role_id, role.pk)
        self.assertEqual(user.user_profile.office_code, 'OFF-101')
        self.assertEqual(user.user_profile.employee_code, 'EMP-101')
        self.assertEqual(user.user_profile.address, '10 Example Street')
        self.assertEqual(user.user_profile.phone_number, '5551234567')
        self.assertEqual(
            user.user_profile.branch_access,
            'No branch access',
        )

        listed_user = next(
            item for item in self.client.get('/api/users/').json()['items']
            if item['id'] == user.pk
        )
        self.assertEqual(listed_user['createdById'], creator.pk)
        self.assertEqual(listed_user['createdBy'], creator.email)
        self.assertTrue(listed_user['createdAt'])

        login_response = self.post_json('/api/login/', {
            'email': 'alex@indelmoney.com',
            'password': 'A-strong-example-password-94',
        })
        self.assertEqual(login_response.status_code, 403)
        self.assertEqual(
            login_response.json()['error'],
            'Your account is awaiting approval.',
        )

        self.assertEqual(
            self.post_json(f'/api/users/{user.pk}/approve/', {}).status_code,
            403,
        )
        approver = User.objects.create_user(
            email='approver@example.com',
            password='A-strong-example-password-100',
            user_type='admin',
        )
        self.client.force_login(approver)
        approval_response = self.post_json(
            f'/api/users/{user.pk}/approve/',
            {},
        )
        self.assertEqual(approval_response.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        listed_user = next(
            item for item in self.client.get('/api/users/').json()['items']
            if item['id'] == user.pk
        )
        self.assertTrue(listed_user['isActive'])

        login_response = self.post_json('/api/login/', {
            'email': 'alex@indelmoney.com',
            'password': 'A-strong-example-password-94',
        })
        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(login_response.json()['user']['email'], 'alex@indelmoney.com')
        self.assertEqual(
            int(self.client.session['_auth_user_id']),
            user.pk,
        )

    def test_user_without_department_is_rejected(self):
        self.authenticate_directory_manager()
        role = self.get_role('Employee')
        response = self.post_json('/api/register/user/', {
            'name': 'Sam Example',
            'role': role.pk,
            'userType': 'department',
            'department': '',
            'officeCode': 'OFF-102',
            'employeeCode': 'EMP-102',
            'address': '11 Example Street',
            'email': 'sam@indelmoney.com',
            'phone': '5551234568',
            'password': 'A-strong-example-password-95',
        })

        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(email='sam@indelmoney.com').exists())

    def test_super_admin_registration_preserves_department_assignment(self):
        creator = self.authenticate_directory_manager()
        role = self.get_role('Department')
        department = self.get_department('IT Software Department')
        response = self.post_json('/api/register/user/', {
            'name': 'IT Super Admin',
            'role': role.pk,
            'userType': 'super_admin',
            'department': department.pk,
            'officeCode': 'OFF-SUPER',
            'employeeCode': 'EMP-SUPER',
            'address': '4 IT Street',
            'email': 'it-super-admin@indelmoney.com',
            'phone': '5551234004',
            'branchAccess': 'No branch access',
            'password': 'A-strong-example-password-104',
        })

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email='it-super-admin@indelmoney.com')
        self.assertFalse(user.is_active)
        self.assertEqual(user.created_by, creator)
        self.assertEqual(
            user.user_profile.department.name,
            department.name,
        )

    def test_superuser_can_approve_another_users_account_and_enable_login(self):
        creator = self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')
        registration_response = self.post_json('/api/register/user/', {
            'name': 'Pending Employee',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-PENDING',
            'employeeCode': 'EMP-PENDING',
            'address': '7 Pending Street',
            'email': 'pending-employee@indelmoney.com',
            'phone': '5551234007',
            'password': 'A-strong-example-password-109',
        })
        self.assertEqual(registration_response.status_code, 201)

        pending_user = User.objects.get(email='pending-employee@indelmoney.com')
        self.assertEqual(pending_user.created_by, creator)
        superuser = User.objects.create_superuser(
            email='approving-root@example.com',
            password='A-strong-example-password-110',
            user_type='super_admin',
        )
        self.client.force_login(superuser)

        approval_response = self.post_json(
            f'/api/users/{pending_user.pk}/approve/',
            {},
        )
        self.assertEqual(approval_response.status_code, 200)
        pending_user.refresh_from_db()
        self.assertTrue(pending_user.is_active)

        login_response = self.post_json('/api/login/', {
            'email': pending_user.email,
            'password': 'A-strong-example-password-109',
        })
        self.assertEqual(login_response.status_code, 200)

    def test_branch_registration_uses_shared_login(self):
        creator = self.authenticate_directory_manager()
        response = self.post_json('/api/register/branch/', {
            'branchName': 'North Branch',
            'role': 'Branch Office',
            'branchCode': 'BR-101',
            'email': 'north@indelmoney.com',
            'phone': '5551234569',
            'address': '12 Example Street',
            'password': 'A-strong-example-password-96',
        })

        self.assertEqual(response.status_code, 201)
        branch_user = User.objects.get(email='north@indelmoney.com')
        self.assertEqual(branch_user.user_type, 'branch')
        self.assertTrue(branch_user.check_password('A-strong-example-password-96'))
        self.assertFalse(branch_user.is_active)
        self.assertEqual(branch_user.created_by, creator)
        self.assertIsNotNone(branch_user.created_at)
        branch_profile = BranchProfile.objects.get(user=branch_user)
        self.assertEqual(branch_profile.name, 'North Branch')
        self.assertEqual(branch_profile.role, 'Branch')
        self.assertEqual(branch_profile.branch_code, 'BR-101')
        self.assertEqual(branch_profile.address, '12 Example Street')
        self.assertEqual(branch_profile.phone_number, '5551234569')

        login_response = self.post_json('/api/login/', {
            'email': 'north@indelmoney.com',
            'password': 'A-strong-example-password-96',
        })
        self.assertEqual(login_response.status_code, 403)

        self.assertEqual(
            self.post_json(
                f'/api/branches/{branch_user.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        approver = User.objects.create_user(
            email='branch-approver@example.com',
            password='A-strong-example-password-100',
            user_type='manager',
        )
        self.client.force_login(approver)
        approval_response = self.post_json(
            f'/api/branches/{branch_user.pk}/approve/',
            {},
        )
        self.assertEqual(approval_response.status_code, 200)
        branch_user.refresh_from_db()
        self.assertTrue(branch_user.is_active)

        login_response = self.post_json('/api/login/', {
            'email': 'north@indelmoney.com',
            'password': 'A-strong-example-password-96',
        })
        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(login_response.json()['user']['userType'], 'branch')

    def test_active_users_submit_user_and_branch_edits_for_approval(self):
        target_user = User.objects.create_user(
            email='target@example.com',
            password='A-strong-example-password-90',
            user_type='department',
        )
        target_profile = UserProfile.objects.create(
            user=target_user,
            name='Target User',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='OFF-TARGET',
            employee_code='EMP-TARGET',
            address='2 Target Street',
            phone_number='5551234001',
        )
        branch_user = User.objects.create_user(
            email='target-branch@example.com',
            password='A-strong-example-password-91',
            user_type='branch',
        )
        branch_profile = BranchProfile.objects.create(
            user=branch_user,
            name='Target Branch',
            role='Branch Office',
            branch_code='BR-TARGET',
            address='3 Target Street',
            phone_number='5551234002',
        )

        self.assertEqual(self.client.get('/api/users/').status_code, 401)
        self.assertEqual(self.client.get('/api/branches/').status_code, 401)
        editor = User.objects.create_user(
            email='directory-editor@example.com',
            password='A-strong-example-password-92',
            user_type='manager',
        )
        self.client.force_login(editor)
        self.assertEqual(self.client.get('/api/users/').status_code, 200)
        self.assertEqual(self.client.get('/api/branches/').status_code, 200)

        new_role = self.get_role('Area Manager')
        new_department = self.get_department('Finance')
        user_data = {
            'name': 'Updated User',
            'role': str(new_role.pk),
            'department': str(new_department.pk),
            'officeCode': 'OFF-UPDATED',
            'employeeCode': 'EMP-UPDATED',
            'address': 'Updated target street',
            'email': 'target-updated@indelmoney.com',
            'phone': '5551234099',
            'branchAccess': 'All branches',
        }
        branch_data = {
            'name': 'Updated Branch',
            'role': 'Regional Branch',
            'branchCode': 'BR-UPDATED',
            'address': 'Updated branch street',
            'phone': '5551234098',
            'email': 'target-branch-updated@indelmoney.com',
        }
        self.assertEqual(
            self.patch_json(
                f'/api/users/{target_user.pk}/',
                {**user_data, 'email': 'blocked@gmail.com'},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.patch_json(
                f'/api/users/{target_user.pk}/',
                {**user_data, 'phone': '5551234002'},
            ).status_code,
            409,
        )
        self.assertEqual(
            self.patch_json(
                f'/api/branches/{branch_user.pk}/',
                {**branch_data, 'email': 'blocked@gmail.com'},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.patch_json(
                f'/api/branches/{branch_user.pk}/',
                {**branch_data, 'phone': '5551234001'},
            ).status_code,
            409,
        )
        user_edit_response = self.patch_json(
            f'/api/users/{target_user.pk}/',
            user_data,
        )
        branch_edit_response = self.patch_json(
            f'/api/branches/{branch_user.pk}/',
            branch_data,
        )
        self.assertEqual(user_edit_response.status_code, 202)
        self.assertEqual(branch_edit_response.status_code, 202)
        self.assertEqual(target_user.email, 'target@example.com')
        self.assertEqual(branch_user.email, 'target-branch@example.com')
        self.assertEqual(
            user_edit_response.json()['pendingEdit']['displayChanges']['Role'],
            'Area Manager',
        )

        user_edit = PendingEdit.objects.get(
            target_type='user',
            target_id=target_user.pk,
            status='pending',
        )
        branch_edit = PendingEdit.objects.get(
            target_type='branch',
            target_id=branch_user.pk,
            status='pending',
        )
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{user_edit.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{branch_edit.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/', user_data).status_code,
            409,
        )

        approver = User.objects.create_user(
            email='directory-approver@example.com',
            password='A-strong-example-password-93',
            user_type='admin',
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{user_edit.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{branch_edit.pk}/approve/',
                {},
            ).status_code,
            200,
        )

        target_profile.refresh_from_db()
        branch_profile.refresh_from_db()
        target_user.refresh_from_db()
        branch_user.refresh_from_db()
        self.assertEqual(target_user.email, 'target-updated@indelmoney.com')
        self.assertEqual(target_profile.name, 'Updated User')
        self.assertEqual(target_profile.role_id, new_role.pk)
        self.assertEqual(target_profile.department_id, new_department.pk)
        self.assertEqual(target_profile.employee_code, 'EMP-UPDATED')
        self.assertEqual(target_profile.branch_access, 'All branches')
        self.assertEqual(branch_user.email, 'target-branch-updated@indelmoney.com')
        self.assertEqual(branch_profile.name, 'Updated Branch')
        self.assertEqual(branch_profile.branch_code, 'BR-UPDATED')

    def test_role_and_department_edits_save_directly(self):
        editor = User.objects.create_user(
            email='catalog-editor@example.com',
            password='A-strong-example-password-94',
            user_type='manager',
        )
        role = Role.objects.create(name='Existing Role', status='active')
        department = Department.objects.create(
            name='Existing Department',
            status='active',
        )
        self.client.force_login(editor)

        role_response = self.patch_json(
            f'/api/roles/{role.pk}/',
            {'name': 'Updated Role'},
        )
        department_response = self.patch_json(
            f'/api/departments/{department.pk}/',
            {'name': 'Updated Department'},
        )
        self.assertEqual(role_response.status_code, 200)
        self.assertEqual(department_response.status_code, 200)

        role.refresh_from_db()
        department.refresh_from_db()
        self.assertEqual(role.name, 'Updated Role')
        self.assertEqual(department.name, 'Updated Department')

    def test_django_superuser_can_approve_any_branch_user_role_department_and_edit(self):
        creator = self.authenticate_directory_manager()
        base_role = self.get_role('Employee')
        base_department = self.get_department('Operations')

        dept_res = self.post_json('/api/departments/', {'name': 'Other Dept'})
        role_res = self.post_json('/api/roles/', {'name': 'Other Role'})
        self.assertEqual(dept_res.status_code, 201)
        self.assertEqual(role_res.status_code, 201)
        self.assertEqual(dept_res.json()['item']['status'], 'active')
        self.assertEqual(role_res.json()['item']['status'], 'active')
        pending_dept_id = dept_res.json()['item']['id']
        pending_role_id = role_res.json()['item']['id']

        user_res = self.post_json('/api/register/user/', {
            'name': 'Other Pending User',
            'role': base_role.pk,
            'userType': 'department',
            'department': base_department.pk,
            'officeCode': 'OFF-SU-1',
            'employeeCode': 'EMP-SU-1',
            'address': '10 Approval Street',
            'email': 'other-pending-user@indelmoney.com',
            'phone': '5551234111',
            'password': 'A-strong-example-password-121',
        })
        branch_res = self.post_json('/api/register/branch/', {
            'branchName': 'Other Pending Branch',
            'role': 'Branch Office',
            'branchCode': 'BR-SU-1',
            'email': 'other-pending-branch@indelmoney.com',
            'phone': '5551234112',
            'address': '11 Approval Street',
            'password': 'A-strong-example-password-122',
        })
        self.assertEqual(user_res.status_code, 201)
        self.assertEqual(branch_res.status_code, 201)
        pending_user = User.objects.get(email='other-pending-user@indelmoney.com')
        pending_branch = User.objects.get(email='other-pending-branch@indelmoney.com')

        superuser = User.objects.create_superuser(
            email='super-approver@example.com',
            password='A-strong-example-password-120',
            user_type='super_admin',
        )
        self.client.force_login(superuser)

        for approve_url in (
            f'/api/users/{pending_user.pk}/approve/',
            f'/api/branches/{pending_branch.pk}/approve/',
        ):
            self.assertEqual(self.post_json(approve_url, {}).status_code, 200)

        pending_user.refresh_from_db()
        pending_branch.refresh_from_db()
        self.assertTrue(pending_user.is_active)
        self.assertTrue(pending_branch.is_active)

        # Pending edits submitted by another user can be approved by superuser.
        self.client.force_login(creator)
        other_edits = [
            self.patch_json(f'/api/users/{pending_user.pk}/', {
                'name': 'User Edited By Other',
                'role': str(pending_role_id),
                'department': str(pending_dept_id),
                'officeCode': 'OFF-SU-2',
                'employeeCode': 'EMP-SU-2',
                'address': '12 Approval Street',
                'email': 'other-edited-user@indelmoney.com',
                'phone': '5551234113',
                'branchAccess': 'All branches',
            }),
            self.patch_json(f'/api/branches/{pending_branch.pk}/', {
                'name': 'Branch Edited By Other',
                'role': 'Regional Office',
                'branchCode': 'BR-SU-2',
                'address': '13 Approval Street',
                'phone': '5551234114',
                'email': 'other-edited-branch@indelmoney.com',
            }),
        ]
        for res in other_edits:
            self.assertEqual(res.status_code, 202)

        self.client.force_login(superuser)
        for res in other_edits:
            edit_id = res.json()['pendingEdit']['id']
            self.assertEqual(
                self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
                200,
            )

        pending_user.refresh_from_db()
        pending_branch.refresh_from_db()
        self.assertEqual(pending_user.user_profile.name, 'User Edited By Other')
        self.assertEqual(pending_branch.branch_profile.name, 'Branch Edited By Other')

        # Pending edits submitted by the superuser themselves cannot be approved by the superuser.
        self_edits = [
            self.patch_json(f'/api/users/{pending_user.pk}/', {
                'name': 'User Edited By Superuser',
                'role': str(pending_role_id),
                'department': str(pending_dept_id),
                'officeCode': 'OFF-SU-3',
                'employeeCode': 'EMP-SU-3',
                'address': '14 Approval Street',
                'email': 'su-edited-user@indelmoney.com',
                'phone': '5551234115',
                'branchAccess': 'Assigned branches',
            }),
            self.patch_json(f'/api/branches/{pending_branch.pk}/', {
                'name': 'Branch Edited By Superuser',
                'role': 'Head Office',
                'branchCode': 'BR-SU-3',
                'address': '15 Approval Street',
                'phone': '5551234116',
                'email': 'su-edited-branch@indelmoney.com',
            }),
        ]
        for res in self_edits:
            self.assertEqual(res.status_code, 202)
            edit_id = res.json()['pendingEdit']['id']
            self.assertEqual(
                self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
                403,
            )

        self.client.force_login(creator)
        for res in self_edits:
            edit_id = res.json()['pendingEdit']['id']
            self.assertEqual(
                self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
                200,
            )

        pending_user.refresh_from_db()
        pending_branch.refresh_from_db()
        self.assertEqual(pending_user.user_profile.name, 'User Edited By Superuser')
        self.assertEqual(pending_branch.branch_profile.name, 'Branch Edited By Superuser')

    def test_logout_clears_the_authenticated_session(self):
        user = User.objects.create_user(
            email='logout@example.com',
            password='A-strong-example-password-101',
            user_type='department',
        )
        self.client.force_login(user)

        response = self.post_json('/api/logout/', {})

        self.assertEqual(response.status_code, 200)
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_login_remember_option_controls_session_expiry(self):
        user = User.objects.create_user(
            email='remember@example.com',
            password='A-strong-example-password-101',
            user_type='department',
        )
        response = self.post_json('/api/login/', {
            'email': user.email,
            'password': 'A-strong-example-password-101',
            'remember': True,
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.client.session.get_expiry_age(),
            60 * 60 * 24 * 14,
        )

        self.client.logout()
        response = self.post_json('/api/login/', {
            'email': user.email,
            'password': 'A-strong-example-password-101',
            'remember': False,
        })
        self.assertEqual(response.status_code, 200)
        self.assertTrue(self.client.session.get_expire_at_browser_close())

    def test_profile_requires_authentication(self):
        response = self.client.get('/api/profile/')

        self.assertEqual(response.status_code, 401)

    def test_user_can_view_and_update_their_profile(self):
        user = User.objects.create_user(
            email='profile-user@example.com',
            password='A-strong-example-password-102',
            user_type='department',
        )
        UserProfile.objects.create(
            user=user,
            name='Initial User',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='OFF-201',
            employee_code='EMP-201',
            address='Initial address',
            phone_number='5551234501',
        )
        self.client.force_login(user)

        get_response = self.client.get('/api/profile/')
        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(get_response.json()['profileType'], 'user')
        self.assertEqual(get_response.json()['employeeCode'], 'EMP-201')

        self.assertEqual(
            self.post_json('/api/profile/', {
                'name': 'Updated User',
                'officeCode': 'OFF-202',
                'employeeCode': 'EMP-202',
                'address': 'Updated address',
                'email': 'blocked@gmail.com',
                'phone': '5551234502',
                'branchAccess': 'All branches',
            }).status_code,
            400,
        )

        update_response = self.post_json('/api/profile/', {
            'name': 'Updated User',
            'role': 'Area Manager',
            'department': 'Finance',
            'officeCode': 'OFF-202',
            'employeeCode': 'EMP-202',
            'address': 'Updated address',
            'email': 'updated-profile-user@indelmoney.com',
            'phone': '5551234502',
            'branchAccess': 'All branches',
        })

        self.assertEqual(update_response.status_code, 202)
        edit = PendingEdit.objects.get(
            target_type='user',
            target_id=user.pk,
            status='pending',
        )
        self.assertEqual(
            self.client.get('/api/profile/').json()['pendingEdit']['id'],
            edit.pk,
        )
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{edit.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        user.refresh_from_db()
        user.user_profile.refresh_from_db()
        self.assertEqual(user.email, 'profile-user@example.com')
        self.assertEqual(user.user_profile.name, 'Initial User')

        approver = User.objects.create_user(
            email='profile-approver@example.com',
            password='A-strong-example-password-101',
            user_type='manager',
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{edit.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        user.refresh_from_db()
        user.user_profile.refresh_from_db()
        self.assertEqual(user.email, 'updated-profile-user@indelmoney.com')
        self.assertEqual(user.user_profile.name, 'Updated User')
        self.assertEqual(user.user_profile.role.name, 'Employee')
        self.assertEqual(user.user_profile.department.name, 'Operations')
        self.assertEqual(user.user_profile.employee_code, 'EMP-202')
        self.assertEqual(user.user_profile.branch_access, 'All branches')
        self.assertEqual(
            self.post_json('/api/register/branch/', {}).status_code,
            400,
        )

    def test_branch_user_can_view_and_update_their_profile(self):
        user = User.objects.create_user(
            email='profile-branch@example.com',
            password='A-strong-example-password-103',
            user_type='branch',
        )
        BranchProfile.objects.create(
            user=user,
            name='Initial Branch',
            role='Branch Office',
            branch_code='BR-201',
            address='Initial branch address',
            phone_number='5551234503',
        )
        self.client.force_login(user)

        get_response = self.client.get('/api/profile/')
        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(get_response.json()['profileType'], 'branch')
        self.assertEqual(get_response.json()['branchCode'], 'BR-201')

        update_response = self.post_json('/api/profile/', {
            'name': 'Updated Branch',
            'role': 'Regional Branch',
            'branchCode': 'BR-202',
            'address': 'Updated branch address',
            'email': 'updated-profile-branch@indelmoney.com',
            'phone': '5551234504',
        })

        self.assertEqual(update_response.status_code, 202)
        edit = PendingEdit.objects.get(
            target_type='branch',
            target_id=user.pk,
            status='pending',
        )
        user.refresh_from_db()
        user.branch_profile.refresh_from_db()
        self.assertEqual(user.email, 'profile-branch@example.com')
        self.assertEqual(user.branch_profile.name, 'Initial Branch')
        self.assertEqual(user.branch_profile.branch_code, 'BR-201')
        self.assertEqual(user.branch_profile.address, 'Initial branch address')
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{edit.pk}/approve/',
                {},
            ).status_code,
            403,
        )

        approver = User.objects.create_user(
            email='branch-profile-approver@example.com',
            password='A-strong-example-password-104',
            user_type='manager',
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{edit.pk}/approve/',
                {},
            ).status_code,
            200,
        )
        user.refresh_from_db()
        user.branch_profile.refresh_from_db()
        self.assertEqual(user.email, 'updated-profile-branch@indelmoney.com')
        self.assertEqual(user.branch_profile.name, 'Updated Branch')
        self.assertEqual(user.branch_profile.branch_code, 'BR-202')
        self.assertEqual(
            user.branch_profile.address,
            'Updated branch address',
        )

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        EMAIL_HOST_PASSWORD='test-app-password',
        DEFAULT_FROM_EMAIL='tkmuhsina658@gmail.com',
    )
    def test_password_reset_otp_changes_password_and_allows_login(self):
        user = User.objects.create_user(
            email='reset@indelmoney.com',
            password='Original-strong-password-2026!',
            user_type='department',
        )

        request_response = self.post_json('/api/password-reset/request/', {
            'email': user.email,
        })

        self.assertEqual(request_response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].from_email, 'tkmuhsina658@gmail.com')
        self.assertEqual(mail.outbox[0].to, [user.email])

        resend_response = self.post_json('/api/password-reset/request/', {
            'email': user.email,
        })
        self.assertEqual(resend_response.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(mail.outbox[1].to, [user.email])
        otp = re.search(r'\b\d{6}\b', mail.outbox[1].body).group()

        verify_response = self.post_json('/api/password-reset/verify/', {
            'email': user.email,
            'otp': otp,
        })

        self.assertEqual(verify_response.status_code, 200)
        reset_token = verify_response.json()['resetToken']
        new_password = 'New-strong-password-2026!'

        mismatch_response = self.post_json('/api/password-reset/complete/', {
            'email': user.email,
            'resetToken': reset_token,
            'password': new_password,
            'confirmPassword': 'Does-not-match-2026!',
        })
        self.assertEqual(mismatch_response.status_code, 400)

        complete_response = self.post_json('/api/password-reset/complete/', {
            'email': user.email,
            'resetToken': reset_token,
            'password': new_password,
            'confirmPassword': new_password,
        })
        self.assertEqual(complete_response.status_code, 200)

        user.refresh_from_db()
        self.assertTrue(user.check_password(new_password))
        challenge = PasswordResetChallenge.objects.get(user=user)
        self.assertIsNotNone(challenge.used_at)

        old_login = self.post_json('/api/login/', {
            'email': user.email,
            'password': 'Original-strong-password-2026!',
        })
        new_login = self.post_json('/api/login/', {
            'email': user.email,
            'password': new_password,
        })
        self.assertEqual(old_login.status_code, 401)
        self.assertEqual(new_login.status_code, 200)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        EMAIL_HOST_PASSWORD='test-app-password',
        DEFAULT_FROM_EMAIL='prosper_alerts@indelmoney.in',
    )
    def test_password_reset_allows_only_configured_organization_domains(self):
        gmail_user = User.objects.create_user(
            email='tester@gmail.com',
            password='Original-strong-password-2026!',
            user_type='department',
        )

        for blocked_email in ('tester@gmail.com', 'external@example.com'):
            blocked_res = self.post_json('/api/password-reset/request/', {
                'email': blocked_email,
            })
            self.assertEqual(blocked_res.status_code, 400)
            self.assertEqual(
                blocked_res.json()['error'],
                'Password reset is only available for organization email addresses.',
            )

        self.assertEqual(len(mail.outbox), 0)
        self.assertFalse(
            PasswordResetChallenge.objects.filter(user=gmail_user).exists()
        )

        for domain in ('indelmoney.com', 'indelmoney.in', 'indelmoney.org'):
            org_user = User.objects.create_user(
                email=f'member@{domain}',
                password='Original-strong-password-2026!',
                user_type='department',
            )
            res = self.post_json('/api/password-reset/request/', {
                'email': org_user.email,
            })
            self.assertEqual(res.status_code, 200)

        self.assertEqual(len(mail.outbox), 3)
        self.assertEqual(
            [msg.to[0] for msg in mail.outbox],
            [
                'member@indelmoney.com',
                'member@indelmoney.in',
                'member@indelmoney.org',
            ],
        )

    def test_active_user_can_register_super_admin_pending_other_approval(self):
        creator = self.authenticate_directory_manager(role='Employee')
        role = Role.objects.create(name='Administrator', status='active')
        department = self.get_department('Operations')
        response = self.post_json('/api/register/user/', {
            'name': 'Unauthorized Admin',
            'role': role.pk,
            'userType': 'super_admin',
            'department': department.pk,
            'officeCode': 'OFF-103',
            'employeeCode': 'EMP-103',
            'address': '13 Example Street',
            'email': 'admin@indelmoney.com',
            'phone': '5551234570',
            'password': 'A-strong-example-password-97',
        })

        self.assertEqual(response.status_code, 201)
        elevated_user = User.objects.get(email='admin@indelmoney.com')
        self.assertFalse(elevated_user.is_active)
        self.assertEqual(elevated_user.created_by, creator)
        self.assertEqual(elevated_user.user_profile.role_id, role.pk)
        self.assertEqual(
            self.post_json(
                f'/api/users/{elevated_user.pk}/approve/',
                {},
            ).status_code,
            403,
        )

    def test_csrf_endpoint_provides_token_required_by_registration(self):
        client = Client(enforce_csrf_checks=True)
        self.authenticate_directory_manager(client=client)
        csrf_response = client.get('/api/csrf/')
        self.assertEqual(csrf_response.status_code, 200)
        token = csrf_response.json()['csrfToken']

        response = client.post(
            '/api/register/branch/',
            data=json.dumps({
                'branchName': 'Protected Branch',
                'role': 'Branch Office',
                'branchCode': 'BR-102',
                'email': 'protected@indelmoney.com',
                'phone': '5551234571',
                'address': '14 Example Street',
                'password': 'A-strong-example-password-98',
            }),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(response.status_code, 201)

    def test_duplicate_registration_fields_return_field_errors(self):
        existing = self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')

        branch_create = self.post_json('/api/register/branch/', {
            'branchName': 'Existing Branch',
            'role': 'Branch Office',
            'branchCode': 'BR-EXISTING',
            'email': 'existing-branch@indelmoney.com',
            'phone': '5551234990',
            'address': '14 Example Street',
            'password': 'A-strong-example-password-198',
        })
        self.assertEqual(branch_create.status_code, 201)

        user_res = self.post_json('/api/register/user/', {
            'name': 'Duplicate User',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DUP',
            'employeeCode': existing.user_profile.employee_code.lower(),
            'address': '15 Example Street',
            'email': existing.email.upper(),
            'phone': existing.user_profile.phone_number,
            'password': 'A-strong-example-password-199',
        })
        branch_res = self.post_json('/api/register/branch/', {
            'branchName': 'existing branch',
            'role': 'Branch Office',
            'branchCode': 'br-existing',
            'email': existing.email.upper(),
            'phone': '5551234990',
            'address': '16 Example Street',
            'password': 'A-strong-example-password-200',
        })

        self.assertEqual(user_res.status_code, 409)
        self.assertEqual(user_res.json()['field'], 'email')
        self.assertEqual(user_res.json()['fieldErrors'], {
            'email': 'An account with this email already exists.',
            'employeeCode': 'This employee code is already in use.',
            'phone': 'This phone number is already in use.',
        })

        self.assertEqual(branch_res.status_code, 409)
        self.assertEqual(branch_res.json()['field'], 'branchName')
        self.assertEqual(branch_res.json()['fieldErrors'], {
            'branchName': 'This branch name is already in use.',
            'email': 'An account with this email already exists.',
            'branchCode': 'This branch code is already in use.',
            'phone': 'This phone number is already in use.',
        })

        user_phone_res = self.post_json('/api/register/user/', {
            'name': 'Duplicate Phone User',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DUP-2',
            'employeeCode': 'EMP-DUP-2',
            'address': '17 Example Street',
            'email': 'unique-user@indelmoney.com',
            'phone': '5551234990',
            'password': 'A-strong-example-password-201',
        })
        self.assertEqual(user_phone_res.status_code, 409)
        self.assertEqual(user_phone_res.json(), {
            'error': 'This phone number is already in use.',
            'field': 'phone',
            'fieldErrors': {'phone': 'This phone number is already in use.'},
        })

    def test_user_registration_generates_default_password_name_hash_employee_code(self):
        self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')

        res = self.post_json('/api/register/user/', {
            'name': 'Arjun',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DEF',
            'employeeCode': 'E101',
            'address': '18 Example Street',
            'email': 'arjun.default@indelmoney.com',
            'phone': '5551234991',
        })
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()['defaultPassword'], 'Arjun#E101')

        created = User.objects.get(email='arjun.default@indelmoney.com')
        self.assertTrue(created.check_password('Arjun#E101'))

        superuser = User.objects.create_superuser(
            email='approver-default@indelmoney.com',
            password='A-strong-example-password-202',
            user_type='super_admin',
        )
        self.client.force_login(superuser)
        self.assertEqual(
            self.post_json(f'/api/users/{created.pk}/approve/', {}).status_code,
            200,
        )

        self.client.logout()
        login_res = self.post_json('/api/login/', {
            'email': created.email,
            'password': 'Arjun#E101',
        })
        self.assertEqual(login_res.status_code, 200)

    def test_user_registration_allows_only_indelmoney_domains(self):
        self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')

        for idx, blocked_email in enumerate(('external@gmail.com', 'other@example.com'), start=1):
            blocked_res = self.post_json('/api/register/user/', {
                'name': f'Blocked User {idx}',
                'role': role.pk,
                'userType': 'department',
                'department': department.pk,
                'officeCode': f'OFF-BLK-{idx}',
                'employeeCode': f'EMP-BLK-{idx}',
                'address': '19 Example Street',
                'email': blocked_email,
                'phone': f'555123498{idx}',
            })
            self.assertEqual(blocked_res.status_code, 400)
            self.assertEqual(blocked_res.json()['field'], 'email')
            self.assertFalse(User.objects.filter(email=blocked_email).exists())

        for idx, domain in enumerate(('indelmoney.com', 'indelmoney.in', 'indelmoney.org'), start=1):
            allowed_email = f'allowed{idx}@{domain}'
            allowed_res = self.post_json('/api/register/user/', {
                'name': f'Allowed User {idx}',
                'role': role.pk,
                'userType': 'department',
                'department': department.pk,
                'officeCode': f'OFF-ALW-{idx}',
                'employeeCode': f'EMP-ALW-{idx}',
                'address': '20 Example Street',
                'email': allowed_email,
                'phone': f'555123497{idx}',
            })
            self.assertEqual(allowed_res.status_code, 201)
            self.assertTrue(User.objects.filter(email=allowed_email).exists())

    def test_branch_registration_generates_default_password_name_hash_branch_code(self):
        self.authenticate_directory_manager()

        res = self.post_json('/api/register/branch/', {
            'branchName': 'Kochi Branch',
            'branchCode': 'BR-KOCHI',
            'email': 'kochi@indelmoney.com',
            'phone': '5551234979',
            'address': '21 Example Street',
        })
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()['defaultPassword'], 'kochibranch#BR-KOCHI')

        created = User.objects.get(email='kochi@indelmoney.com')
        self.assertTrue(created.check_password('kochibranch#BR-KOCHI'))
        self.assertEqual(created.branch_profile.role, 'Branch')

        superuser = User.objects.create_superuser(
            email='approver-branch-default@indelmoney.com',
            password='A-strong-example-password-203',
            user_type='super_admin',
        )
        self.client.force_login(superuser)
        self.assertEqual(
            self.post_json(f'/api/branches/{created.pk}/approve/', {}).status_code,
            200,
        )

        self.client.logout()
        login_res = self.post_json('/api/login/', {
            'email': created.email,
            'password': 'kochibranch#BR-KOCHI',
        })
        self.assertEqual(login_res.status_code, 200)

    def test_branch_registration_allows_only_indelmoney_domains(self):
        self.authenticate_directory_manager()

        for idx, blocked_email in enumerate(('branch@gmail.com', 'branch@example.com'), start=1):
            blocked_res = self.post_json('/api/register/branch/', {
                'branchName': f'Blocked Branch {idx}',
                'branchCode': f'BR-BLK-{idx}',
                'email': blocked_email,
                'phone': f'555123488{idx}',
                'address': '22 Example Street',
            })
            self.assertEqual(blocked_res.status_code, 400)
            self.assertEqual(blocked_res.json()['field'], 'email')
            self.assertFalse(User.objects.filter(email=blocked_email).exists())

        for idx, domain in enumerate(('indelmoney.com', 'indelmoney.in', 'indelmoney.org'), start=1):
            allowed_email = f'branch{idx}@{domain}'
            allowed_res = self.post_json('/api/register/branch/', {
                'branchName': f'Allowed Branch {idx}',
                'branchCode': f'BR-ALW-{idx}',
                'email': allowed_email,
                'phone': f'555123487{idx}',
                'address': '23 Example Street',
            })
            self.assertEqual(allowed_res.status_code, 201)
            self.assertTrue(User.objects.filter(email=allowed_email).exists())

    def test_branch_account_has_view_only_directory_and_catalog_access(self):
        role = self.get_role('Employee')
        department = self.get_department('Operations')
        inactive_role = Role.objects.create(name='Pending Role', status='inactive')
        inactive_dept = Department.objects.create(name='Pending Dept', status='inactive')

        target_user = User.objects.create_user(
            email='target-view@indelmoney.com',
            password='A-strong-example-password-210',
            user_type='department',
        )
        UserProfile.objects.create(
            user=target_user,
            name='Target View User',
            role=role,
            department=department,
            office_code='OFF-VIEW',
            employee_code='EMP-VIEW',
            address='1 View Street',
            phone_number='5551234700',
        )
        pending_user = User.objects.create_user(
            email='pending-view@indelmoney.com',
            password='A-strong-example-password-211',
            user_type='department',
            is_active=False,
        )
        UserProfile.objects.create(
            user=pending_user,
            name='Pending View User',
            role=role,
            department=department,
            office_code='OFF-PVIEW',
            employee_code='EMP-PVIEW',
            address='2 View Street',
            phone_number='5551234701',
        )
        pending_branch = User.objects.create_user(
            email='pending-branch-view@indelmoney.com',
            password='A-strong-example-password-212',
            user_type='branch',
            is_active=False,
        )
        BranchProfile.objects.create(
            user=pending_branch,
            name='Pending View Branch',
            role='Branch',
            branch_code='BR-PVIEW',
            address='3 View Street',
            phone_number='5551234702',
        )
        pending_edit = PendingEdit.objects.create(
            target_type='user',
            target_id=target_user.pk,
            changes={'name': 'Edited Target User'},
            display_changes={'Name': 'Edited Target User'},
            created_by=target_user,
        )

        branch_user = User.objects.create_user(
            email='viewer-branch@indelmoney.com',
            password='A-strong-example-password-213',
            user_type='branch',
        )
        BranchProfile.objects.create(
            user=branch_user,
            name='Viewer Branch',
            role='Branch',
            branch_code='BR-VIEWER',
            address='4 View Street',
            phone_number='5551234703',
        )
        self.client.force_login(branch_user)

        access_res = self.client.get('/api/access/')
        self.assertEqual(access_res.status_code, 200)
        self.assertEqual(access_res.json()['userType'], 'branch')

        # Branch accounts can view existing directory and catalog data.
        for view_url in ('/api/users/', '/api/branches/', '/api/departments/', '/api/roles/'):
            self.assertEqual(self.client.get(view_url).status_code, 200)

        # Branch accounts cannot add users, branches, departments, or roles.
        self.assertEqual(
            self.post_json('/api/register/user/', {
                'name': 'Blocked Add User',
                'role': role.pk,
                'userType': 'department',
                'department': department.pk,
                'officeCode': 'OFF-BLK-BR',
                'employeeCode': 'EMP-BLK-BR',
                'address': '5 View Street',
                'email': 'blocked-add-user@indelmoney.com',
                'phone': '5551234704',
            }).status_code,
            403,
        )
        self.assertEqual(
            self.post_json('/api/register/branch/', {
                'branchName': 'Blocked Add Branch',
                'branchCode': 'BR-BLK-ADD',
                'email': 'blocked-add-branch@indelmoney.com',
                'phone': '5551234705',
                'address': '6 View Street',
            }).status_code,
            403,
        )
        self.assertEqual(
            self.post_json('/api/departments/', {'name': 'Blocked Dept'}).status_code,
            403,
        )
        self.assertEqual(
            self.post_json('/api/roles/', {'name': 'Blocked Role'}).status_code,
            403,
        )

        # Branch accounts cannot edit or approve directory/catalog entries.
        self.assertEqual(
            self.patch_json(f'/api/departments/{department.pk}/', {'name': 'New Dept'}).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/roles/{role.pk}/', {'name': 'New Role'}).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/', {'name': 'Changed'}).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/branches/{branch_user.pk}/', {'name': 'Changed'}).status_code,
            403,
        )
        for approve_url in (
            f'/api/users/{pending_user.pk}/approve/',
            f'/api/branches/{pending_branch.pk}/approve/',
            f'/api/pending-edits/{pending_edit.pk}/approve/',
        ):
            self.assertEqual(self.post_json(approve_url, {}).status_code, 403)

    def test_admin_cannot_approve_own_added_or_edited_entries_other_user_can(self):
        admin_user = User.objects.create_user(
            email='maker-admin@indelmoney.com',
            password='A-strong-example-password-220',
            user_type='admin',
        )
        other_user = User.objects.create_user(
            email='checker-dept@indelmoney.com',
            password='A-strong-example-password-221',
            user_type='department',
        )
        base_role = self.get_role('Employee')
        base_dept = self.get_department('Operations')

        self.client.force_login(admin_user)
        dept_res = self.post_json('/api/departments/', {'name': 'Maker Dept'})
        role_res = self.post_json('/api/roles/', {'name': 'Maker Role'})
        user_res = self.post_json('/api/register/user/', {
            'name': 'Maker User',
            'role': base_role.pk,
            'userType': 'department',
            'department': base_dept.pk,
            'officeCode': 'OFF-MKR',
            'employeeCode': 'EMP-MKR',
            'address': '1 Maker Street',
            'email': 'maker-created-user@indelmoney.com',
            'phone': '5551234601',
        })
        branch_res = self.post_json('/api/register/branch/', {
            'branchName': 'Maker Branch',
            'branchCode': 'BR-MKR',
            'email': 'maker-created-branch@indelmoney.com',
            'phone': '5551234602',
            'address': '2 Maker Street',
        })
        for res in (dept_res, role_res, user_res, branch_res):
            self.assertEqual(res.status_code, 201)

        self.assertEqual(dept_res.json()['item']['status'], 'active')
        self.assertEqual(role_res.json()['item']['status'], 'active')

        created_dept_id = dept_res.json()['item']['id']
        created_role_id = role_res.json()['item']['id']
        created_user = User.objects.get(email='maker-created-user@indelmoney.com')
        created_branch = User.objects.get(email='maker-created-branch@indelmoney.com')

        add_approve_urls = (
            f'/api/users/{created_user.pk}/approve/',
            f'/api/branches/{created_branch.pk}/approve/',
        )
        for url in add_approve_urls:
            self.assertEqual(self.post_json(url, {}).status_code, 403)

        self.client.force_login(other_user)
        for url in add_approve_urls:
            self.assertEqual(self.post_json(url, {}).status_code, 200)

        self.client.force_login(admin_user)
        dept_edit_res = self.patch_json(
            f'/api/departments/{created_dept_id}/',
            {'name': 'Maker Dept V2'},
        )
        role_edit_res = self.patch_json(
            f'/api/roles/{created_role_id}/',
            {'name': 'Maker Role V2'},
        )
        self.assertEqual(dept_edit_res.status_code, 200)
        self.assertEqual(role_edit_res.status_code, 200)

        edit_responses = (
            self.patch_json(f'/api/users/{created_user.pk}/', {
                'name': 'Maker User V2',
                'role': str(created_role_id),
                'department': str(created_dept_id),
                'officeCode': 'OFF-MKR-2',
                'employeeCode': 'EMP-MKR-2',
                'address': '3 Maker Street',
                'email': 'maker-created-user-v2@indelmoney.com',
                'phone': '5551234603',
                'branchAccess': 'All branches',
            }),
            self.patch_json(f'/api/branches/{created_branch.pk}/', {
                'name': 'Maker Branch V2',
                'role': 'Branch',
                'branchCode': 'BR-MKR-2',
                'address': '4 Maker Street',
                'phone': '5551234604',
                'email': 'maker-created-branch-v2@indelmoney.com',
            }),
        )
        for res in edit_responses:
            self.assertEqual(res.status_code, 202)
            edit_id = res.json()['pendingEdit']['id']
            self.assertEqual(
                self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
                403,
            )

        self.client.force_login(other_user)
        for res in edit_responses:
            edit_id = res.json()['pendingEdit']['id']
            self.assertEqual(
                self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
                200,
            )

        self.assertEqual(Department.objects.get(pk=created_dept_id).name, 'Maker Dept V2')
        self.assertEqual(Role.objects.get(pk=created_role_id).name, 'Maker Role V2')
        created_user.refresh_from_db()
        created_branch.refresh_from_db()
        self.assertEqual(created_user.user_profile.name, 'Maker User V2')
        self.assertEqual(created_branch.branch_profile.name, 'Maker Branch V2')
