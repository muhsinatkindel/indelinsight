from django.db import migrations
from django.utils import timezone


def copy_legacy_auth_users(apps, schema_editor):
    connection = schema_editor.connection
    table_names = set(connection.introspection.table_names())
    if 'auth_user' not in table_names:
        return

    User = apps.get_model('insight', 'User')
    database = connection.alias
    with connection.cursor() as cursor:
        cursor.execute(
            'SELECT id, password, last_login, is_superuser, email, is_staff, '
            'is_active, date_joined FROM auth_user'
        )
        legacy_users = cursor.fetchall()

    for row in legacy_users:
        user_id, password, last_login, is_superuser, email, is_staff, is_active, joined = row
        if User.objects.using(database).filter(pk=user_id).exists():
            continue
        if last_login and timezone.is_naive(last_login):
            last_login = timezone.make_aware(
                last_login,
                timezone=timezone.get_default_timezone(),
            )

        User.objects.using(database).create(
            id=user_id,
            password=password,
            last_login=last_login,
            is_superuser=is_superuser,
            email=email or f'legacy-user-{user_id}@example.invalid',
            user_type='super_admin' if is_superuser else (
                'admin' if is_staff else 'department'
            ),
            is_staff=is_staff,
            is_active=is_active,
            created_at=joined,
            updated_at=joined,
        )


class Migration(migrations.Migration):

    dependencies = [
        ('insight', '0002_add_profile_auth_fields'),
    ]

    operations = [
        migrations.RunPython(
            copy_legacy_auth_users,
            migrations.RunPython.noop,
        ),
    ]
