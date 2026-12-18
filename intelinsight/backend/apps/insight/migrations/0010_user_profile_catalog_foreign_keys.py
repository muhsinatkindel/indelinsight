import django.db.models.deletion
from django.db import migrations, models


def migrate_profile_catalog_names(apps, schema_editor):
    UserProfile = apps.get_model('insight', 'UserProfile')
    Role = apps.get_model('insight', 'Role')
    Department = apps.get_model('insight', 'Department')
    database = schema_editor.connection.alias

    def get_catalog_item(model, value):
        name = (value or '').strip()
        if not name:
            return None

        item = model.objects.using(database).filter(
            name__iexact=name,
        ).order_by('pk').first()
        if item is None:
            item = model.objects.using(database).create(
                name=name,
                is_approved=True,
            )
        return item

    for profile in UserProfile.objects.using(database).all().iterator():
        role = get_catalog_item(Role, profile.role_name)
        department_name = (profile.department_name or '').strip()
        department = (
            None
            if department_name.casefold() in {'', 'no department'}
            else get_catalog_item(Department, department_name)
        )
        profile.role_id = role.pk if role else None
        profile.department_id = department.pk if department else None
        profile.save(update_fields=['role', 'department'])


def restore_profile_catalog_names(apps, schema_editor):
    UserProfile = apps.get_model('insight', 'UserProfile')
    database = schema_editor.connection.alias

    for profile in UserProfile.objects.using(database).select_related(
        'role',
        'department',
    ).iterator():
        profile.role_name = profile.role.name if profile.role_id else ''
        profile.department_name = (
            profile.department.name if profile.department_id else ''
        )
        profile.save(update_fields=['role_name', 'department_name'])


class Migration(migrations.Migration):

    dependencies = [
        ('insight', '0009_alter_department_created_at_alter_role_created_at'),
    ]

    operations = [
        migrations.RenameField(
            model_name='userprofile',
            old_name='role',
            new_name='role_name',
        ),
        migrations.RenameField(
            model_name='userprofile',
            old_name='department',
            new_name='department_name',
        ),
        migrations.AddField(
            model_name='userprofile',
            name='role',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='user_profiles',
                to='insight.role',
            ),
        ),
        migrations.AddField(
            model_name='userprofile',
            name='department',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='user_profiles',
                to='insight.department',
            ),
        ),
        migrations.RunPython(
            migrate_profile_catalog_names,
            restore_profile_catalog_names,
        ),
        migrations.RemoveField(
            model_name='userprofile',
            name='role_name',
        ),
        migrations.RemoveField(
            model_name='userprofile',
            name='department_name',
        ),
    ]
