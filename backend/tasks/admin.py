from django.contrib import admin

from .models import Subject, Task


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ('name', 'user', 'color')


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'subject', 'priority', 'due_date', 'completed')
    list_filter = ('completed', 'priority')
    search_fields = ('title',)
