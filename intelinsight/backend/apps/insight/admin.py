from django.contrib import admin
from apps.insight.models import (
    BranchAccess,
    BranchProfile,
    Department,
    OfficeType,
    Role,
    State,
    User,
    UserProfile,
    Workstream,
)

# Register your models here.
admin.site.register(User)
admin.site.register(UserProfile)
admin.site.register(BranchProfile)
admin.site.register(Role)
admin.site.register(Department)
admin.site.register(Workstream)
admin.site.register(State)
admin.site.register(OfficeType)
admin.site.register(BranchAccess)
