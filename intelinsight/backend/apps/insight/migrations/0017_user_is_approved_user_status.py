# Generated manually for separating User approval from active/inactive status.

from django.db import migrations, models
from django.db.models import F


def sync_existing_user_approval(apps, schema_editor):
    User = apps.get_model('insight', 'User')
    User.objects.using(schema_editor.connection.alias).update(
        is_approved=F('is_active'),
        status='active',
    )


class Migration(migrations.Migration):

    dependencies = [
        ('insight', '0016_pendingedit'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='is_approved',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='user',
            name='status',
            field=models.CharField(
                choices=[('active', 'Active'), ('inactive', 'Inactive')],
                default='active',
                max_length=10,
            ),
        ),
        migrations.RunPython(
            sync_existing_user_approval,
            migrations.RunPython.noop,
        ),
    ]
