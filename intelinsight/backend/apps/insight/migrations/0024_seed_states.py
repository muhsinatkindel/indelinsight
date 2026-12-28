from django.db import migrations

INDIAN_STATES_AND_UTS = [
    'Andhra Pradesh',
    'Arunachal Pradesh',
    'Assam',
    'Bihar',
    'Chhattisgarh',
    'Goa',
    'Gujarat',
    'Haryana',
    'Himachal Pradesh',
    'Jharkhand',
    'Karnataka',
    'Kerala',
    'Madhya Pradesh',
    'Maharashtra',
    'Manipur',
    'Meghalaya',
    'Mizoram',
    'Nagaland',
    'Odisha',
    'Punjab',
    'Rajasthan',
    'Sikkim',
    'Tamil Nadu',
    'Telangana',
    'Tripura',
    'Uttar Pradesh',
    'Uttarakhand',
    'West Bengal',
    'Andaman and Nicobar Islands',
    'Chandigarh',
    'Dadra and Nagar Haveli and Daman and Diu',
    'Delhi',
    'Jammu and Kashmir',
    'Ladakh',
    'Lakshadweep',
    'Puducherry',
]


def seed_states(apps, schema_editor):
    State = apps.get_model('insight', 'State')
    for state_name in INDIAN_STATES_AND_UTS:
        State.objects.get_or_create(name=state_name)


def remove_seeded_states(apps, schema_editor):
    State = apps.get_model('insight', 'State')
    State.objects.filter(name__in=INDIAN_STATES_AND_UTS).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('insight', '0023_state_branchprofile_state'),
    ]

    operations = [
        migrations.RunPython(seed_states, remove_seeded_states),
    ]
