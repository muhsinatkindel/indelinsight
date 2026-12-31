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
    Workstream,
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
            403,
        )

        it_approver = self.create_it_software_employee(
            'it-approver-visible@indelmoney.com',
            user_type='admin',
            role='Organization User',
        )
        self.client.force_login(it_approver)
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
        UserProfile.objects.create(
            user=approver,
            name='Other IT Approver',
            role=Role.objects.get(pk=role_id),
            department=Department.objects.get(pk=department_id),
            office_code='OFF-SU-APP',
            employee_code='EMP-SU-APP',
            address='4 Root Street',
            phone_number='5551234004',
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
        UserProfile.objects.create(
            user=approver,
            name='User IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-USR-APP',
            employee_code='EMP-USR-APP',
            address='12 IT Street',
            phone_number='5551234101',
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
        UserProfile.objects.create(
            user=approver,
            name='Branch IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-BR-APP',
            employee_code='EMP-BR-APP',
            address='13 IT Street',
            phone_number='5551234102',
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
        editor = self.create_it_software_employee(
            'directory-editor@indelmoney.com',
            user_type='manager',
            role='Employee',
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
        # Neither editor nor the edited target person can edit themselves or approve their own edit.
        self.client.force_login(target_user)
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/', user_data).status_code,
            403,
        )
        self.assertEqual(
            self.post_json(
                f'/api/pending-edits/{user_edit.pk}/approve/',
                {},
            ).status_code,
            403,
        )
        self.client.force_login(editor)
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/', user_data).status_code,
            409,
        )

        approver = User.objects.create_user(
            email='directory-approver@example.com',
            password='A-strong-example-password-93',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=approver,
            name='IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-IT-APP',
            employee_code='EMP-IT-APP',
            address='9 IT Street',
            phone_number='5551234093',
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

    def test_business_head_and_state_head_have_dashboard_only_access(self):
        for role_name, email in (
            ('Business Head', 'bh-only@indelmoney.com'),
            ('State Head', 'sh-only@indelmoney.com'),
        ):
            role, _ = Role.objects.get_or_create(
                name=role_name,
                defaults={'status': 'active'},
            )
            user = User.objects.create_user(
                email=email,
                password='A-strong-example-password-110',
                user_type='department',
            )
            UserProfile.objects.create(
                user=user,
                name=f'{role_name} User',
                role=role,
                department=self.get_department('IT Software Department'),
                office_code='OFF-701',
                employee_code=f'EMP-{role.pk}',
                address='Regional office',
                phone_number=f'555700{role.pk:04d}',
            )
            self.client.force_login(user)

            access = self.client.get('/api/access/')
            self.assertEqual(access.status_code, 200)
            self.assertTrue(access.json()['isDashboardOnly'])

            self.assertEqual(self.client.get('/api/profile/').status_code, 403)
            self.assertEqual(self.client.get('/api/users/').status_code, 403)
            self.assertEqual(self.client.get('/api/branches/').status_code, 403)
            self.assertEqual(self.client.get('/api/departments/').status_code, 403)
            self.assertEqual(self.client.get('/api/roles/').status_code, 403)
            self.assertEqual(self.client.get('/api/workstreams/').status_code, 403)
            self.assertEqual(self.post_json('/api/register/user/', {}).status_code, 403)
            self.assertEqual(self.post_json('/api/register/branch/', {}).status_code, 403)

    def test_only_it_software_can_add_or_edit_catalogs(self):
        ops_user = User.objects.create_user(
            email='ops-catalog@indelmoney.com',
            password='A-strong-example-password-111',
            user_type='department',
        )
        UserProfile.objects.create(
            user=ops_user,
            name='Ops Catalog User',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='OFF-601',
            employee_code='EMP-601',
            address='Ops office',
            phone_number='5556000001',
        )
        dept = self.get_department('Operations')
        role = self.get_role('Employee')
        workstream = Workstream.objects.create(name='Initial Stream', status='active')

        self.client.force_login(ops_user)
        # Non-IT users can still view lists, but cannot add, edit, or toggle status.
        self.assertEqual(self.client.get('/api/departments/').status_code, 200)
        self.assertEqual(self.client.get('/api/roles/').status_code, 200)
        self.assertEqual(self.client.get('/api/workstreams/').status_code, 200)
        self.assertEqual(self.post_json('/api/departments/', {'name': 'New Dept'}).status_code, 403)
        self.assertEqual(self.post_json('/api/roles/', {'name': 'New Role'}).status_code, 403)
        self.assertEqual(self.post_json('/api/workstreams/', {'name': 'New Stream'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/departments/{dept.pk}/', {'name': 'Renamed'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/roles/{role.pk}/', {'name': 'Renamed'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/workstreams/{workstream.pk}/', {'name': 'Renamed'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/departments/{dept.pk}/status/', {'status': 'inactive'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/roles/{role.pk}/status/', {'status': 'inactive'}).status_code, 403)
        self.assertEqual(self.patch_json(f'/api/workstreams/{workstream.pk}/status/', {'status': 'inactive'}).status_code, 403)

    def test_only_it_software_can_assign_branches_to_eligible_roles(self):
        am_role = self.get_role('Area Manager')
        emp_role = self.get_role('Employee')
        it_dept = self.get_department('IT Software Department')
        ops_dept = self.get_department('Operations')

        am_user = User.objects.create_user(
            email='am-assign@indelmoney.com',
            password='A-strong-example-password-112',
            user_type='department',
        )
        UserProfile.objects.create(
            user=am_user,
            name='AM User',
            role=am_role,
            department=ops_dept,
            office_code='1001',
            employee_code='EMP-AM1',
            address='Regional office',
            phone_number='5551110001',
        )
        emp_user = User.objects.create_user(
            email='emp-no-assign@indelmoney.com',
            password='A-strong-example-password-113',
            user_type='department',
        )
        UserProfile.objects.create(
            user=emp_user,
            name='Plain Employee',
            role=emp_role,
            department=ops_dept,
            office_code='1002',
            employee_code='EMP-PL1',
            address='Branch office',
            phone_number='5551110002',
        )
        it_user = User.objects.create_user(
            email='it-assigner@indelmoney.com',
            password='A-strong-example-password-114',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_user,
            name='IT Assigner',
            role=emp_role,
            department=it_dept,
            office_code='1003',
            employee_code='EMP-IT1',
            address='IT office',
            phone_number='5551110003',
        )
        branch_user = User.objects.create_user(
            email='branch-assign@indelmoney.com',
            password='A-strong-example-password-115',
            user_type='branch',
        )
        BranchProfile.objects.create(
            user=branch_user,
            name='Kochi Branch',
            role='Branch',
            branch_code='BR-101',
            address='MG Road Kochi',
            phone_number='5551110004',
        )

        # Non-IT staff (including AM themselves) cannot assign branches.
        self.client.force_login(am_user)
        self.assertEqual(
            self.post_json(f'/api/users/{am_user.pk}/assign-branch/', {
                'branchId': branch_user.pk,
                'roleKey': 'areaManager',
            }).status_code,
            403,
        )

        # Even IT Software staff cannot assign branches to themselves.
        it_am_user = User.objects.create_user(
            email='it-am-self@indelmoney.com',
            password='A-strong-example-password-116',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_am_user,
            name='IT Area Manager',
            role=am_role,
            department=it_dept,
            office_code='1004',
            employee_code='EMP-ITAM1',
            address='IT office',
            phone_number='5551110005',
        )
        self.client.force_login(it_am_user)
        self.assertEqual(
            self.post_json(f'/api/users/{it_am_user.pk}/assign-branch/', {
                'branchId': branch_user.pk,
                'roleKey': 'areaManager',
            }).status_code,
            403,
        )

        # IT Software cannot assign branches to ineligible roles.
        self.client.force_login(it_user)
        self.assertEqual(
            self.post_json(f'/api/users/{emp_user.pk}/assign-branch/', {
                'branchId': branch_user.pk,
            }).status_code,
            400,
        )

        # IT Software can assign branch to AM user.
        res = self.post_json(f'/api/users/{am_user.pk}/assign-branch/', {
            'branchId': branch_user.pk,
            'roleKey': 'areaManager',
        })
        self.assertEqual(res.status_code, 200)
        assigned = res.json()['assignedBranches']
        self.assertEqual(len(assigned), 1)
        self.assertEqual(assigned[0]['id'], branch_user.pk)

        # A second AM cannot be assigned the same branch (already under am_user).
        second_am = User.objects.create_user(
            email='am-second@indelmoney.com',
            password='A-strong-example-password-117',
            user_type='department',
        )
        UserProfile.objects.create(
            user=second_am,
            name='Second AM',
            role=am_role,
            department=ops_dept,
            office_code='1005',
            employee_code='EMP-AM2',
            address='Regional office',
            phone_number='5551110006',
        )
        conflict_res = self.post_json(f'/api/users/{second_am.pk}/assign-branch/', {
            'branchId': branch_user.pk,
            'roleKey': 'areaManager',
        })
        self.assertEqual(conflict_res.status_code, 409)
        branch_user.branch_profile.refresh_from_db()
        self.assertEqual(branch_user.branch_profile.area_manager_id, am_user.pk)

    def test_only_it_software_can_toggle_user_and_branch_status(self):
        ops_dept = self.get_department('Operations')
        it_dept = self.get_department('IT Software Department')
        emp_role = self.get_role('Employee')

        ops_user = User.objects.create_user(
            email='ops-toggle@indelmoney.com',
            password='A-strong-example-password-118',
            user_type='department',
        )
        UserProfile.objects.create(
            user=ops_user,
            name='Ops Toggle User',
            role=emp_role,
            department=ops_dept,
            office_code='2001',
            employee_code='EMP-TOG1',
            address='Ops office',
            phone_number='5552220001',
        )
        target_user = User.objects.create_user(
            email='target-toggle@indelmoney.com',
            password='A-strong-example-password-119',
            user_type='department',
        )
        UserProfile.objects.create(
            user=target_user,
            name='Target User',
            role=emp_role,
            department=ops_dept,
            office_code='2002',
            employee_code='EMP-TOG2',
            address='Ops office',
            phone_number='5552220002',
        )
        branch_user = User.objects.create_user(
            email='branch-toggle@indelmoney.com',
            password='A-strong-example-password-120',
            user_type='branch',
        )
        BranchProfile.objects.create(
            user=branch_user,
            name='Toggle Branch',
            role='Branch',
            branch_code='BR-202',
            address='Main Road',
            phone_number='5552220003',
        )
        it_user = User.objects.create_user(
            email='it-toggle@indelmoney.com',
            password='A-strong-example-password-121',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_user,
            name='IT Toggle User',
            role=emp_role,
            department=it_dept,
            office_code='2003',
            employee_code='EMP-TOG3',
            address='IT office',
            phone_number='5552220004',
        )

        # Non-IT staff cannot restrict or activate users or branches.
        self.client.force_login(ops_user)
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/status/', {'status': 'inactive'}).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/branches/{branch_user.pk}/status/', {'status': 'inactive'}).status_code,
            403,
        )

        # IT Software staff can restrict and reactivate users and branches.
        self.client.force_login(it_user)
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/status/', {'status': 'inactive'}).status_code,
            200,
        )
        self.assertEqual(
            self.patch_json(f'/api/branches/{branch_user.pk}/status/', {'status': 'inactive'}).status_code,
            200,
        )
        self.assertEqual(
            self.patch_json(f'/api/users/{target_user.pk}/status/', {'status': 'active'}).status_code,
            200,
        )
        self.assertEqual(
            self.patch_json(f'/api/branches/{branch_user.pk}/status/', {'status': 'active'}).status_code,
            200,
        )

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

        # Users cannot edit their own account via /api/profile/ (POST or PATCH) or /api/users/<self>/.
        self.assertEqual(
            self.post_json('/api/profile/', {
                'name': 'Updated User',
            }).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json('/api/profile/', {
                'name': 'Updated User',
                'email': 'profile-user@indelmoney.com',
                'phone': '5551234501',
                'officeCode': 'OFF-201',
                'employeeCode': 'EMP-201',
                'address': 'Updated address details',
            }).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/users/{user.pk}/', {
                'name': 'Updated User',
            }).status_code,
            403,
        )

        # A non-IT Software user cannot edit another user's profile.
        non_it_editor = User.objects.create_user(
            email='ops-editor@indelmoney.com',
            password='A-strong-example-password-108',
            user_type='department',
        )
        UserProfile.objects.create(
            user=non_it_editor,
            name='Ops Editor',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='OFF-801',
            employee_code='EMP-801',
            address='Ops office',
            phone_number='5558880001',
        )
        self.client.force_login(non_it_editor)
        self.assertEqual(
            self.patch_json(f'/api/users/{user.pk}/', {
                'name': 'Updated User',
                'email': 'profile-user@indelmoney.com',
                'phone': '5551234501',
                'officeCode': 'OFF-201',
                'employeeCode': 'EMP-201',
                'address': 'Updated address details',
                'branchAccess': 'No branch access',
                'role': self.get_role('Employee').pk,
                'department': self.get_department('Operations').pk,
            }).status_code,
            403,
        )

        # An active user in IT Software Department can submit the edit (maker).
        it_editor = User.objects.create_user(
            email='it-editor-profile@indelmoney.com',
            password='A-strong-example-password-107',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_editor,
            name='IT Editor',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-900',
            employee_code='EMP-900',
            address='IT office',
            phone_number='5559990000',
        )
        self.client.force_login(it_editor)
        stage_response = self.patch_json(f'/api/users/{user.pk}/', {
            'name': 'Updated User',
            'email': 'profile-user@indelmoney.com',
            'phone': '5551234501',
            'officeCode': 'OFF-201',
            'employeeCode': 'EMP-201',
            'address': 'Updated address details',
            'branchAccess': 'No branch access',
            'role': self.get_role('Employee').pk,
            'department': self.get_department('Operations').pk,
        })
        self.assertEqual(stage_response.status_code, 202)
        pending_edit = stage_response.json()['pendingEdit']
        self.assertEqual(pending_edit['targetId'], user.pk)

        # Profile values are unchanged until approved.
        user.refresh_from_db()
        self.assertEqual(user.email, 'profile-user@example.com')

        # Neither the editor (maker) nor the subject can approve the edit.
        self.assertEqual(
            self.post_json(f"/api/edits/{pending_edit['id']}/approve/", {}).status_code,
            403,
        )
        self.client.force_login(user)
        self.assertEqual(
            self.post_json(f"/api/edits/{pending_edit['id']}/approve/", {}).status_code,
            403,
        )

        # A third active user in IT Software Department can approve the pending edit (checker).
        approver = User.objects.create_user(
            email='it-approver-profile@indelmoney.com',
            password='A-strong-example-password-109',
            user_type='department',
        )
        UserProfile.objects.create(
            user=approver,
            name='IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-901',
            employee_code='EMP-901',
            address='IT office',
            phone_number='5559990001',
        )
        self.client.force_login(approver)
        approve_response = self.post_json(f"/api/edits/{pending_edit['id']}/approve/", {})
        self.assertEqual(approve_response.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.email, 'profile-user@indelmoney.com')
        self.assertEqual(user.user_profile.name, 'Updated User')
        self.assertEqual(user.user_profile.address, 'Updated address details')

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
        self.assertEqual(get_response.status_code, 403)

        # Branches cannot edit their own details via /api/profile/ or /api/branches/<self>/.
        self.assertEqual(
            self.post_json('/api/profile/', {
                'name': 'Updated Branch',
            }).status_code,
            403,
        )
        self.assertEqual(
            self.patch_json(f'/api/branches/{user.pk}/', {
                'name': 'Updated Branch',
            }).status_code,
            403,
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

        for domain in ('indelmoney.com', 'indelmoney.in', 'indelmoney.org', 'indelmoney.net'):
            org_user = User.objects.create_user(
                email=f'member@{domain}',
                password='Original-strong-password-2026!',
                user_type='department',
            )
            res = self.post_json('/api/password-reset/request/', {
                'email': org_user.email,
            })
            self.assertEqual(res.status_code, 200)

        self.assertEqual(len(mail.outbox), 4)
        self.assertEqual(
            [msg.to[0] for msg in mail.outbox],
            [
                'member@indelmoney.com',
                'member@indelmoney.in',
                'member@indelmoney.org',
                'member@indelmoney.net',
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

        spaced_res = self.post_json('/api/register/user/', {
            'name': 'Arjun K Das',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DEF2',
            'employeeCode': 'E102',
            'address': '19 Example Street',
            'email': 'arjundas.default@indelmoney.com',
            'phone': '5551234992',
        })
        self.assertEqual(spaced_res.status_code, 201)
        self.assertEqual(spaced_res.json()['defaultPassword'], 'ArjunKDas#E102')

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
            label_word = ('One', 'Two')[idx - 1]
            blocked_res = self.post_json('/api/register/user/', {
                'name': f'Blocked User {label_word}',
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

        for idx, domain in enumerate(('indelmoney.com', 'indelmoney.in', 'indelmoney.org', 'indelmoney.net'), start=1):
            label_word = ('One', 'Two', 'Three', 'Four')[idx - 1]
            allowed_email = f'allowed{idx}@{domain}'
            allowed_res = self.post_json('/api/register/user/', {
                'name': f'Allowed User {label_word}',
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

        for idx, domain in enumerate(('indelmoney.com', 'indelmoney.in', 'indelmoney.org', 'indelmoney.net'), start=1):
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

        # Branch accounts can only access login and dashboard (no directory/catalog APIs).
        for blocked_url in (
            '/api/users/',
            '/api/branches/',
            f'/api/branches/{branch_user.pk}/',
            '/api/departments/',
            '/api/roles/',
            '/api/registration-options/',
        ):
            self.assertEqual(self.client.get(blocked_url).status_code, 403)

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
        it_dept = self.get_department('IT Software Department')
        UserProfile.objects.create(
            user=admin_user,
            name='Maker Admin',
            role=base_role,
            department=it_dept,
            office_code='OFF-MKR-ADM',
            employee_code='EMP-MKR-ADM',
            address='10 Maker Street',
            phone_number='5551234690',
        )
        UserProfile.objects.create(
            user=other_user,
            name='Checker IT User',
            role=base_role,
            department=it_dept,
            office_code='OFF-CHK-IT',
            employee_code='EMP-CHK-IT',
            address='11 Maker Street',
            phone_number='5551234691',
        )
        non_it_user = User.objects.create_user(
            email='non-it-checker@indelmoney.com',
            password='A-strong-example-password-222',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=non_it_user,
            name='Non IT User',
            role=base_role,
            department=base_dept,
            office_code='OFF-NON-IT',
            employee_code='EMP-NON-IT',
            address='12 Maker Street',
            phone_number='5551234692',
        )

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

        self.client.force_login(non_it_user)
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

        self.client.force_login(non_it_user)
        for res in edit_responses:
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

        listed_user = next(
            item
            for item in self.client.get('/api/users/').json()['items']
            if item['id'] == created_user.pk
        )
        listed_branch = next(
            item
            for item in self.client.get('/api/branches/').json()['items']
            if item['id'] == created_branch.pk
        )
        for listed in (listed_user, listed_branch):
            self.assertEqual(listed['createdBy'], admin_user.email)
            self.assertTrue(listed['createdAt'])
            self.assertEqual(listed['approvedBy'], other_user.email)
            self.assertTrue(listed['approvedAt'])
            self.assertIsNone(listed['pendingEdit'])
            self.assertEqual(listed['latestEdit']['createdBy'], admin_user.email)
            self.assertTrue(listed['latestEdit']['createdAt'])
            self.assertEqual(listed['latestEdit']['approvedBy'], other_user.email)
            self.assertTrue(listed['latestEdit']['approvedAt'])

    def test_active_inactive_status_toggle_for_all_entities(self):
        base_role = self.get_role('Employee')
        base_dept = self.get_department('Operations')
        admin_user = User.objects.create_user(
            email='status-admin@indelmoney.com',
            password='Password123!',
            user_type='admin',
            is_superuser=True,
            is_staff=True,
        )
        UserProfile.objects.create(
            user=admin_user,
            name='Status Admin',
            role=base_role,
            department=base_dept,
            office_code='OFF-SA',
            employee_code='EMP-SA',
            address='0 Status Street',
            phone_number='5551234700',
        )
        target_user = User.objects.create_user(
            email='status-user@indelmoney.com',
            password='Password123!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=target_user,
            name='Status Target User',
            role=base_role,
            department=base_dept,
            office_code='OFF-ST',
            employee_code='EMP-ST',
            address='1 Status Street',
            phone_number='5551234701',
        )
        pending_user = User.objects.create_user(
            email='status-pending@indelmoney.com',
            password='Password123!',
            user_type='department',
            is_active=False,
        )
        UserProfile.objects.create(
            user=pending_user,
            name='Status Pending User',
            role=base_role,
            department=base_dept,
            office_code='OFF-SP',
            employee_code='EMP-SP',
            address='2 Status Street',
            phone_number='5551234702',
        )
        target_branch = User.objects.create_user(
            email='status-branch@indelmoney.com',
            password='Password123!',
            user_type='branch',
        )
        BranchProfile.objects.create(
            user=target_branch,
            name='Status Target Branch',
            role='Branch',
            branch_code='BR-ST',
            address='3 Status Street',
            phone_number='5551234703',
        )
        dept = Department.objects.create(name='Status Dept', created_by=admin_user)
        role = Role.objects.create(name='Status Role', created_by=admin_user)

        self.client.force_login(admin_user)

        # Self-deactivation and unapproved account status toggle are blocked.
        self.assertEqual(
            self.patch_json(f'/api/users/{admin_user.pk}/status/', {'status': 'inactive'}).status_code,
            400,
        )
        self.assertEqual(
            self.patch_json(f'/api/users/{pending_user.pk}/status/', {'status': 'inactive'}).status_code,
            409,
        )

        # Department Active <-> Inactive
        dept_res = self.patch_json(f'/api/departments/{dept.pk}/status/', {'status': 'inactive'})
        self.assertEqual(dept_res.status_code, 200)
        self.assertEqual(dept_res.json()['item']['status'], 'inactive')
        dept.refresh_from_db()
        self.assertEqual(dept.status, 'inactive')
        options_after_dept = self.client.get('/api/registration-options/').json()
        self.assertNotIn('Status Dept', [item['name'] for item in options_after_dept['departments']])

        # User/profile responses also hide inactive assigned role & department.
        assigned_user = User.objects.create_user(
            email='assigned-cat@indelmoney.com',
            password='Password123!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=assigned_user,
            name='Assigned Catalog User',
            role=role,
            department=dept,
            office_code='OFF-CAT',
            employee_code='EMP-CAT',
            address='4 Status Street',
            phone_number='5551234704',
        )
        role_hide_res = self.patch_json(f'/api/roles/{role.pk}/status/', {'status': 'inactive'})
        self.assertEqual(role_hide_res.status_code, 200)
        users_items = self.client.get('/api/users/').json()['items']
        assigned_row = next(item for item in users_items if item['id'] == assigned_user.pk)
        self.assertEqual(assigned_row['role'], '')
        self.assertIsNone(assigned_row['roleId'])
        self.assertEqual(assigned_row['department'], '')
        self.assertIsNone(assigned_row['departmentId'])
        self.patch_json(f'/api/roles/{role.pk}/status/', {'status': 'active'})

        dept_reactivate = self.patch_json(f'/api/departments/{dept.pk}/status/', {'status': 'active'})
        self.assertEqual(dept_reactivate.status_code, 200)
        self.assertEqual(dept_reactivate.json()['item']['status'], 'active')
        options_after_dept_on = self.client.get('/api/registration-options/').json()
        self.assertIn('Status Dept', [item['name'] for item in options_after_dept_on['departments']])

        # Role Active <-> Inactive
        role_res = self.patch_json(f'/api/roles/{role.pk}/status/', {'status': 'inactive'})
        self.assertEqual(role_res.status_code, 200)
        self.assertEqual(role_res.json()['item']['status'], 'inactive')
        options_after_role = self.client.get('/api/registration-options/').json()
        self.assertNotIn('Status Role', [item['name'] for item in options_after_role['roles']])

        role_reactivate = self.patch_json(f'/api/roles/{role.pk}/status/', {'status': 'active'})
        self.assertEqual(role_reactivate.status_code, 200)
        self.assertEqual(role_reactivate.json()['item']['status'], 'active')

        # Branch Active <-> Inactive and login check
        branch_res = self.patch_json(f'/api/branches/{target_branch.pk}/status/', {'status': 'inactive'})
        self.assertEqual(branch_res.status_code, 200)
        self.assertEqual(branch_res.json()['status'], 'inactive')
        self.assertTrue(branch_res.json()['isApproved'])
        self.assertFalse(branch_res.json()['isActive'])

        self.client.logout()
        inactive_branch_login = self.post_json('/api/login/', {
            'email': 'status-branch@indelmoney.com',
            'password': 'Password123!',
        })
        self.assertEqual(inactive_branch_login.status_code, 403)

        self.client.force_login(admin_user)
        branch_reactivate = self.patch_json(f'/api/branches/{target_branch.pk}/status/', {'status': 'active'})
        self.assertEqual(branch_reactivate.status_code, 200)
        self.assertEqual(branch_reactivate.json()['status'], 'active')
        self.assertTrue(branch_reactivate.json()['isActive'])

        self.client.logout()
        active_branch_login = self.post_json('/api/login/', {
            'email': 'status-branch@indelmoney.com',
            'password': 'Password123!',
        })
        self.assertEqual(active_branch_login.status_code, 200)
        self.client.force_login(admin_user)

        # User Active <-> Inactive and login check
        user_res = self.patch_json(f'/api/users/{target_user.pk}/status/', {'status': 'inactive'})
        self.assertEqual(user_res.status_code, 200)
        self.assertEqual(user_res.json()['status'], 'inactive')
        self.assertTrue(user_res.json()['isApproved'])
        self.assertFalse(user_res.json()['isActive'])

        self.client.logout()
        inactive_login = self.post_json('/api/login/', {
            'email': 'status-user@indelmoney.com',
            'password': 'Password123!',
        })
        self.assertEqual(inactive_login.status_code, 403)

        self.client.force_login(admin_user)
        user_reactivate = self.patch_json(f'/api/users/{target_user.pk}/status/', {'status': 'active'})
        self.assertEqual(user_reactivate.status_code, 200)
        self.assertEqual(user_reactivate.json()['status'], 'active')
        self.assertTrue(user_reactivate.json()['isActive'])

        self.client.logout()
        active_login = self.post_json('/api/login/', {
            'email': 'status-user@indelmoney.com',
            'password': 'Password123!',
        })
        self.assertEqual(active_login.status_code, 200)

        # Branch account has view-only access and cannot change status.
        self.client.force_login(target_branch)
        for url in (
            f'/api/departments/{dept.pk}/status/',
            f'/api/roles/{role.pk}/status/',
            f'/api/users/{target_user.pk}/status/',
            f'/api/branches/{admin_user.pk}/status/',
        ):
            self.assertEqual(self.patch_json(url, {'status': 'inactive'}).status_code, 403)

    def _create_role_user(
        self,
        name,
        email,
        role_name,
        employee_code,
        phone,
        is_approved=True,
        status='active',
    ):
        user = User.objects.create_user(
            email=email,
            password='Password123!',
            user_type='manager',
            is_approved=is_approved,
            status=status,
            is_active=is_approved and status == 'active',
        )
        UserProfile.objects.create(
            user=user,
            name=name,
            role=self.get_role(role_name),
            department=self.get_department('Business Department'),
            office_code='OFF-MAP',
            employee_code=employee_code,
            address='Mapping Street',
            phone_number=phone,
        )
        return user

    def test_branch_business_mapping_registration_listing_and_pending_edit(self):
        creator = self.authenticate_directory_manager()
        approver = User.objects.create_user(
            email='mapping-approver@indelmoney.com',
            password='Password123!',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=approver,
            name='Mapping IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-MAP-APP',
            employee_code='EMP-MAP-APP',
            address='8 IT Street',
            phone_number='5552000099',
        )

        bh = self._create_role_user(
            'JIJITH RAJ', 'bh@indelmoney.com', 'Business Head', 'EMP-BH1', '5552000001'
        )
        sh = self._create_role_user(
            'Prasad Hariharan', 'sh@indelmoney.com', 'State Head', 'EMP-SH1', '5552000002'
        )
        srm = self._create_role_user(
            'Anil Nair', 'srm@indelmoney.com', 'Senior Regional Manager', 'EMP-SRM1', '5552000003'
        )
        rm = self._create_role_user(
            'VINOJ KUMAR E', 'rm@indelmoney.com', 'Regional Manager', 'EMP-RM1', '5552000004'
        )
        am = self._create_role_user(
            'Arun Das', 'am@indelmoney.com', 'Area Manager', 'EMP-AM1', '5552000005'
        )
        am_short = self._create_role_user(
            'Kiran Varma', 'am-short@indelmoney.com', 'AM', 'EMP-AM-SHORT', '5552000008'
        )
        opsh = self._create_role_user(
            'SUDHEESH PR', 'opsh@indelmoney.com', 'Operations Head', 'EMP-OPSH1', '5552000009'
        )
        gm = self._create_role_user(
            'STANNY P', 'gm@indelmoney.com', 'General Manager', 'EMP-GM1', '5552000010'
        )
        stops = self._create_role_user(
            'SUBIN S', 'stops@indelmoney.com', 'State Operation Manager', 'EMP-STOPS1', '5552000011'
        )
        zom = self._create_role_user(
            'Zonal Lead', 'zom@indelmoney.com', 'Zonal Operation Manager', 'EMP-ZOM1', '5552000012'
        )
        aom = self._create_role_user(
            'Area Ops', 'aom@indelmoney.com', 'Area Operation Manager', 'EMP-AOM1', '5552000013'
        )
        rgad = self._create_role_user(
            'Aishwarya Ravindran', 'rgad@indelmoney.com', 'Regional Admin', 'EMP-RGAD1', '5552000014'
        )
        infad = self._create_role_user(
            'Niya Thansa N A', 'infad@indelmoney.com', 'Infra Admin', 'EMP-INFAD1', '5552000015'
        )
        itsup = self._create_role_user(
            'MANU S', 'itsup@indelmoney.com', 'IT Network Support', 'EMP-ITSUP1', '5552000016'
        )
        # Unapproved and inactive users should not appear in options or be accepted
        pending_am = self._create_role_user(
            'Pending AM',
            'pending-am@indelmoney.com',
            'Area Manager',
            'EMP-AM2',
            '5552000006',
            is_approved=False,
        )
        inactive_rm = self._create_role_user(
            'Inactive RM',
            'inactive-rm@indelmoney.com',
            'Regional Manager',
            'EMP-RM2',
            '5552000007',
            status='inactive',
        )

        options = self.client.get('/api/registration-options/').json()['branchMappingOptions']
        self.assertEqual([item['id'] for item in options['businessHead']], [bh.pk])
        self.assertEqual([item['id'] for item in options['stateHead']], [sh.pk])
        self.assertEqual([item['id'] for item in options['seniorRegionalManager']], [srm.pk])
        self.assertEqual([item['id'] for item in options['regionalManager']], [rm.pk])
        self.assertEqual(
            [item['id'] for item in options['areaManager']],
            [am.pk, am_short.pk],
        )
        self.assertEqual([item['id'] for item in options['operationsHead']], [opsh.pk])
        self.assertEqual([item['id'] for item in options['generalManager']], [gm.pk])
        self.assertEqual([item['id'] for item in options['stateOperationManager']], [stops.pk])
        self.assertEqual([item['id'] for item in options['zonalOperationManager']], [zom.pk])
        self.assertEqual([item['id'] for item in options['areaOperationManager']], [aom.pk])
        self.assertEqual([item['id'] for item in options['regionalAdmin']], [rgad.pk])
        self.assertEqual([item['id'] for item in options['infraAdmin']], [infad.pk])
        self.assertEqual([item['id'] for item in options['itNetworkSupport']], [itsup.pk])

        # Reject wrong role, unapproved, inactive, and invalid IDs
        bad_res = self.post_json('/api/register/branch/', {
            'branchName': 'Bad Mapping Branch',
            'branchCode': 'BR-BAD-MAP',
            'email': 'bad-map@indelmoney.com',
            'phone': '5552000090',
            'address': 'Bad Street',
            'businessHead': rm.pk,
            'areaManager': pending_am.pk,
            'regionalManager': inactive_rm.pk,
        })
        self.assertEqual(bad_res.status_code, 400)
        self.assertIn('businessHead', bad_res.json()['fieldErrors'])
        self.assertIn('areaManager', bad_res.json()['fieldErrors'])
        self.assertIn('regionalManager', bad_res.json()['fieldErrors'])

        # Register branch with Business, Operation, Admin, Infra, and IT Network Support mappings
        res = self.post_json('/api/register/branch/', {
            'branchName': 'Palakkad East',
            'branchCode': 'BR-PKD-E',
            'email': 'pkd-east@indelmoney.com',
            'phone': '5552000091',
            'address': 'East Road, Palakkad',
            'businessHead': str(bh.pk),
            'stateHead': str(sh.pk),
            'seniorRegionalManager': '',
            'regionalManager': str(rm.pk),
            'areaManager': '',
            'operationsHead': str(opsh.pk),
            'generalManager': str(gm.pk),
            'stateOperationManager': str(stops.pk),
            'zonalOperationManager': str(zom.pk),
            'areaOperationManager': str(aom.pk),
            'regionalAdmin': str(rgad.pk),
            'infraAdmin': str(infad.pk),
            'itNetworkSupport': str(itsup.pk),
        })
        self.assertEqual(res.status_code, 201)

        branch_user = User.objects.get(email='pkd-east@indelmoney.com')
        profile = BranchProfile.objects.get(user=branch_user)
        self.assertEqual(profile.business_head_id, bh.pk)
        self.assertEqual(profile.state_head_id, sh.pk)
        self.assertIsNone(profile.senior_regional_manager_id)
        self.assertEqual(profile.regional_manager_id, rm.pk)
        self.assertIsNone(profile.area_manager_id)
        self.assertEqual(profile.operations_head_id, opsh.pk)
        self.assertEqual(profile.general_manager_id, gm.pk)
        self.assertEqual(profile.state_operation_manager_id, stops.pk)
        self.assertEqual(profile.zonal_operation_manager_id, zom.pk)
        self.assertEqual(profile.area_operation_manager_id, aom.pk)
        self.assertEqual(profile.regional_admin_id, rgad.pk)
        self.assertEqual(profile.infra_admin_id, infad.pk)
        self.assertEqual(profile.it_network_support_id, itsup.pk)

        listed = next(
            item
            for item in self.client.get('/api/branches/').json()['items']
            if item['id'] == branch_user.pk
        )
        self.assertEqual(listed['businessHeadId'], bh.pk)
        self.assertEqual(listed['businessHead'], 'JIJITH RAJ')
        self.assertEqual(listed['stateHead'], 'Prasad Hariharan')
        self.assertEqual(listed['seniorRegionalManagerId'], None)
        self.assertEqual(listed['seniorRegionalManager'], '')
        self.assertEqual(listed['regionalManager'], 'VINOJ KUMAR E')
        self.assertEqual(listed['areaManager'], '')
        self.assertEqual(listed['operationsHead'], 'SUDHEESH PR')
        self.assertEqual(listed['generalManager'], 'STANNY P')
        self.assertEqual(listed['stateOperationManager'], 'SUBIN S')
        self.assertEqual(listed['zonalOperationManager'], 'Zonal Lead')
        self.assertEqual(listed['areaOperationManager'], 'Area Ops')
        self.assertEqual(listed['regionalAdmin'], 'Aishwarya Ravindran')
        self.assertEqual(listed['infraAdmin'], 'Niya Thansa N A')
        self.assertEqual(listed['itNetworkSupport'], 'MANU S')

        detail_res = self.client.get(f'/api/branches/{branch_user.pk}/')
        self.assertEqual(detail_res.status_code, 200)
        detail = detail_res.json()['item']
        self.assertEqual(detail['id'], branch_user.pk)
        self.assertEqual(detail['businessHead'], 'JIJITH RAJ')
        self.assertEqual(detail['operationsHead'], 'SUDHEESH PR')
        self.assertEqual(detail['regionalAdmin'], 'Aishwarya Ravindran')
        self.assertEqual(detail['infraAdmin'], 'Niya Thansa N A')
        self.assertEqual(detail['itNetworkSupport'], 'MANU S')

        # Approve branch so it can be edited
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/branches/{branch_user.pk}/approve/', {}).status_code,
            200,
        )

        # Omitting mapping fields preserves existing assignments
        self.client.force_login(creator)
        preserve_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Palakkad East',
            'role': 'Branch',
            'branchCode': 'BR-PKD-E',
            'address': 'Updated East Road',
            'phone': '5552000091',
            'email': 'pkd-east@indelmoney.com',
        })
        self.assertEqual(preserve_res.status_code, 202)
        self.assertNotIn(
            'BH - Business Head',
            preserve_res.json()['pendingEdit']['displayChanges'],
        )
        edit_id = preserve_res.json()['pendingEdit']['id']
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
            200,
        )
        profile.refresh_from_db()
        self.assertEqual(profile.business_head_id, bh.pk)
        self.assertEqual(profile.regional_manager_id, rm.pk)

        # Stage edit assigning SRM and AM, and clearing RM
        self.client.force_login(creator)
        edit_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Palakkad East',
            'role': 'Branch',
            'branchCode': 'BR-PKD-E',
            'address': 'Updated East Road',
            'phone': '5552000091',
            'email': 'pkd-east@indelmoney.com',
            'businessHead': str(bh.pk),
            'stateHead': str(sh.pk),
            'seniorRegionalManager': str(srm.pk),
            'regionalManager': '',
            'areaManager': str(am.pk),
        })
        self.assertEqual(edit_res.status_code, 202)
        display_changes = edit_res.json()['pendingEdit']['displayChanges']
        self.assertEqual(display_changes['SRM - Senior Regional Manager'], 'Anil Nair')
        self.assertEqual(display_changes['RM - Regional Manager'], 'No RM')
        self.assertEqual(display_changes['AM - Area Manager'], 'Arun Das')

        edit_id = edit_res.json()['pendingEdit']['id']
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
            200,
        )
        profile.refresh_from_db()
        self.assertEqual(profile.senior_regional_manager_id, srm.pk)
        self.assertIsNone(profile.regional_manager_id)
        self.assertEqual(profile.area_manager_id, am.pk)

        # Stage edit for RM, then deactivate RM before approval -> should conflict (409)
        self.client.force_login(creator)
        conflict_edit_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Palakkad East',
            'role': 'Branch',
            'branchCode': 'BR-PKD-E',
            'address': 'Updated East Road',
            'phone': '5552000091',
            'email': 'pkd-east@indelmoney.com',
            'regionalManager': str(rm.pk),
        })
        self.assertEqual(conflict_edit_res.status_code, 202)
        conflict_edit_id = conflict_edit_res.json()['pendingEdit']['id']
        rm.status = 'inactive'
        rm.is_active = False
        rm.save(update_fields=['status', 'is_active'])

        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{conflict_edit_id}/approve/', {}).status_code,
            409,
        )

    def test_it_software_user_sees_assigned_branches_in_user_list(self):
        self.authenticate_directory_manager()
        non_it_user = User.objects.create_user(
            email='ops-viewer@indelmoney.com',
            password='Password123!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=non_it_user,
            name='Ops Viewer',
            role=self.get_role('Department'),
            department=self.get_department('Operations'),
            office_code='OFF-OPS-V',
            employee_code='EMP-OPS-V',
            address='Ops Street',
            phone_number='5554000001',
        )
        bh = self._create_role_user(
            'JIJITH RAJ', 'assigned-bh@indelmoney.com', 'Business Head', 'EMP-ABH', '5554000002'
        )
        rm = self._create_role_user(
            'VINOJ KUMAR E', 'assigned-rm@indelmoney.com', 'Regional Manager', 'EMP-ARM', '5554000003'
        )

        # Create two branches assigned to BH (one also assigned to RM and as both BH/RM? use SH)
        res1 = self.post_json('/api/register/branch/', {
            'branchName': 'Palakkad Town',
            'branchCode': 'BR-PKD-1',
            'email': 'pkd-1@indelmoney.com',
            'phone': '5554000011',
            'address': 'Town Road',
            'businessHead': str(bh.pk),
            'regionalManager': str(rm.pk),
        })
        res2 = self.post_json('/api/register/branch/', {
            'branchName': 'Kochi Main',
            'branchCode': 'BR-COK-1',
            'email': 'cok-1@indelmoney.com',
            'phone': '5554000012',
            'address': 'MG Road',
            'businessHead': str(bh.pk),
        })
        self.assertEqual(res1.status_code, 201)
        self.assertEqual(res2.status_code, 201)

        # IT Software Department user sees assignedBranches for BH and RM.
        users_it = self.client.get('/api/users/').json()['items']
        bh_it = next(item for item in users_it if item['id'] == bh.pk)
        rm_it = next(item for item in users_it if item['id'] == rm.pk)
        self.assertEqual(
            [b['name'] for b in bh_it['assignedBranches']],
            ['Kochi Main', 'Palakkad Town'],
        )
        self.assertEqual(
            bh_it['assignedBranches'][0]['roles'],
            [{'code': 'BH', 'role': 'Business Head'}],
        )
        self.assertEqual(
            [b['name'] for b in rm_it['assignedBranches']],
            ['Palakkad Town'],
        )
        self.assertEqual(
            rm_it['assignedBranches'][0]['roles'],
            [{'code': 'RM', 'role': 'Regional Manager'}],
        )

        # User outside IT Software Department receives empty assignedBranches in user list.
        self.client.force_login(non_it_user)
        users_ops = self.client.get('/api/users/').json()['items']
        bh_ops = next(item for item in users_ops if item['id'] == bh.pk)
        self.assertEqual(bh_ops['assignedBranches'], [])

        # When BH logs in, GET /api/profile/ returns their own assignedBranches.
        self.client.force_login(bh)
        bh_profile = self.client.get('/api/profile/').json()
        self.assertEqual(
            [b['name'] for b in bh_profile['assignedBranches']],
            ['Kochi Main', 'Palakkad Town'],
        )
        self.assertEqual(
            bh_profile['assignedBranches'][0]['roles'],
            [{'code': 'BH', 'role': 'Business Head'}],
        )

    def test_registration_field_format_validations(self):
        self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')

        user_bad = self.post_json('/api/register/user/', {
            'name': '12345',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF 101!',
            'employeeCode': 'EMP 101!',
            'address': 'abc',
            'email': 'valid@indelmoney.com',
            'phone': '12345',
        })
        self.assertEqual(user_bad.status_code, 400)
        user_errors = user_bad.json()['fieldErrors']
        self.assertIn('name', user_errors)
        self.assertIn('officeCode', user_errors)
        self.assertIn('employeeCode', user_errors)
        self.assertIn('address', user_errors)
        self.assertIn('phone', user_errors)

        branch_bad = self.post_json('/api/register/branch/', {
            'branchName': '@#$',
            'branchCode': 'BR 01!',
            'email': 'branch@indelmoney.com',
            'phone': '98abc76543',
            'address': 'hi',
        })
        self.assertEqual(branch_bad.status_code, 400)
        branch_errors = branch_bad.json()['fieldErrors']
        self.assertIn('branchName', branch_errors)
        self.assertIn('branchCode', branch_errors)
        self.assertIn('phone', branch_errors)
        self.assertIn('address', branch_errors)

    def test_validate_branch_registration_reports_format_and_duplicate_errors(self):
        self.authenticate_directory_manager()
        create_res = self.post_json('/api/register/branch/', {
            'branchName': 'Existing Branch',
            'branchCode': 'BR-EXIST',
            'email': 'existing-branch@indelmoney.com',
            'phone': '5556000001',
            'address': '10 Existing Road',
        })
        self.assertEqual(create_res.status_code, 201)

        # Invalid formats return all matching field errors (400).
        bad_format = self.post_json('/api/register/branch/validate/', {
            'branchName': '@#$',
            'branchCode': 'BR 99!',
            'email': 'bad@gmail.com',
            'phone': '123',
            'address': 'hi',
        })
        self.assertEqual(bad_format.status_code, 400)
        fmt_errors = bad_format.json()['fieldErrors']
        for key in ('branchName', 'branchCode', 'email', 'phone', 'address'):
            self.assertIn(key, fmt_errors)

        # Duplicate values return all duplicate field errors together (409).
        dup_res = self.post_json('/api/register/branch/validate/', {
            'branchName': 'Existing Branch',
            'branchCode': 'BR-EXIST',
            'email': 'existing-branch@indelmoney.com',
            'phone': '5556000001',
            'address': '20 Another Road',
        })
        self.assertEqual(dup_res.status_code, 409)
        dup_errors = dup_res.json()['fieldErrors']
        for key in ('branchName', 'branchCode', 'email', 'phone'):
            self.assertIn(key, dup_errors)

        # Unique valid Step 1 data passes cleanly (200).
        ok_res = self.post_json('/api/register/branch/validate/', {
            'branchName': 'Fresh Branch',
            'branchCode': 'BR-FRESH',
            'email': 'fresh-branch@indelmoney.net',
            'phone': '5556000002',
            'address': '20 Fresh Road',
        })
        self.assertEqual(ok_res.status_code, 200)
        self.assertTrue(ok_res.json()['valid'])

    def test_user_can_have_multiple_roles_and_appear_in_each_mapping_dropdown(self):
        creator = self.authenticate_directory_manager()
        am_role = self.get_role('Area Manager')
        rm_role = self.get_role('Regional Manager')
        sh_role = self.get_role('State Head')
        department = self.get_department('Business Department')

        # Empty roles list rejected.
        empty_res = self.post_json('/api/register/user/', {
            'name': 'Dual Role User',
            'roles': [],
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DUAL',
            'employeeCode': 'EMP-DUAL',
            'address': '1 Dual Role Street',
            'email': 'dual@indelmoney.com',
            'phone': '5555000001',
        })
        self.assertEqual(empty_res.status_code, 400)
        self.assertIn('role', empty_res.json()['fieldErrors'])

        # Register user with both Area Manager and Regional Manager roles.
        create_res = self.post_json('/api/register/user/', {
            'name': 'Dual Role User',
            'roles': [str(am_role.pk), str(rm_role.pk)],
            'userType': 'department',
            'department': department.pk,
            'officeCode': 'OFF-DUAL',
            'employeeCode': 'EMP-DUAL',
            'address': '1 Dual Role Street',
            'email': 'dual@indelmoney.com',
            'phone': '5555000001',
        })
        self.assertEqual(create_res.status_code, 201)
        dual_user = User.objects.get(email='dual@indelmoney.com')
        self.assertEqual(
            set(dual_user.user_profile.roles.values_list('pk', flat=True)),
            {am_role.pk, rm_role.pk},
        )

        # Approve user so they appear in branch mapping dropdowns.
        approver = User.objects.create_user(
            email='dual-approver@indelmoney.com',
            password='Password123!',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=approver,
            name='Dual IT Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-DUAL-APP',
            employee_code='EMP-DUAL-APP',
            address='14 IT Street',
            phone_number='5555000099',
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/users/{dual_user.pk}/approve/', {}).status_code,
            200,
        )

        options = self.client.get('/api/registration-options/').json()['branchMappingOptions']
        self.assertIn(dual_user.pk, [item['id'] for item in options['areaManager']])
        self.assertIn(dual_user.pk, [item['id'] for item in options['regionalManager']])
        self.assertNotIn(dual_user.pk, [item['id'] for item in options['stateHead']])

        # Map dual-role user as both RM and AM on a single branch.
        self.client.force_login(creator)
        branch_res = self.post_json('/api/register/branch/', {
            'branchName': 'Dual Mapped Branch',
            'branchCode': 'BR-DUAL',
            'email': 'dual-branch@indelmoney.com',
            'phone': '5555000002',
            'address': '2 Dual Role Street',
            'regionalManager': str(dual_user.pk),
            'areaManager': str(dual_user.pk),
        })
        self.assertEqual(branch_res.status_code, 201)

        listed_dual = next(
            item for item in self.client.get('/api/users/').json()['items']
            if item['id'] == dual_user.pk
        )
        self.assertEqual(listed_dual['role'], 'Area Manager, Regional Manager')
        self.assertEqual(set(listed_dual['roleIds']), {am_role.pk, rm_role.pk})
        self.assertEqual(len(listed_dual['assignedBranches']), 1)
        self.assertEqual(
            {r['code'] for r in listed_dual['assignedBranches'][0]['roles']},
            {'RM', 'AM'},
        )

        # Edit roles via PendingEdit to Area Manager + State Head.
        edit_res = self.patch_json(f'/api/users/{dual_user.pk}/', {
            'name': 'Dual Role User',
            'roles': [str(am_role.pk), str(sh_role.pk)],
            'department': department.pk,
            'officeCode': 'OFF-DUAL',
            'employeeCode': 'EMP-DUAL',
            'address': '1 Dual Role Street',
            'email': 'dual@indelmoney.com',
            'phone': '5555000001',
            'branchAccess': 'No branch access',
        })
        self.assertEqual(edit_res.status_code, 202)
        self.assertEqual(
            edit_res.json()['pendingEdit']['displayChanges']['Role'],
            'Area Manager, State Head',
        )
        edit_id = edit_res.json()['pendingEdit']['id']
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{edit_id}/approve/', {}).status_code,
            200,
        )
        dual_user.user_profile.refresh_from_db()
        self.assertEqual(
            set(dual_user.user_profile.roles.values_list('pk', flat=True)),
            {am_role.pk, sh_role.pk},
        )

    def test_branch_creator_can_edit_before_approval_directly(self):
        creator = self.authenticate_directory_manager()
        non_it_user = User.objects.create_user(
            email='ops-branch-editor@indelmoney.com',
            password='Password123!',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=non_it_user,
            name='Ops User',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='OFF-OPS-1',
            employee_code='EMP-OPS-1',
            address='Ops Street',
            phone_number='5553000080',
        )
        it_colleague = User.objects.create_user(
            email='it-colleague@indelmoney.com',
            password='Password123!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_colleague,
            name='IT Colleague',
            role=self.get_role('Department'),
            department=self.get_department('IT Software Department'),
            office_code='OFF-IT-2',
            employee_code='EMP-IT-2',
            address='IT Street',
            phone_number='5553000081',
        )
        bh = self._create_role_user(
            'JIJITH RAJ', 'creator-bh@indelmoney.com', 'Business Head', 'EMP-CBH', '5553000001'
        )

        create_res = self.post_json('/api/register/branch/', {
            'branchName': 'Draft Branch',
            'branchCode': 'BR-DRAFT',
            'email': 'draft-branch@indelmoney.com',
            'phone': '5553000090',
            'address': 'Draft Street',
        })
        self.assertEqual(create_res.status_code, 201)
        branch_user = User.objects.get(email='draft-branch@indelmoney.com')
        self.assertFalse(branch_user.is_approved)

        # User outside IT Software Department cannot edit a branch.
        self.client.force_login(non_it_user)
        non_it_edit_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Blocked Edit',
            'role': 'Branch',
            'branchCode': 'BR-DRAFT',
            'address': 'Draft Street',
            'phone': '5553000090',
            'email': 'draft-branch@indelmoney.com',
        })
        self.assertEqual(non_it_edit_res.status_code, 403)

        # Creator (in IT Software Department) can edit the unapproved branch directly.
        self.client.force_login(creator)
        creator_edit_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Draft Branch Updated',
            'role': 'Branch',
            'branchCode': 'BR-DRAFT-2',
            'address': 'Updated Draft Street',
            'phone': '5553000091',
            'email': 'draft-branch-updated@indelmoney.com',
            'businessHead': str(bh.pk),
        })
        self.assertEqual(creator_edit_res.status_code, 200)
        self.assertEqual(creator_edit_res.json()['item']['name'], 'Draft Branch Updated')
        self.assertEqual(creator_edit_res.json()['item']['businessHead'], 'JIJITH RAJ')
        self.assertFalse(creator_edit_res.json()['item']['isApproved'])
        self.assertFalse(
            PendingEdit.objects.filter(target_type='branch', target_id=branch_user.pk).exists()
        )

        # Another IT Software user edits the unapproved branch -> requires approval
        # by another IT Software user (not self, not non-IT user).
        self.client.force_login(it_colleague)
        colleague_edit_res = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Draft Branch Colleague Edit',
            'role': 'Branch',
            'branchCode': 'BR-DRAFT-2',
            'address': 'Updated Draft Street',
            'phone': '5553000091',
            'email': 'draft-branch-updated@indelmoney.com',
        })
        self.assertEqual(colleague_edit_res.status_code, 202)
        colleague_edit_id = colleague_edit_res.json()['pendingEdit']['id']
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{colleague_edit_id}/approve/', {}).status_code,
            403,
        )
        self.client.force_login(non_it_user)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{colleague_edit_id}/approve/', {}).status_code,
            403,
        )
        self.client.force_login(creator)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{colleague_edit_id}/approve/', {}).status_code,
            200,
        )
        branch_user.refresh_from_db()
        self.assertEqual(branch_user.branch_profile.name, 'Draft Branch Colleague Edit')

        # Another IT Software user approves the branch itself.
        self.client.force_login(it_colleague)
        self.assertEqual(
            self.post_json(f'/api/branches/{branch_user.pk}/approve/', {}).status_code,
            200,
        )
        branch_user.refresh_from_db()
        self.assertTrue(branch_user.is_approved)
        self.assertEqual(branch_user.email, 'draft-branch-updated@indelmoney.com')
        self.assertEqual(branch_user.branch_profile.business_head_id, bh.pk)

        # After approval, creator edits again -> staged as PendingEdit (202).
        self.client.force_login(creator)
        post_approval_edit = self.patch_json(f'/api/branches/{branch_user.pk}/', {
            'name': 'Draft Branch Post Approval',
            'role': 'Branch',
            'branchCode': 'BR-DRAFT-2',
            'address': 'Updated Draft Street',
            'phone': '5553000091',
            'email': 'draft-branch-updated@indelmoney.com',
        })
        self.assertEqual(post_approval_edit.status_code, 202)
        post_edit_id = post_approval_edit.json()['pendingEdit']['id']
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{post_edit_id}/approve/', {}).status_code,
            403,
        )
        self.client.force_login(non_it_user)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{post_edit_id}/approve/', {}).status_code,
            403,
        )
        self.client.force_login(it_colleague)
        self.assertEqual(
            self.post_json(f'/api/pending-edits/{post_edit_id}/approve/', {}).status_code,
            200,
        )
        branch_user.refresh_from_db()
        self.assertEqual(branch_user.branch_profile.name, 'Draft Branch Post Approval')

    def test_only_it_software_can_reset_user_password(self):
        target_user = User.objects.create_user(
            email='reset-target@indelmoney.com',
            password='Old-strong-password-100!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=target_user,
            name='Reset Target User',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='1001',
            employee_code='EMP-RST-1',
            address='1 Target Street',
            phone_number='5559990001',
        )
        non_it_user = User.objects.create_user(
            email='non-it-reset@indelmoney.com',
            password='Non-it-password-100!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=non_it_user,
            name='Non IT Staff',
            role=self.get_role('Employee'),
            department=self.get_department('Operations'),
            office_code='1002',
            employee_code='EMP-RST-2',
            address='2 Ops Street',
            phone_number='5559990002',
        )
        it_user = User.objects.create_user(
            email='it-resetter@indelmoney.com',
            password='It-staff-password-100!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_user,
            name='IT Resetter',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='1003',
            employee_code='EMP-RST-3',
            address='3 IT Street',
            phone_number='5559990003',
        )

        # Unauthenticated rejected
        self.assertEqual(
            self.post_json('/api/users/reset-password/', {
                'email': target_user.email,
                'password': 'New-strong-password-200!',
            }).status_code,
            401,
        )

        # Non-IT department rejected
        self.client.force_login(non_it_user)
        self.assertEqual(
            self.post_json('/api/users/reset-password/', {
                'email': target_user.email,
                'password': 'New-strong-password-200!',
            }).status_code,
            403,
        )

        # IT Software staff cannot reset their own password here
        self.client.force_login(it_user)
        self.assertEqual(
            self.post_json('/api/users/reset-password/', {
                'email': it_user.email,
                'password': 'New-strong-password-200!',
            }).status_code,
            403,
        )

        # Nonexistent user returns 404
        self.assertEqual(
            self.post_json('/api/users/reset-password/', {
                'email': 'nobody@indelmoney.com',
                'password': 'New-strong-password-200!',
            }).status_code,
            404,
        )

        # Weak password rejected
        self.assertEqual(
            self.post_json('/api/users/reset-password/', {
                'email': target_user.email,
                'password': '123',
            }).status_code,
            400,
        )

        # Valid reset by IT Software staff succeeds
        reset_res = self.post_json('/api/users/reset-password/', {
            'email': target_user.email,
            'password': 'New-strong-password-200!',
        })
        self.assertEqual(reset_res.status_code, 200)
        target_user.refresh_from_db()
        self.assertTrue(target_user.check_password('New-strong-password-200!'))
        self.assertFalse(target_user.check_password('Old-strong-password-100!'))

    def test_first_login_default_password_requires_update(self):
        creator = self.authenticate_directory_manager()
        role = self.get_role('Employee')
        department = self.get_department('Operations')
        reg_response = self.post_json('/api/register/user/', {
            'name': 'First Login User',
            'role': role.pk,
            'userType': 'department',
            'department': department.pk,
            'officeCode': '1009',
            'employeeCode': 'EMP-FL-1',
            'address': '9 First Street',
            'email': 'firstlogin@indelmoney.com',
            'phone': '5558880001',
        })
        self.assertEqual(reg_response.status_code, 201)
        default_pw = reg_response.json()['defaultPassword']

        new_user = User.objects.get(email='firstlogin@indelmoney.com')
        self.assertTrue(new_user.must_change_password)

        # Approve using a third IT Software user
        approver = User.objects.create_user(
            email='fl-approver@indelmoney.com',
            password='Approver-password-100!',
            user_type='admin',
        )
        UserProfile.objects.create(
            user=approver,
            name='FL Approver',
            role=self.get_role('Employee'),
            department=self.get_department('IT Software Department'),
            office_code='1010',
            employee_code='EMP-FL-APP',
            address='10 IT Street',
            phone_number='5558880002',
        )
        self.client.force_login(approver)
        self.assertEqual(
            self.post_json(f'/api/users/{new_user.pk}/approve/', {}).status_code,
            200,
        )
        self.post_json('/api/logout/', {})

        # First login with default password reports mustChangePassword=True
        login_res = self.post_json('/api/login/', {
            'email': new_user.email,
            'password': default_pw,
        })
        self.assertEqual(login_res.status_code, 200)
        self.assertTrue(login_res.json()['user']['mustChangePassword'])
        self.assertTrue(self.client.get('/api/access/').json()['mustChangePassword'])

        # Reject mismatch, reusing default password, weak password
        self.assertEqual(
            self.post_json('/api/password/first-login-update/', {
                'password': 'Brand-new-password-123!',
                'confirmPassword': 'Mismatch-password-123!',
            }).status_code,
            400,
        )
        self.assertEqual(
            self.post_json('/api/password/first-login-update/', {
                'password': default_pw,
                'confirmPassword': default_pw,
            }).status_code,
            400,
        )
        self.assertEqual(
            self.post_json('/api/password/first-login-update/', {
                'password': '123',
                'confirmPassword': '123',
            }).status_code,
            400,
        )

        # Valid update clears flag and keeps session active
        update_res = self.post_json('/api/password/first-login-update/', {
            'password': 'Brand-new-password-123!',
            'confirmPassword': 'Brand-new-password-123!',
        })
        self.assertEqual(update_res.status_code, 200)
        self.assertFalse(self.client.get('/api/access/').json()['mustChangePassword'])

        # Cannot call first-login-update again once cleared
        self.assertEqual(
            self.post_json('/api/password/first-login-update/', {
                'password': 'Another-password-456!',
                'confirmPassword': 'Another-password-456!',
            }).status_code,
            400,
        )

        # Old default password fails; new password succeeds without prompt
        self.post_json('/api/logout/', {})
        self.assertEqual(
            self.post_json('/api/login/', {
                'email': new_user.email,
                'password': default_pw,
            }).status_code,
            401,
        )
        second_login = self.post_json('/api/login/', {
            'email': new_user.email,
            'password': 'Brand-new-password-123!',
        })
        self.assertEqual(second_login.status_code, 200)
        self.assertFalse(second_login.json()['user']['mustChangePassword'])

    def test_menu_builder_controls_role_sidebar_options(self):
        ops_role = self.get_role('Employee')
        ops_user = User.objects.create_user(
            email='menu-ops@indelmoney.com',
            password='Ops-password-100!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=ops_user,
            name='Menu Ops User',
            role=ops_role,
            department=self.get_department('Operations'),
            office_code='1020',
            employee_code='EMP-MB-1',
            address='20 Ops Street',
            phone_number='5557770001',
        )
        it_user = User.objects.create_user(
            email='menu-it@indelmoney.com',
            password='It-password-100!',
            user_type='department',
        )
        UserProfile.objects.create(
            user=it_user,
            name='Menu IT User',
            role=self.get_role('Department'),
            department=self.get_department('IT Software Department'),
            office_code='1021',
            employee_code='EMP-MB-2',
            address='21 IT Street',
            phone_number='5557770002',
        )

        # Unconfigured role defaults to allowedMenus=None
        self.client.force_login(ops_user)
        self.assertIsNone(self.client.get('/api/access/').json()['allowedMenus'])
        # Non-IT user cannot view or edit Menu Builder
        self.assertEqual(self.client.get('/api/menu-builder/').status_code, 403)
        self.assertEqual(
            self.post_json(f'/api/menu-builder/{ops_role.pk}/', {
                'enabledMenus': ['dashboard'],
            }).status_code,
            403,
        )

        # IT Software staff configures ops_role to only dashboard + users_list
        self.client.force_login(it_user)
        overview = self.client.get('/api/menu-builder/')
        self.assertEqual(overview.status_code, 200)
        self.assertTrue(len(overview.json()['menus']) > 0)

        save_res = self.post_json(f'/api/menu-builder/{ops_role.pk}/', {
            'enabledMenus': ['dashboard', 'settings', 'users_list'],
        })
        self.assertEqual(save_res.status_code, 200)
        self.assertEqual(
            save_res.json()['role']['enabledMenus'],
            ['dashboard', 'settings', 'users_list'],
        )

        # Invalid menu key rejected
        self.assertEqual(
            self.post_json(f'/api/menu-builder/{ops_role.pk}/', {
                'enabledMenus': ['nonexistent_menu'],
            }).status_code,
            400,
        )

        # ops_user now sees exact configured menus
        self.client.force_login(ops_user)
        self.assertEqual(
            self.client.get('/api/access/').json()['allowedMenus'],
            ['dashboard', 'settings', 'users_list'],
        )

        # Reset to default clears override
        self.client.force_login(it_user)
        reset_res = self.post_json(f'/api/menu-builder/{ops_role.pk}/', {
            'action': 'reset',
        })
        self.assertEqual(reset_res.status_code, 200)
        self.assertFalse(reset_res.json()['role']['configured'])

        self.client.force_login(ops_user)
        self.assertIsNone(self.client.get('/api/access/').json()['allowedMenus'])
