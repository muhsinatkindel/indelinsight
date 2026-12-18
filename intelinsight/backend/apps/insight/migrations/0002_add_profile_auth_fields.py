from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('insight', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='userprofile',
            name='office_code',
            field=models.CharField(blank=True, default='', max_length=50),
        ),
        migrations.AddField(
            model_name='userprofile',
            name='branch_access',
            field=models.CharField(default='No branch access', max_length=50),
        ),
        migrations.AddField(
            model_name='branchprofile',
            name='address',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='branchprofile',
            name='phone_number',
            field=models.CharField(blank=True, default='', max_length=15),
        ),
    ]
